package top.ashark.feedwise.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.List
import androidx.compose.material.icons.automirrored.outlined.TrendingUp
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Headphones
import androidx.compose.material.icons.outlined.Highlight
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.PlayCircle
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.Feed
import top.ashark.feedwise.data.Folder
import top.ashark.feedwise.data.SyncEngine
import top.ashark.feedwise.reading.FeedDestination
import top.ashark.feedwise.reading.Overlay
import top.ashark.feedwise.reading.Page
import top.ashark.feedwise.reading.ReadingWorkspace

private val mediaViews = listOf(
    "picture" to Icons.Outlined.Image,
    "video" to Icons.Outlined.PlayCircle,
    "audio" to Icons.Outlined.Headphones,
)

/** Every page with an article list: the home screen on a phone, the sidebar on a tablet. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OverviewScreen(graph: Graph, showsSelection: Boolean, onOpen: (Page) -> Unit) {
    val workspace = graph.workspace
    val preferences = graph.preferences
    val folders by workspace.syncEngine.folders.collectAsState(emptyList())
    val feeds by workspace.syncEngine.feeds.collectAsState(emptyList())
    var renaming by remember { mutableStateOf<Feed?>(null) }
    var unsubscribing by remember { mutableStateOf<Feed?>(null) }

    val folderIds = folders.mapTo(HashSet()) { it.id }
    val byFolder = feeds.groupBy { feed -> feed.folderId?.takeIf { it in folderIds } }
    val views = feeds.mapTo(HashSet()) { it.view }
    val collapsed = preferences.collapsedFolders

    fun isSelected(page: Page) = showsSelection && workspace.selection == page

    @Composable
    fun PageRow(page: Page, icon: ImageVector, count: Int = 0) =
        NavigationRow(page.title, count, isSelected(page), { onOpen(page) }, icon = { Icon(icon, null) })

    @Composable
    fun FeedRow(feed: Feed, isIndented: Boolean) {
        val page = Page.Reader(FeedDestination.Feed(feed.feedId, feed.title))
        NavigationRow(
            feed.title, feed.unreadCount, isSelected(page), { onOpen(page) },
            modifier = if (isIndented) Modifier.padding(start = 24.dp) else Modifier,
            isFailing = feed.consecutiveFailures > 0,
            icon = { FeedIcon(feed) },
            menu = { close ->
                FeedMenu(workspace, feed, folders, close, { renaming = feed }, { unsubscribing = feed })
            },
        )
    }

    Screen(
        "Feedwise",
        actions = {
            IconAction("搜索", Icons.Outlined.Search) {
                onOpen(Page.Reader(FeedDestination.All))
                workspace.beginSearch()
            }
            IconAction("添加订阅", Icons.Outlined.Add) { workspace.subscribeDraft = "" }
            IconAction("设置", Icons.Outlined.Settings) { workspace.overlays += Overlay.Settings }
        },
    ) { padding ->
        PullToRefreshBox(
            workspace.syncEngine.isSyncing,
            { graph.scope.launch { workspace.refresh() } },
            Modifier.fillMaxSize().padding(padding),
        ) {
            LazyColumn(Modifier.fillMaxSize().padding(horizontal = 8.dp)) {
                if (graph.push.instant?.shouldPrompt == true) item { InstantPrompt(graph.push) }
                item { PageRow(Page.Reader(FeedDestination.Unread), Icons.Outlined.Inbox, feeds.sumOf { it.unreadCount }) }
                item { PageRow(Page.Picks, Icons.Outlined.WbSunny) }
                item { PageRow(Page.Reader(FeedDestination.All), Icons.AutoMirrored.Outlined.List) }
                item { PageRow(Page.Reader(FeedDestination.Starred), Icons.Outlined.StarOutline) }
                item { PageRow(Page.Highlights, Icons.Outlined.Highlight) }
                items(mediaViews.filter { it.first in views }) { (view, icon) ->
                    PageRow(Page.Reader(FeedDestination.View(view)), icon)
                }
                item { SyncStatus(workspace.syncEngine) }
                if (showsSelection) {
                    item { SectionTitle("发现") }
                    item { PageRow(Page.Hot, Icons.Outlined.LocalFireDepartment) }
                    item { PageRow(Page.Ai, Icons.Outlined.AutoAwesome) }
                    item { PageRow(Page.Market, Icons.AutoMirrored.Outlined.TrendingUp) }
                }
                if (feeds.isNotEmpty()) item { SectionTitle("订阅源") }
                for (folder in folders) {
                    val members = byFolder[folder.id].orEmpty()
                    val isExpanded = folder.id !in collapsed
                    val page = Page.Reader(FeedDestination.Folder(folder.id, folder.name))
                    item(folder.id) {
                        NavigationRow(
                            folder.name, members.sumOf { it.unreadCount }, isSelected(page), { onOpen(page) },
                            icon = { Icon(Icons.Outlined.Folder, null) },
                            trailing = {
                                IconAction(
                                    if (isExpanded) "收起「${folder.name}」" else "展开「${folder.name}」",
                                    if (isExpanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                                ) {
                                    preferences.collapsedFolders =
                                        if (isExpanded) collapsed + folder.id else collapsed - folder.id
                                }
                            },
                            menu = { close ->
                                MenuItem("全部标为已读", close) { workspace.markAllRead(page.destination) }
                            },
                        )
                    }
                    if (isExpanded) items(members, { it.feedId }) { FeedRow(it, isIndented = true) }
                }
                items(byFolder[null].orEmpty(), { it.feedId }) { FeedRow(it, isIndented = false) }
            }
        }
    }

    renaming?.let { feed ->
        var title by remember(feed) { mutableStateOf(feed.title) }
        AlertDialog(
            onDismissRequest = { renaming = null },
            title = { Text("重命名订阅源") },
            text = {
                OutlinedTextField(
                    title, { title = it },
                    placeholder = { Text(feed.feedTitle ?: feed.url) },
                    singleLine = true,
                )
            },
            dismissButton = { TextButton({ renaming = null }) { Text("取消") } },
            confirmButton = {
                TextButton({
                    workspace.rename(feed, title.trim().ifEmpty { feed.feedTitle ?: feed.url })
                    renaming = null
                }) { Text("重命名") }
            },
        )
    }
    unsubscribing?.let { feed ->
        AlertDialog(
            onDismissRequest = { unsubscribing = null },
            title = { Text("取消订阅「${feed.title}」？") },
            text = { Text("它的文章会从所有设备的列表中移除。") },
            dismissButton = { TextButton({ unsubscribing = null }) { Text("保留") } },
            confirmButton = {
                TextButton({
                    workspace.unsubscribe(feed)
                    unsubscribing = null
                }) { Text("取消订阅", color = MaterialTheme.colorScheme.error) }
            },
        )
    }
}

@Composable
private fun NavigationRow(
    title: String,
    count: Int,
    isSelected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    isFailing: Boolean = false,
    icon: @Composable () -> Unit,
    trailing: @Composable () -> Unit = {},
    menu: (@Composable (close: () -> Unit) -> Unit)? = null,
) = Box(modifier) {
    var isMenuOpen by remember { mutableStateOf(false) }
    val background = if (isSelected) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(background)
            .combinedClickable(
                onLongClickLabel = if (menu != null) "更多操作" else null,
                onLongClick = if (menu != null) ({ isMenuOpen = true }) else null,
                onClick = onClick,
            )
            .heightIn(min = 48.dp).padding(horizontal = 12.dp),
        Arrangement.spacedBy(14.dp),
        Alignment.CenterVertically,
    ) {
        Box(Modifier.size(24.dp), Alignment.Center) { icon() }
        Text(title, Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (isFailing) Icon(Icons.Outlined.ErrorOutline, "抓取失败", Modifier.size(16.dp), MaterialTheme.colorScheme.error)
        if (count > 0) {
            Text(
                "$count",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        trailing()
    }
    if (menu != null) DropdownMenu(isMenuOpen, { isMenuOpen = false }) { menu { isMenuOpen = false } }
}

@Composable
fun MenuItem(title: String, close: () -> Unit, enabled: Boolean = true, action: () -> Unit) = DropdownMenuItem(
    text = { Text(title) },
    onClick = {
        close()
        action()
    },
    enabled = enabled,
)

@Composable
private fun FeedMenu(
    workspace: ReadingWorkspace,
    feed: Feed,
    folders: List<Folder>,
    close: () -> Unit,
    onRename: () -> Unit,
    onUnsubscribe: () -> Unit,
) {
    val context = LocalContext.current
    var isMoving by remember { mutableStateOf(false) }
    if (isMoving) {
        for (folder in folders) {
            MenuItem(folder.name, close, enabled = folder.id != feed.folderId) { workspace.move(feed, folder.id) }
        }
        MenuItem("不分组", close, enabled = feed.folderId != null) { workspace.move(feed, null) }
        return
    }
    MenuItem("全部标为已读", close, enabled = feed.unreadCount > 0) {
        workspace.markAllRead(FeedDestination.Feed(feed.feedId, feed.title))
    }
    MenuItem("立即抓取", close) { workspace.refreshFeed(feed) }
    if (feed.siteUrl != null) MenuItem("打开网站", close) { context.openWeb(feed.siteUrl) }
    MenuItem("复制订阅地址", close) { context.copyText(feed.url) }
    HorizontalDivider()
    MenuItem("重命名…", close, action = onRename)
    MenuItem("移动到…", close = {}) { isMoving = true }
    MenuItem("取消订阅…", close, action = onUnsubscribe)
}

@Composable
private fun FeedIcon(feed: Feed) {
    val shape = RoundedCornerShape(5.dp)
    Box(
        Modifier.size(22.dp).clip(shape).background(MaterialTheme.colorScheme.surfaceVariant),
        Alignment.Center,
    ) {
        Text(feed.title.take(1), style = MaterialTheme.typography.labelMedium)
        if (feed.iconUrl != null) AsyncImage(feed.iconUrl, null, Modifier.fillMaxSize())
    }
}

@Composable
private fun SyncStatus(syncEngine: SyncEngine) {
    val now by produceState(Instant.now(), syncEngine.lastSyncedAt) {
        while (true) {
            value = Instant.now()
            delay(60_000)
        }
    }
    val error = syncEngine.lastError
    val last = syncEngine.lastSyncedAt
    when {
        error != null -> Note("同步失败：$error", isError = true)
        syncEngine.isSyncing -> Note("正在同步…")
        last != null -> {
            val minutes = Duration.between(last, now).toMinutes()
            Note(if (minutes < 1) "刚刚同步" else "$minutes 分钟前同步")
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SubscribeDialog(graph: Graph, draft: String) {
    val workspace = graph.workspace
    val folders by workspace.syncEngine.folders.collectAsState(emptyList())
    var url by remember(draft) { mutableStateOf(draft) }
    var folderId by remember { mutableStateOf<String?>(null) }
    var isSubmitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        isSubmitting = true
        error = null
        graph.scope.launch {
            try {
                error = graph.api.subscribe(url.trim(), folderId).results.firstOrNull()?.error
                if (error == null) {
                    workspace.subscribeDraft = null
                    workspace.syncEngine.sync()
                    // The server fetches a feed it did not know after it has answered.
                    delay(5000)
                    workspace.syncEngine.sync()
                }
            } catch (e: ApiException) {
                error = e.message
            } finally {
                isSubmitting = false
            }
        }
    }

    AlertDialog(
        onDismissRequest = { workspace.subscribeDraft = null },
        title = { Text("添加订阅") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    url, { url = it }, Modifier.fillMaxWidth(),
                    label = { Text("RSS、Atom 或 RSSHub 地址") },
                    isError = error != null,
                    supportingText = error?.let { { Text(it) } },
                )
                if (folders.isNotEmpty()) {
                    Picker("分组", listOf(null to "不分组") + folders.map { it.id to it.name }, folderId) { folderId = it }
                }
            }
        },
        dismissButton = { TextButton({ workspace.subscribeDraft = null }) { Text("取消") } },
        confirmButton = {
            TextButton(::submit, enabled = !isSubmitting && url.isNotBlank()) {
                Text(if (isSubmitting) "正在订阅…" else "订阅")
            }
        },
    )
}
