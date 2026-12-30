package top.ashark.feedwise.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlin.math.roundToInt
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

internal fun isRadarHighlight(card: RadarCard): Boolean =
    card.kind == "event" ||
        card.rising ||
        card.heat >= 15.0 ||
        (card.insight != null && (card.insight.urgent || card.insight.importance >= 70))

private val radarFilters = listOf("all" to "全部", "unread" to "未读", "focus" to "重点")

@Composable
fun RadarScreen(graph: Graph, batch: String?, onBack: () -> Unit) {
    val model = remember(batch) { RadarModel(graph.api, batch) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(model) {
        ProcessLifecycleOwner.get().lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { model.refresh() }
    }
    Screen(if (batch == null) "为你精选" else "本次热点提醒", onBack, actions = {
        IconAction("刷新", Icons.Outlined.Refresh, enabled = !model.busy) {
            scope.launch { model.refresh() }
        }
    }) { padding ->
        RadarContent(
            graph = graph,
            model = model,
            batch = batch,
            modifier = Modifier.fillMaxSize().padding(padding),
            onOpenArticle = { articleId ->
                onBack()
                graph.workspace.openArticle(articleId)
            },
            onOpenLatest = {
                onBack()
                graph.workspace.overlays += Overlay.Radar()
            },
        )
    }
}

@Composable
internal fun RadarContent(
    graph: Graph,
    model: RadarModel,
    batch: String?,
    modifier: Modifier = Modifier,
    onOpenArticle: (String) -> Unit,
    onOpenEvent: ((String) -> Unit)? = null,
    onOpenLatest: (() -> Unit)? = null,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var filter by remember { mutableStateOf("all") }

    val cards = model.feed?.cards.orEmpty()
    val highlights = remember(cards) { cards.filter(::isRadarHighlight) }
    val updates = remember(cards) { cards.filterNot(::isRadarHighlight) }
    val unreadCount = remember(cards) { cards.count { !it.opened } }
    val visible = remember(cards, highlights, filter) {
        when (filter) {
            "unread" -> cards.filter { !it.opened }
            "focus" -> highlights
            else -> cards
        }
    }
    val showTwoTier = batch == null && filter == "all" && highlights.isNotEmpty() && updates.isNotEmpty()

    LazyColumn(
        modifier = modifier,
        contentPadding = PaddingValues(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (batch != null && onOpenLatest != null) {
            item { ActionRow("查看最新为你精选", onClick = onOpenLatest) }
        }
        if (batch == null && cards.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 2.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "${highlights.size} 条重点 · $unreadCount 条未读",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    ChipRow(radarFilters, filter) { filter = it }
                }
            }
        }
        model.error?.let { item { Note(it, isError = true) } }
        if (model.busy && model.feed == null) item { Loading() }
        model.feed?.let { feed ->
            if (feed.cards.isEmpty()) {
                item { Note("暂无匹配的热点，可在网页设置中调整关注方向。") }
            } else if (visible.isEmpty()) {
                item { Note("当前筛选下暂无内容") }
            } else if (showTwoTier) {
                item {
                    Row(
                        Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            Icons.Outlined.LocalFireDepartment,
                            null,
                            Modifier.size(16.dp),
                            tint = highlight,
                        )
                        Text(
                            "重点关注",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                items(highlights, key = { "hl:${it.key}" }) { card ->
                    RadarStoryCard(
                        card = card,
                        expanded = model.expanded == card.key,
                        busy = model.busy,
                        prominent = true,
                        onToggle = { scope.launch { model.toggle(card) } },
                        onFeedback = { action -> scope.launch { model.feedback(card, action) } },
                        onOpenArticle = onOpenArticle,
                        onOpenEvent = onOpenEvent,
                    )
                }
                item { SectionTitle("其他相关动态") }
                items(updates, key = { "up:${it.key}" }) { card ->
                    RadarStoryCard(
                        card = card,
                        expanded = model.expanded == card.key,
                        busy = model.busy,
                        prominent = false,
                        onToggle = { scope.launch { model.toggle(card) } },
                        onFeedback = { action -> scope.launch { model.feedback(card, action) } },
                        onOpenArticle = onOpenArticle,
                        onOpenEvent = onOpenEvent,
                    )
                }
            } else {
                items(visible, key = { it.key }) { card ->
                    RadarStoryCard(
                        card = card,
                        expanded = model.expanded == card.key,
                        busy = model.busy,
                        prominent = batch != null || isRadarHighlight(card),
                        onToggle = { scope.launch { model.toggle(card) } },
                        onFeedback = { action -> scope.launch { model.feedback(card, action) } },
                        onOpenArticle = onOpenArticle,
                        onOpenEvent = onOpenEvent,
                    )
                }
            }
            if (feed.recommendations.isNotEmpty()) {
                item { SectionTitle("推荐订阅源") }
                items(feed.recommendations) { recommendation ->
                    ActionRow(recommendation.title) { context.openWeb(recommendation.url) }
                    Note(recommendation.reason)
                }
            }
        }
        item { ActionRow("在网页管理关注方向") { context.openWeb("${graph.preferences.serverUrl}/settings") } }
    }
}

@Composable
private fun RadarStoryCard(
    card: RadarCard,
    expanded: Boolean,
    busy: Boolean,
    prominent: Boolean,
    onToggle: () -> Unit,
    onFeedback: (String) -> Unit,
    onOpenArticle: (String) -> Unit,
    onOpenEvent: ((String) -> Unit)?,
) {
    val modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 16.dp)
        .alpha(if (card.opened && !expanded) 0.72f else 1f)
    val content: @Composable () -> Unit = {
        Column(
            Modifier
                .clickable(enabled = !busy, onClick = onToggle)
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = if (prominent) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                ) {
                    Text(
                        card.topic,
                        Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Medium,
                        color = if (prominent) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                val kindBadge = when {
                    card.kind == "event" && card.reports.size > 1 -> "跨 ${card.reports.size} 平台"
                    card.kind == "event" -> "跨源事件"
                    card.kind == "article" -> "订阅文章"
                    else -> "站点榜单"
                }
                Text(
                    kindBadge,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (card.rising) {
                    Text(
                        "升温",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = highlight,
                    )
                }
                if (card.heat >= 15.0) {
                    Text(
                        "热度 ${card.heat.roundToInt()}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Spacer(Modifier.weight(1f))
                if (card.opened) {
                    Text(
                        "已读",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Icon(
                    if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = if (expanded) "收起" else "展开",
                    modifier = Modifier.size(18.dp),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Text(
                card.title,
                style = if (prominent) MaterialTheme.typography.titleMedium else MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
            )

            val preview = card.insight?.summary?.takeIf { it.isNotBlank() }
                ?: card.reports.firstOrNull()?.description?.takeIf { it.isNotBlank() }
            if (preview != null) {
                Text(
                    preview,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = if (expanded) Int.MAX_VALUE else 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        if (expanded) {
            HorizontalDivider(Modifier.padding(horizontal = 16.dp))
            RadarDetails(card, onOpenArticle = onOpenArticle, onOpenEvent = onOpenEvent)
        }

        Row(
            Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 2.dp),
            horizontalArrangement = Arrangement.End,
        ) {
            TextButton({ onFeedback(if (card.reduced) "restore" else "reduce") }, enabled = !busy) {
                Text(if (card.reduced) "撤回减少" else "减少此类")
            }
            TextButton({ onFeedback("dismiss") }, enabled = !busy) {
                Text("不感兴趣")
            }
        }
    }

    if (prominent) {
        ElevatedCard(modifier = modifier, shape = RoundedCornerShape(16.dp)) { content() }
    } else {
        Card(
            modifier = modifier,
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
        ) { content() }
    }
}

@Composable
private fun RadarDetails(
    card: RadarCard,
    onOpenArticle: (String) -> Unit,
    onOpenEvent: ((String) -> Unit)?,
) {
    val context = LocalContext.current
    Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (card.insight != null) {
            val insight = card.insight
            Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (insight.background.isNotBlank()) Text("背景：${insight.background}", style = MaterialTheme.typography.bodySmall)
                if (insight.change.isNotBlank()) Text("变化：${insight.change}", style = MaterialTheme.typography.bodySmall)
                if (insight.impact.isNotBlank()) Text("影响：${insight.impact}", style = MaterialTheme.typography.bodySmall)
                if (insight.discussion.isNotBlank()) Text("社区讨论：${insight.discussion}", style = MaterialTheme.typography.bodySmall)
                if (insight.uncertainty.isNotBlank()) Text("尚待确认：${insight.uncertainty}", style = MaterialTheme.typography.bodySmall)
                if (insight.related.isNotEmpty()) {
                    Text(
                        "关联：${insight.related.joinToString(" · ")}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        } else if (card.reason.isNotBlank()) {
            Note("匹配依据：${card.reason}")
        }
        if (card.key.startsWith("article:")) {
            val articleId = card.key.removePrefix("article:")
            if (articleId.isNotBlank()) {
                ActionRow("在阅读器中打开原文") { onOpenArticle(articleId) }
            }
        } else if (onOpenEvent != null && card.key.startsWith("event:")) {
            val eventId = card.key.removePrefix("event:")
            if (eventId.isNotBlank()) {
                ActionRow("查看完整事件时间线") { onOpenEvent(eventId) }
            }
        }
        card.reports.forEachIndexed { index, report ->
            val label = if (card.insight?.citations?.contains(index + 1) == true) "引用 · " else ""
            ActionRow("$label[${index + 1}] ${report.source} · ${report.title}") { context.openWeb(report.url) }
        }
    }
}
