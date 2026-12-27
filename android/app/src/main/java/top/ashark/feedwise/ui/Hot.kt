package top.ashark.feedwise.ui

import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.HotBoard
import top.ashark.feedwise.data.HotCluster
import top.ashark.feedwise.data.HotItem
import top.ashark.feedwise.data.WidgetHotItem
import top.ashark.feedwise.reading.Overlay
import top.ashark.feedwise.reading.ReadingWorkspace
import top.ashark.feedwise.reading.RuleSeed

/** What the hot page shows, kept while other pages are open. */
class HotModel(private val graph: Graph) {
    var category by mutableStateOf("all")
        private set
    var boards by mutableStateOf<List<HotBoard>>(emptyList())
        private set
    var clusters by mutableStateOf<List<HotCluster>>(emptyList())
        private set
    var selectedKey by mutableStateOf<String?>(null)
    var isLoading by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set
    private var loading: Job? = null

    val board: HotBoard? get() = boards.firstOrNull { it.source.key == selectedKey } ?: boards.firstOrNull()

    fun showCategory(value: String) {
        category = value
        selectedKey = null
        load()
    }

    fun load() {
        loading?.cancel()
        isLoading = true
        errorMessage = null
        loading = graph.scope.launch {
            try {
                val (boardsResponse, trending) = coroutineScope {
                    val boards = async { graph.api.hotBoards(category) }
                    val trending = async { graph.api.hotTrending() }
                    boards.await() to trending.await()
                }
                boards = boardsResponse.boards
                clusters = trending.crossPlatform
                isLoading = false
                storeForWidget()
            } catch (e: ApiException) {
                errorMessage = e.message
                isLoading = false
            }
        }
    }

    private suspend fun storeForWidget() {
        val shared = clusters.mapNotNull { cluster ->
            cluster.sources.firstOrNull()?.let { WidgetHotItem(cluster.title, it.source.key, it.source.name, it.url) }
        }
        val top = boards.flatMap { board ->
            board.items.take(2).map { WidgetHotItem(it.title, board.source.key, board.source.name, it.url) }
        }
        graph.preferences.widgetHotItems = shared.ifEmpty { top }.take(8)
        graph.refreshWidgets()
    }
}

private val categories = listOf(
    "all" to "全部", "news" to "资讯", "tech" to "科技", "community" to "社区", "entertainment" to "娱乐",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HotScreen(workspace: ReadingWorkspace, model: HotModel) {
    val context = LocalContext.current
    LaunchedEffect(model) { if (model.boards.isEmpty()) model.load() }
    LaunchedEffect(workspace.pendingHot) {
        val link = workspace.pendingHot ?: return@LaunchedEffect
        workspace.pendingHot = null
        if (link.sourceKey != null) {
            if (model.category != "all") model.showCategory("all")
            model.selectedKey = link.sourceKey
        }
        context.openWeb(link.url)
    }
    fun createRule(title: String, sourceKey: String?) {
        val snippet = title.take(12)
        workspace.overlays += Overlay.RuleEditor(seed = RuleSeed(snippet, snippet, sourceKey))
    }

    Screen(
        "热榜",
        actions = {
            IconAction("热点推送规则", Icons.Outlined.NotificationsActive) { workspace.overlays += Overlay.HotRules }
        },
    ) { padding ->
        PullToRefreshBox(model.isLoading, model::load, Modifier.fillMaxSize().padding(padding)) {
            val board = model.board
            LazyColumn(Modifier.fillMaxSize()) {
                item { ActionRow("个性化热点") { workspace.overlays += Overlay.Radar() } }
                if (model.clusters.isNotEmpty()) {
                    item { SectionTitle("跨平台热点") }
                    item {
                        LazyRow(
                            Modifier.fillMaxWidth(),
                            contentPadding = PaddingValues(horizontal = 16.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            items(model.clusters.take(10)) { ClusterCard(it, ::createRule) }
                        }
                    }
                }
                item { ChipRow(categories, model.category, model::showCategory) }
                item { ChipRow(model.boards.map { it.source.key to it.source.name }, board?.source?.key) { model.selectedKey = it } }
                when {
                    model.errorMessage != null -> item {
                        Box(Modifier.fillParentMaxHeight(0.6f)) {
                            EmptyState(Icons.Outlined.CloudOff, "加载失败", model.errorMessage) {
                                TextButton(model::load) { Text("重试") }
                            }
                        }
                    }
                    board == null -> Unit
                    board.items.isEmpty() -> item { Note(board.error ?: "暂无数据") }
                    else -> items(board.items, { it.id }) { HotRow(it) { createRule(it.title, board.source.key) } }
                }
            }
        }
    }
}

@Composable
fun <T> ChipRow(options: List<Pair<T, String>>, selected: T?, onSelect: (T) -> Unit) = Row(
    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
    Arrangement.spacedBy(8.dp),
) {
    for ((value, name) in options) FilterChip(value == selected, { onSelect(value) }, { Text(name) })
}

@Composable
private fun ClusterCard(cluster: HotCluster, onCreateRule: (String, String?) -> Unit) {
    val context = LocalContext.current
    val first = cluster.sources.firstOrNull()
    HotMenu(first?.url, { onCreateRule(cluster.title, null) }) { onLongClick ->
        OutlinedCard(Modifier.width(230.dp).combinedClickable(onLongClick = onLongClick) { context.openWeb(first?.url) }) {
            Column(Modifier.padding(12.dp), Arrangement.spacedBy(6.dp)) {
                Text(
                    cluster.title, minLines = 2, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.titleSmall,
                )
                Text(
                    cluster.sources.map { it.source.name }.distinct().joinToString(" · "),
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun HotRow(item: HotItem, onCreateRule: () -> Unit) {
    val context = LocalContext.current
    val colors = MaterialTheme.colorScheme
    HotMenu(item.url, onCreateRule) { onLongClick ->
        Row(
            Modifier.fillMaxWidth().combinedClickable(onLongClick = onLongClick) { context.openWeb(item.url) }
                .padding(horizontal = 16.dp, vertical = 10.dp),
            Arrangement.spacedBy(12.dp),
        ) {
            Text(
                "${item.rank}", Modifier.width(26.dp),
                color = if (item.rank <= 3) highlight else colors.onSurfaceVariant,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.End,
            )
            Column(Modifier.weight(1f), Arrangement.spacedBy(3.dp)) {
                Text(item.title, style = MaterialTheme.typography.bodyLarge)
                val delta = item.rankDelta ?: 0
                if (item.isNew || delta > 0 || !item.desc.isNullOrBlank()) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        val style = MaterialTheme.typography.labelMedium
                        if (item.isNew) Text("新", color = colors.primary, style = style)
                        if (delta > 0) Text("↑$delta", color = rising, style = style)
                        if (!item.desc.isNullOrBlank()) {
                            Text(item.desc, color = colors.onSurfaceVariant, style = style, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HotMenu(url: String?, onCreateRule: () -> Unit, content: @Composable (onLongClick: () -> Unit) -> Unit) {
    val context = LocalContext.current
    var isOpen by remember { mutableStateOf(false) }
    Box {
        content { isOpen = true }
        DropdownMenu(isOpen, { isOpen = false }) {
            MenuItem("创建热点推送规则", { isOpen = false }, action = onCreateRule)
            if (!url.isNullOrEmpty()) MenuItem("分享链接", { isOpen = false }) { context.shareText(url) }
        }
    }
}
