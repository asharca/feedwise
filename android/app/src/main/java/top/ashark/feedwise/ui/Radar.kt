package top.ashark.feedwise.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.RadarCard
import top.ashark.feedwise.data.RadarFeed
import top.ashark.feedwise.reading.Overlay

internal class RadarModel(private val api: ApiClient, private val batch: String?) {
    var feed by mutableStateOf<RadarFeed?>(null)
        private set
    var expanded by mutableStateOf<String?>(null)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    private val requests = Mutex()

    private suspend fun request(block: suspend () -> Unit) = requests.withLock {
        busy = true
        error = null
        try {
            block()
        } catch (e: ApiException) {
            error = e.message
        } finally {
            busy = false
        }
    }

    suspend fun refresh() = request {
        val initial = feed == null
        val result = api.radar(batch)
        feed = result
        if (initial && batch != null) result.cards.singleOrNull()?.let { open(it) }
    }

    suspend fun toggle(card: RadarCard) = request {
        if (expanded == card.key) expanded = null else open(card)
    }

    private suspend fun open(card: RadarCard) {
        expanded = card.key
        if (!card.opened) update(card, "open")
    }

    suspend fun feedback(card: RadarCard, action: String) = request { update(card, action) }

    private suspend fun update(card: RadarCard, action: String) {
        api.radarAction(card.key, action)
        val current = feed ?: return
        feed = current.copy(cards = current.cards.mapNotNull {
            when {
                action == "dismiss" && it.key == card.key -> null
                action == "open" && it.key == card.key -> it.copy(opened = true)
                it.topic == card.topic && (action == "reduce" || action == "restore") -> it.copy(reduced = action == "reduce")
                else -> it
            }
        })
    }
}

@Composable
fun RadarScreen(graph: Graph, batch: String?, onBack: () -> Unit) {
    val model = remember(batch) { RadarModel(graph.api, batch) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    LaunchedEffect(model) {
        ProcessLifecycleOwner.get().lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { model.refresh() }
    }
    Screen(if (batch == null) "个性化热点" else "本次热点提醒", onBack, actions = {
        TextButton({ scope.launch { model.refresh() } }, enabled = !model.busy) { Text("刷新") }
    }) { padding ->
        LazyColumn(Modifier.fillMaxSize().padding(padding), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (batch != null) item {
                ActionRow("查看最新个性化热点") {
                    onBack()
                    graph.workspace.overlays += Overlay.Radar()
                }
            }
            model.error?.let { item { Note(it, isError = true) } }
            if (model.busy && model.feed == null) item { Loading() }
            model.feed?.let { feed ->
                if (feed.cards.isEmpty()) item { Note("暂无个性化热点，可在网页设置中调整兴趣。") }
                items(feed.cards, key = { it.key }) { card ->
                    val expanded = model.expanded == card.key
                    Card(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                        Column(Modifier.clickable(enabled = !model.busy) { scope.launch { model.toggle(card) } }
                            .fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            val status = if (card.opened) "已读" else "未读"
                            Text("${card.topic} · $status" + if (card.rising) " · 热度上升" else "", color = MaterialTheme.colorScheme.primary)
                            Text(card.title, style = MaterialTheme.typography.titleMedium)
                            Text(card.reason, style = MaterialTheme.typography.bodySmall)
                            Text(if (expanded) "收起" else "查看详情 · ${card.reports.size} 条来源")
                        }
                        if (expanded) {
                            RadarDetails(
                                card,
                                onOpenArticle = { articleId ->
                                    onBack()
                                    graph.workspace.openArticle(articleId)
                                },
                            )
                        }
                        Row {
                            TextButton({ scope.launch { model.feedback(card, if (card.reduced) "restore" else "reduce") } }, enabled = !model.busy) {
                                Text(if (card.reduced) "恢复推荐" else "不感兴趣")
                            }
                            TextButton({ scope.launch { model.feedback(card, "dismiss") } }, enabled = !model.busy) { Text("不再显示") }
                        }
                    }
                }
                if (feed.recommendations.isNotEmpty()) item { SectionTitle("相关推荐") }
                items(feed.recommendations) { recommendation ->
                    ActionRow(recommendation.title) { context.openWeb(recommendation.url) }
                    Note(recommendation.reason)
                }
            }
            item { ActionRow("在网页管理兴趣") { context.openWeb("${graph.preferences.serverUrl}/settings") } }
        }
    }
}

@Composable
private fun RadarDetails(card: RadarCard, onOpenArticle: (String) -> Unit) {
    val context = LocalContext.current
    card.insight?.let { insight ->
        Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("AI 解读 · ${insight.summary}")
            if (insight.background.isNotBlank()) Text("背景：${insight.background}")
            if (insight.change.isNotBlank()) Text("变化：${insight.change}")
            if (insight.impact.isNotBlank()) Text("影响：${insight.impact}")
            if (insight.discussion.isNotBlank()) Text("社区讨论：${insight.discussion}")
            if (insight.uncertainty.isNotBlank()) Text("尚不确定：${insight.uncertainty}")
            if (insight.related.isNotEmpty()) Text(insight.related.joinToString(" · "))
        }
    }
    if (card.key.startsWith("article:")) {
        val articleId = card.key.removePrefix("article:")
        if (articleId.isNotBlank()) {
            ActionRow("在阅读器中打开") { onOpenArticle(articleId) }
        }
    }
    card.reports.forEachIndexed { index, report ->
        val label = if (card.insight?.citations?.contains(index + 1) == true) "引用 · " else ""
        ActionRow("$label[${index + 1}] ${report.source} · ${report.title}") { context.openWeb(report.url) }
        report.description?.takeIf { it.isNotBlank() }?.let { Note(it) }
    }
}
