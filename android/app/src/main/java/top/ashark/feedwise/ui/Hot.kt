package top.ashark.feedwise.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.outlined.TrendingUp
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.HotBoard
import top.ashark.feedwise.data.HotEventDetail
import top.ashark.feedwise.data.HotEventSummary
import top.ashark.feedwise.data.HotItem
import top.ashark.feedwise.data.HotRisingItem
import top.ashark.feedwise.data.WidgetHotItem
import top.ashark.feedwise.reading.ReadingWorkspace

internal enum class HotTab(val label: String) {
    Focus("焦点"),
    Security("漏洞"),
    ForYou("为你"),
    Boards("各站"),
}

private val vulnIdRegex = Regex("""\b(?:CVE-\d{4}-\d{4,}|GHSA-[a-zA-Z0-9]{4}-[a-zA-Z0-9]{4}-[a-zA-Z0-9]{4}|OVE-\d{8}-\d{4})\b""", RegexOption.IGNORE_CASE)

private fun extractVulnIds(text: String): List<String> =
    vulnIdRegex.findAll(text).map { it.value.uppercase() }.distinct().toList()

private fun isSecurityEvent(event: HotEventSummary): Boolean =
    event.sources.any { it.source.category == "security" } ||
        extractVulnIds(event.title).isNotEmpty() ||
        event.sources.any { extractVulnIds(it.title).isNotEmpty() }

private val regionLabels = mapOf(
    "cn" to "国内", "us" to "美国", "gb" to "英国", "de" to "德国",
    "fr" to "法国", "jp" to "日本", "kr" to "韩国", "in" to "印度",
    "br" to "巴西", "qa" to "中东", "global" to "全球",
)

private val categories = listOf(
    "all" to "全部", "news" to "资讯", "tech" to "科技", "security" to "安全", "community" to "社区", "entertainment" to "娱乐",
)

private val boardAreas = listOf("all" to "全部", "cn" to "国内", "overseas" to "海外")

/** What the hot page shows, kept while other pages are open. */
class HotModel(internal val graph: Graph) {
    internal var tab by mutableStateOf(HotTab.Focus)
    var category by mutableStateOf("all")
        private set
    var eventCategory by mutableStateOf("all")
    var boardArea by mutableStateOf("all")
    var boards by mutableStateOf<List<HotBoard>>(emptyList())
        private set
    var securityBoards by mutableStateOf<List<HotBoard>>(emptyList())
        private set
    var securitySourceKey by mutableStateOf("all")
    var events by mutableStateOf<List<HotEventSummary>>(emptyList())
        private set
    var risingItems by mutableStateOf<List<HotRisingItem>>(emptyList())
        private set
    var selectedKey by mutableStateOf<String?>(null)
    var isLoading by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set
    var followingId by mutableStateOf<String?>(null)
        private set
    internal val radar = RadarModel(graph.api, batch = null)
    private var loading: Job? = null

    val filteredBoards: List<HotBoard>
        get() = boards
            .filter { boardArea == "all" || (it.source.region == "cn") == (boardArea == "cn") }
            .sortedBy { if (it.status == "ok" && it.items.isNotEmpty()) 0 else if (it.items.isNotEmpty()) 1 else 2 }

    val board: HotBoard?
        get() = filteredBoards.firstOrNull { it.source.key == selectedKey } ?: filteredBoards.firstOrNull()

    val filteredEvents: List<HotEventSummary>
        get() = if (eventCategory == "all") {
            events
        } else {
            events.filter { event -> event.sources.any { it.source.category == eventCategory } }
        }

    val securityEvents: List<HotEventSummary>
        get() = events.filter(::isSecurityEvent)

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
                coroutineScope {
                    val boardsReq = async { graph.api.hotBoards(category) }
                    val securityReq = async { runCatching { graph.api.hotBoards("security") }.getOrNull() }
                    val eventsReq = async { graph.api.hotEvents() }
                    val trendingReq = async { runCatching { graph.api.hotTrending() }.getOrNull() }
                    val radarReq = async { runCatching { radar.refresh() } }
                    boards = boardsReq.await().boards
                    securityBoards = securityReq.await()?.boards.orEmpty()
                    events = eventsReq.await().events
                    risingItems = trendingReq.await()?.rising.orEmpty()
                    radarReq.await()
                }
                isLoading = false
                storeForWidget()
            } catch (e: ApiException) {
                errorMessage = e.message
                isLoading = false
            }
        }
    }

    fun toggleFollow(event: HotEventSummary) {
        if (followingId != null) return
        val next = !event.followed
        followingId = event.id
        graph.scope.launch {
            try {
                graph.api.setHotEventFollowed(event.id, next)
                events = events.map { if (it.id == event.id) it.copy(followed = next) else it }
            } catch (e: ApiException) {
                errorMessage = e.message
            } finally {
                followingId = null
            }
        }
    }

    private suspend fun storeForWidget() {
        val shared = events.mapNotNull { event ->
            event.sources.firstOrNull()?.let { WidgetHotItem(event.title, it.source.key, it.source.name, it.url) }
        }
        val top = boards.flatMap { board ->
            board.items.take(2).map { WidgetHotItem(it.title, board.source.key, board.source.name, it.url) }
        }
        graph.preferences.widgetHotItems = shared.ifEmpty { top }.take(8)
        graph.refreshWidgets()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HotScreen(workspace: ReadingWorkspace, model: HotModel) {
    val context = LocalContext.current
    var inspectingEventId by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(model) {
        if (model.events.isEmpty() && model.boards.isEmpty()) model.load()
    }
    LaunchedEffect(workspace.pendingHot) {
        val link = workspace.pendingHot ?: return@LaunchedEffect
        workspace.pendingHot = null
        if (link.sourceKey != null) {
            model.tab = HotTab.Boards
            if (model.category != "all") model.showCategory("all")
            model.selectedKey = link.sourceKey
        }
        context.openWeb(link.url)
    }

    Screen("热点") { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            SingleChoiceSegmentedButtonRow(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                HotTab.entries.forEachIndexed { index, entry ->
                    SegmentedButton(
                        selected = model.tab == entry,
                        onClick = { model.tab = entry },
                        shape = SegmentedButtonDefaults.itemShape(index, HotTab.entries.size),
                        label = { Text(entry.label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    )
                }
            }

            when (model.tab) {
                HotTab.Focus -> FocusTab(
                    model = model,
                    onOpenEvent = { inspectingEventId = it },
                    onOpenForYou = { model.tab = HotTab.ForYou },
                    onOpenArticle = workspace::openArticle,
                )
                HotTab.Security -> SecurityTab(
                    model = model,
                    onOpenEvent = { inspectingEventId = it },
                )
                HotTab.ForYou -> PullToRefreshBox(
                    isRefreshing = model.radar.busy,
                    onRefresh = { model.graph.scope.launch { model.radar.refresh() } },
                    modifier = Modifier.fillMaxSize(),
                ) {
                    RadarContent(
                        graph = model.graph,
                        model = model.radar,
                        batch = null,
                        modifier = Modifier.fillMaxSize(),
                        onOpenArticle = workspace::openArticle,
                        onOpenEvent = { inspectingEventId = it },
                    )
                }
                HotTab.Boards -> BoardsTab(model)
            }
        }
    }

    inspectingEventId?.let { eventId ->
        EventDetailSheet(
            model = model,
            eventId = eventId,
            onDismiss = { inspectingEventId = null },
            onOpenArticle = { articleId ->
                inspectingEventId = null
                workspace.openArticle(articleId)
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FocusTab(
    model: HotModel,
    onOpenEvent: (String) -> Unit,
    onOpenForYou: () -> Unit,
    onOpenArticle: (String) -> Unit,
) {
    val events = model.filteredEvents
    val showBriefing = events.size >= 3
    val lead = if (showBriefing) events.first() else null
    val secondary = if (showBriefing) events.drop(1).take(2) else emptyList()
    val rest = if (showBriefing) events.drop(3) else events
    val radarCards = model.radar.feed?.cards.orEmpty().filterNot { it.reduced }
    val radarUnread = radarCards.count { !it.opened }
    val radarPreview = remember(radarCards) {
        val pool = radarCards.filter { !it.opened }.ifEmpty { radarCards }
        pool.sortedByDescending {
            (if (it.kind == "event") 40.0 else 0.0) + (if (it.rising) 20.0 else 0.0) + it.heat.coerceAtMost(40.0)
        }.take(2)
    }

    PullToRefreshBox(model.isLoading, model::load, Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item { ChipRow(categories, model.eventCategory) { model.eventCategory = it } }

            if (model.errorMessage != null && events.isEmpty()) {
                item {
                    Box(Modifier.fillParentMaxHeight(0.6f)) {
                        EmptyState(Icons.Outlined.CloudOff, "加载失败", model.errorMessage) {
                            TextButton(model::load) { Text("重试") }
                        }
                    }
                }
            } else if (model.isLoading && events.isEmpty()) {
                item { Loading() }
            } else if (events.isEmpty()) {
                item { Note("当前分类下暂无跨平台热点事件") }
            } else {
                if (lead != null) {
                    item(key = "lead:${lead.id}") {
                        LeadEventCard(
                            event = lead,
                            savingFollow = model.followingId == lead.id,
                            onClick = { onOpenEvent(lead.id) },
                            onFollow = { model.toggleFollow(lead) },
                        )
                    }
                }
                if (secondary.isNotEmpty()) {
                    itemsIndexed(secondary, key = { _, e -> "sec:${e.id}" }) { idx, event ->
                        SecondaryEventCard(
                            event = event,
                            position = idx + 2,
                            savingFollow = model.followingId == event.id,
                            onClick = { onOpenEvent(event.id) },
                            onFollow = { model.toggleFollow(event) },
                        )
                    }
                }
                if (model.eventCategory == "all" && radarPreview.isNotEmpty()) {
                    item(key = "for-you-preview") {
                        ForYouPreviewCard(
                            cards = radarPreview,
                            unreadCount = radarUnread,
                            totalCount = radarCards.size,
                            onOpenAll = onOpenForYou,
                            onOpenEvent = onOpenEvent,
                            onOpenArticle = onOpenArticle,
                        )
                    }
                }
                if (rest.isNotEmpty()) {
                    item { SectionTitle(if (showBriefing) "更多热点事件" else "热点事件") }
                    itemsIndexed(rest, key = { _, e -> "row:${e.id}" }) { idx, event ->
                        EventIndexRow(
                            event = event,
                            position = (if (showBriefing) 4 else 1) + idx,
                            savingFollow = model.followingId == event.id,
                            onClick = { onOpenEvent(event.id) },
                            onFollow = { model.toggleFollow(event) },
                        )
                        if (idx < rest.lastIndex) {
                            HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
                        }
                    }
                }
                if (model.eventCategory == "all" && model.risingItems.isNotEmpty()) {
                    item {
                        Row(
                            Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Outlined.TrendingUp, null, Modifier.size(16.dp), tint = rising)
                            Text("正在升温", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                    items(model.risingItems.take(6), key = { "rise:${it.source.key}:${it.id}" }) { item ->
                        RisingRow(item)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SecurityTab(
    model: HotModel,
    onOpenEvent: (String) -> Unit,
) {
    val context = LocalContext.current
    val secEvents = model.securityEvents
    val sourceChips = listOf("all" to "全部") + model.securityBoards.map { it.source.key to it.source.name }
    val feedItems = remember(model.securityBoards, model.securitySourceKey) {
        model.securityBoards
            .filter { model.securitySourceKey == "all" || it.source.key == model.securitySourceKey }
            .flatMap { board -> board.items.map { board.source to it } }
            .sortedBy { it.second.rank }
            .take(40)
    }

    PullToRefreshBox(model.isLoading, model::load, Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (secEvents.isNotEmpty()) {
                item {
                    Row(
                        Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Outlined.Security, null, Modifier.size(16.dp), tint = falling)
                        Text("跨源漏洞焦点", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                item(key = "sec-lead:${secEvents.first().id}") {
                    val lead = secEvents.first()
                    LeadEventCard(
                        event = lead,
                        savingFollow = model.followingId == lead.id,
                        onClick = { onOpenEvent(lead.id) },
                        onFollow = { model.toggleFollow(lead) },
                    )
                }
                if (secEvents.size > 1) {
                    itemsIndexed(secEvents.drop(1), key = { _, e -> "sec-row:${e.id}" }) { idx, event ->
                        EventIndexRow(
                            event = event,
                            position = idx + 2,
                            savingFollow = model.followingId == event.id,
                            onClick = { onOpenEvent(event.id) },
                            onFollow = { model.toggleFollow(event) },
                        )
                    }
                }
            }

            item { SectionTitle("漏洞披露与安全快讯") }
            if (sourceChips.size > 1) {
                item { ChipRow(sourceChips, model.securitySourceKey) { model.securitySourceKey = it } }
            }

            if (model.isLoading && feedItems.isEmpty() && secEvents.isEmpty()) {
                item { Loading() }
            } else if (feedItems.isEmpty()) {
                item { Note("正在拉取最新漏洞通告，下拉刷新查看") }
            } else {
                items(feedItems, key = { (src, item) -> "vuln:${src.key}:${item.id}" }) { (src, item) ->
                    val ids = extractVulnIds("${item.title} ${item.desc.orEmpty()}")
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clickable { context.openWeb(item.url) }
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                src.name,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            if (src.key == "cisa-kev") {
                                Surface(shape = RoundedCornerShape(4.dp), color = falling.copy(alpha = 0.14f)) {
                                    Text(
                                        "在野利用",
                                        Modifier.padding(horizontal = 5.dp, vertical = 1.dp),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = falling,
                                    )
                                }
                            }
                            ids.take(2).forEach { id ->
                                Surface(shape = RoundedCornerShape(4.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
                                    Text(
                                        id,
                                        Modifier.padding(horizontal = 5.dp, vertical = 1.dp),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontFamily = FontFamily.Monospace,
                                    )
                                }
                            }
                        }
                        Text(item.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                        item.desc?.takeIf { it.isNotBlank() }?.let { desc ->
                            Text(
                                desc,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f))
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BoardsTab(model: HotModel) {
    val board = model.board
    PullToRefreshBox(model.isLoading, model::load, Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            item { ChipRow(boardAreas, model.boardArea) { model.boardArea = it; model.selectedKey = null } }
            item { ChipRow(categories, model.category, model::showCategory) }
            item {
                ChipRow(
                    model.filteredBoards.map { it.source.key to it.source.name },
                    board?.source?.key,
                ) { model.selectedKey = it }
            }
            when {
                model.errorMessage != null && model.filteredBoards.isEmpty() -> item {
                    Box(Modifier.fillParentMaxHeight(0.6f)) {
                        EmptyState(Icons.Outlined.CloudOff, "加载失败", model.errorMessage) {
                            TextButton(model::load) { Text("重试") }
                        }
                    }
                }
                board == null -> if (model.isLoading) item { Loading() }
                board.items.isEmpty() -> item { Note(board.error ?: "暂无数据") }
                else -> items(board.items, { it.id }) { HotRow(it) }
            }
        }
    }
}

private fun eventRegionSummary(event: HotEventSummary): String {
    val regions = event.sources.map { it.source.region }.distinct()
    return regions.take(3).mapNotNull { regionLabels[it] }.joinToString(" · ")
}

@Composable
private fun LeadEventCard(
    event: HotEventSummary,
    savingFollow: Boolean,
    onClick: () -> Unit,
    onFollow: () -> Unit,
) {
    val regions = eventRegionSummary(event)
    val delta = event.delta.roundToInt()
    ElevatedCard(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        shape = RoundedCornerShape(18.dp),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = highlight.copy(alpha = 0.14f),
                ) {
                    Text(
                        "头条焦点",
                        Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = highlight,
                    )
                }
                if (regions.isNotEmpty()) {
                    Text(
                        regions,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                }
                Spacer(Modifier.weight(1f))
                if (delta > 0) {
                    Text("↑$delta", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = rising)
                }
                Text(
                    "热度 ${event.score.roundToInt()}",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                IconButton(onClick = onFollow, enabled = !savingFollow, modifier = Modifier.size(32.dp)) {
                    Icon(
                        if (event.followed) Icons.Outlined.Star else Icons.Outlined.StarBorder,
                        contentDescription = if (event.followed) "取消关注" else "关注进展",
                        tint = if (event.followed) Starred else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }

            Text(
                event.title,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold,
            )

            Text(
                "${event.sources.size} 个平台同步 · " +
                    event.sources.map { it.source.name }.distinct().take(4).joinToString(" / "),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun SecondaryEventCard(
    event: HotEventSummary,
    position: Int,
    savingFollow: Boolean,
    onClick: () -> Unit,
    onFollow: () -> Unit,
) {
    val delta = event.delta.roundToInt()
    OutlinedCard(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        shape = RoundedCornerShape(14.dp),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "0$position",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = highlight,
                )
                Text(
                    "${event.sources.size} 平台 · ${eventRegionSummary(event)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (delta > 0) {
                    Text("↑$delta", style = MaterialTheme.typography.labelSmall, color = rising)
                }
                Text(
                    "${event.score.roundToInt()}",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                IconButton(onClick = onFollow, enabled = !savingFollow, modifier = Modifier.size(28.dp)) {
                    Icon(
                        if (event.followed) Icons.Outlined.Star else Icons.Outlined.StarBorder,
                        contentDescription = if (event.followed) "取消关注" else "关注进展",
                        tint = if (event.followed) Starred else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
            Text(
                event.title,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                event.sources.map { it.source.name }.distinct().take(3).joinToString(" · "),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun ForYouPreviewCard(
    cards: List<top.ashark.feedwise.data.RadarCard>,
    unreadCount: Int,
    totalCount: Int,
    onOpenAll: () -> Unit,
    onOpenEvent: (String) -> Unit,
    onOpenArticle: (String) -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                Modifier.fillMaxWidth().clickable(onClick = onOpenAll),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Outlined.AutoAwesome, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                Text("与你相关", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                Text(
                    if (unreadCount > 0) "$unreadCount 条未读" else "$totalCount 条",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary,
                )
                Spacer(Modifier.weight(1f))
                Text("全部", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.primary)
            }
            cards.forEachIndexed { index, card ->
                if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f))
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clickable {
                            when {
                                card.kind == "article" && card.key.startsWith("article:") -> onOpenArticle(card.key.removePrefix("article:"))
                                card.kind == "event" && card.key.startsWith("event:") -> onOpenEvent(card.key.removePrefix("event:"))
                                else -> onOpenAll()
                            }
                        }
                        .padding(vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        "${card.topic}" + if (card.kind == "event" && card.reports.size > 1) " · 跨 ${card.reports.size} 平台" else "",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        card.title,
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun EventIndexRow(
    event: HotEventSummary,
    position: Int,
    savingFollow: Boolean,
    onClick: () -> Unit,
    onFollow: () -> Unit,
) {
    val delta = event.delta.roundToInt()
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            position.toString().padStart(2, '0'),
            Modifier.width(24.dp).padding(top = 2.dp),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.End,
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                event.title,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "${event.sources.size} 平台 · " +
                    event.sources.map { it.source.name }.distinct().take(3).joinToString(" / "),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Column(horizontalAlignment = Alignment.End) {
            Text("${event.score.roundToInt()}", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
            if (delta != 0) {
                Text(
                    "${if (delta > 0) "↑" else "↓"}${kotlin.math.abs(delta)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (delta > 0) rising else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        IconButton(onClick = onFollow, enabled = !savingFollow, modifier = Modifier.size(30.dp)) {
            Icon(
                if (event.followed) Icons.Outlined.Star else Icons.Outlined.StarBorder,
                contentDescription = if (event.followed) "取消关注" else "关注进展",
                tint = if (event.followed) Starred else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

@Composable
private fun RisingRow(item: HotRisingItem) {
    val context = LocalContext.current
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { context.openWeb(item.url) }
            .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(item.title, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                "${item.source.name} · #${item.rank}",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        val delta = item.rankDelta ?: 0
        when {
            item.isNew -> Text("新", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = highlight)
            delta > 0 -> Text("↑$delta", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = rising)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EventDetailSheet(
    model: HotModel,
    eventId: String,
    onDismiss: () -> Unit,
    onOpenArticle: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var detail by remember(eventId) { mutableStateOf<HotEventDetail?>(null) }
    var loading by remember(eventId) { mutableStateOf(true) }
    var error by remember(eventId) { mutableStateOf<String?>(null) }
    val summary = model.events.firstOrNull { it.id == eventId }

    LaunchedEffect(eventId) {
        loading = true
        error = null
        try {
            detail = model.graph.api.hotEvent(eventId)
        } catch (e: ApiException) {
            error = e.message
        } finally {
            loading = false
        }
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        LazyColumn(
            Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            item {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        detail?.title ?: summary?.title ?: "事件详情",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.SemiBold,
                    )
                    val score = detail?.score ?: summary?.score ?: 0.0
                    val followed = summary?.followed ?: (detail?.follow != null)
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            if (score > 0) "当前热度 ${score.roundToInt()} · ${detail?.reports?.size ?: summary?.sources?.size ?: 0} 篇报道"
                            else "事件已降温",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (summary != null) {
                            TextButton({ model.toggleFollow(summary) }, enabled = model.followingId != summary.id) {
                                Icon(
                                    if (followed) Icons.Outlined.Star else Icons.Outlined.StarBorder,
                                    null,
                                    Modifier.size(18.dp),
                                    tint = if (followed) Starred else MaterialTheme.colorScheme.primary,
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(if (followed) "已关注" else "关注进展")
                            }
                        }
                    }
                }
            }
            if (loading && detail == null) item { Loading() }
            error?.let { err ->
                item {
                    Note(err, isError = true)
                    TextButton({
                        scope.launch {
                            loading = true
                            error = null
                            runCatching { model.graph.api.hotEvent(eventId) }
                                .onSuccess { detail = it }
                                .onFailure { error = it.message }
                            loading = false
                        }
                    }, Modifier.padding(horizontal = 12.dp)) { Text("重试") }
                }
            }
            detail?.let { info ->
                if (info.articles.isNotEmpty()) {
                    item { SectionTitle("我的订阅相关文章") }
                    items(info.articles, key = { "art:${it.id}" }) { article ->
                        ActionRow(article.title) { onOpenArticle(article.id) }
                    }
                }
                if (info.reports.isNotEmpty()) {
                    item { SectionTitle("各平台报道 (${info.reports.size})") }
                    items(info.reports, key = { it.id }) { report ->
                        val rankText = if (report.rank != null) "#${report.rank}" else "最高 #${report.peakRank}"
                        ActionRow("${report.source.name} $rankText · ${report.title}") {
                            context.openWeb(report.url)
                        }
                    }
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
private fun HotRow(item: HotItem) {
    val context = LocalContext.current
    val colors = MaterialTheme.colorScheme
    HotMenu(item.url) { onLongClick ->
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
private fun HotMenu(url: String?, content: @Composable (onLongClick: (() -> Unit)?) -> Unit) {
    if (url.isNullOrEmpty()) return content(null)
    val context = LocalContext.current
    var isOpen by remember { mutableStateOf(false) }
    Box {
        content { isOpen = true }
        DropdownMenu(isOpen, { isOpen = false }) {
            MenuItem("分享链接", { isOpen = false }) { context.shareText(url) }
        }
    }
}
