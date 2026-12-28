package top.ashark.feedwise.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Circle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.DoneAll
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.absoluteValue
import kotlin.math.roundToInt
import kotlinx.coroutines.launch
import top.ashark.feedwise.data.Article
import top.ashark.feedwise.reading.ArticleTimeline
import top.ashark.feedwise.reading.FeedDestination
import top.ashark.feedwise.reading.Page
import top.ashark.feedwise.reading.ReadProgress
import top.ashark.feedwise.reading.ReadingWorkspace

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun ArticleListScreen(workspace: ReadingWorkspace, onBack: (() -> Unit)?) {
    if (workspace.readingPage == Page.Highlights) {
        HighlightListScreen(workspace, onBack)
        return
    }
    val timeline = workspace.timeline
    val isCompact = workspace.preferences.compactList
    // Naming the feed on every row is noise when the list is about a single one.
    val showsFeed = (workspace.readingPage as? Page.Reader)?.destination !is FeedDestination.Feed
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()

    LaunchedEffect(timeline.query) { list.scrollToItem(0) }
    LaunchedEffect(workspace.selectedArticleId) {
        val id = workspace.selectedArticleId ?: return@LaunchedEffect
        if (list.layoutInfo.visibleItemsInfo.none { it.key == id }) {
            // Every day adds a header above its articles.
            var index = 0
            for (group in timeline.groups) {
                val position = group.articles.indexOfFirst { it.id == id }
                if (position >= 0) return@LaunchedEffect list.scrollToItem(index + position)
                index += group.articles.size + 1
            }
        }
    }

    Scaffold(topBar = { if (workspace.isSearching) SearchBar(workspace) else ListBar(workspace, onBack) }) { padding ->
        PullToRefreshBox(
            workspace.syncEngine.isSyncing,
            { scope.launch { workspace.refresh() } },
            Modifier.fillMaxSize().padding(padding),
        ) {
            LazyColumn(Modifier.fillMaxSize(), list) {
                for (group in timeline.groups) {
                    stickyHeader(group.title) {
                        Text(
                            group.title,
                            Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface)
                                .padding(horizontal = 16.dp, vertical = 8.dp),
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    items(group.articles, { it.id }) { SwipeableRow(workspace, it, isCompact, showsFeed) }
                }
                if (timeline.articles.isEmpty()) {
                    item { Box(Modifier.fillParentMaxSize()) { EmptyList(workspace) } }
                } else if (timeline.canLoadMore) {
                    // A new key after each page, so it fires again while still in view.
                    item("more-${timeline.articles.size}") { LoadMore(timeline) }
                }
            }
        }
    }
}

@Composable
private fun LoadMore(timeline: ArticleTimeline) {
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { timeline.loadMore() }
    if (timeline.errorMessage == null) {
        Loading()
    } else {
        Box(Modifier.fillMaxWidth().padding(8.dp), Alignment.Center) {
            TextButton({ scope.launch { timeline.loadMore() } }) { Text("加载失败，点按重试") }
        }
    }
}

@Composable
private fun EmptyList(workspace: ReadingWorkspace) {
    val timeline = workspace.timeline
    val scope = rememberCoroutineScope()
    val error = timeline.errorMessage
    when {
        error != null -> EmptyState(Icons.Outlined.CloudOff, "加载失败", error) {
            TextButton({ scope.launch { timeline.loadMore() } }) { Text("重试") }
        }
        !timeline.isReady || timeline.isLoading || workspace.syncEngine.isSyncing -> Loading()
        timeline.query.search.isNotEmpty() ->
            EmptyState(Icons.Outlined.SearchOff, "没有找到「${timeline.query.search}」", "换个关键词，或到「全部文章」里搜索。")
        else -> {
            // Everything cached is read, but there may be older unread articles on the server.
            LaunchedEffect(timeline.query) { timeline.loadMore() }
            EmptyState(Icons.Outlined.TaskAlt, if (workspace.hidesRead) "都读完了" else "还没有文章")
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ListBar(workspace: ReadingWorkspace, onBack: (() -> Unit)?) {
    var isMenuOpen by remember { mutableStateOf(false) }
    var confirming by remember { mutableStateOf<FeedDestination?>(null) }
    val title = workspace.readingPage.title
    TopAppBar(
        title = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        navigationIcon = { if (onBack != null) BackButton(onBack) },
        actions = {
            IconAction("搜索", Icons.Outlined.Search) { workspace.beginSearch() }
            IconAction("全部标为已读", Icons.Outlined.DoneAll, enabled = workspace.markAllReadScope != null) {
                confirming = workspace.markAllReadScope
            }
            Box {
                IconAction("列表选项", Icons.Outlined.MoreVert) { isMenuOpen = true }
                DropdownMenu(isMenuOpen, { isMenuOpen = false }) {
                    CheckItem("只看未读", workspace.hidesRead, workspace.canToggleUnreadOnly, workspace::updateUnreadOnly)
                    CheckItem("紧凑列表", workspace.preferences.compactList) { workspace.preferences.compactList = it }
                }
            }
        },
    )
    confirming?.let { scope ->
        AlertDialog(
            onDismissRequest = { confirming = null },
            title = { Text("将「$title」全部标为已读？") },
            dismissButton = { TextButton({ confirming = null }) { Text("取消") } },
            confirmButton = {
                TextButton({
                    workspace.markAllRead(scope)
                    confirming = null
                }) { Text("全部标为已读") }
            },
        )
    }
}

@Composable
private fun CheckItem(title: String, checked: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) =
    DropdownMenuItem(
        { Text(title) },
        { onChange(!checked) },
        trailingIcon = { Checkbox(checked, null, enabled = enabled) },
        enabled = enabled,
    )

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SearchBar(workspace: ReadingWorkspace) {
    val focus = remember { FocusRequester() }
    BackHandler(onBack = workspace::endSearch)
    LaunchedEffect(Unit) { focus.requestFocus() }
    TopAppBar(
        navigationIcon = { BackButton(workspace::endSearch) },
        title = {
            TextField(
                workspace.searchText, workspace::search,
                Modifier.fillMaxWidth().focusRequester(focus),
                placeholder = { Text("搜索「${workspace.readingPage.title}」") },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = Color.Transparent,
                    unfocusedContainerColor = Color.Transparent,
                    focusedIndicatorColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                ),
            )
        },
        actions = {
            if (workspace.searchText.isNotEmpty()) IconAction("清除", Icons.Outlined.Close) { workspace.search("") }
        },
    )
}

/** Drag right to change completion, left to change the star. The row always slides back. */
@Composable
private fun SwipeableRow(workspace: ReadingWorkspace, article: Article, isCompact: Boolean, showsFeed: Boolean) {
    val scope = rememberCoroutineScope()
    val offset = remember { Animatable(0f) }
    val threshold = with(LocalDensity.current) { 88.dp.toPx() }
    val haptics = LocalHapticFeedback.current
    val isArmed by remember { derivedStateOf { offset.value.absoluteValue >= threshold } }
    // Felt at the point where letting go acts, in either direction.
    LaunchedEffect(isArmed) {
        if (offset.value != 0f) {
            haptics.performHapticFeedback(
                if (isArmed) HapticFeedbackType.GestureThresholdActivate else HapticFeedbackType.SegmentTick,
            )
        }
    }
    val drag = rememberDraggableState { delta ->
        scope.launch { offset.snapTo((offset.value + delta).coerceIn(-threshold * 1.5f, threshold * 1.5f)) }
    }
    Box(
        Modifier.draggable(
            drag,
            Orientation.Horizontal,
            onDragStopped = {
                if (offset.value >= threshold) workspace.toggleFinished(article)
                if (offset.value <= -threshold) workspace.toggleStar(article)
                offset.animateTo(0f)
            },
        ),
    ) {
        val isRight by remember { derivedStateOf { offset.value > 0 } }
        val isMoving by remember { derivedStateOf { offset.value != 0f } }
        if (isMoving) {
            val colors = MaterialTheme.colorScheme
            val color by animateColorAsState(
                if (!isArmed) colors.surfaceContainerHighest else if (isRight) colors.primary else Starred,
            )
            Row(
                Modifier.matchParentSize().background(color).padding(horizontal = 24.dp),
                Arrangement.spacedBy(8.dp, if (isRight) Alignment.Start else Alignment.End),
                Alignment.CenterVertically,
            ) {
                val tint = if (!isArmed) colors.onSurfaceVariant else if (isRight) colors.onPrimary else Color.Black
                val finished = ReadProgress.isFinished(article.readProgress)
                Icon(
                    when {
                        isRight -> if (finished) Icons.Outlined.Circle else Icons.Filled.CheckCircle
                        else -> if (article.isStarred) Icons.Outlined.StarOutline else Icons.Filled.Star
                    },
                    null,
                    tint = tint,
                )
                Text(
                    when {
                        isRight -> if (finished) "未读完" else "读完"
                        else -> if (article.isStarred) "取消" else "星标"
                    },
                    color = tint,
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        }
        Box(Modifier.offset { IntOffset(offset.value.roundToInt(), 0) }) {
            ArticleRow(workspace, article, isCompact, showsFeed)
        }
    }
}

private val timeFormat = DateTimeFormatter.ofPattern("HH:mm")

@Composable
private fun ArticleRow(workspace: ReadingWorkspace, article: Article, isCompact: Boolean, showsFeed: Boolean) {
    val context = LocalContext.current
    val colors = MaterialTheme.colorScheme
    var isMenuOpen by remember { mutableStateOf(false) }
    val isOpen = workspace.selectedArticleId == article.id
    Box {
        Row(
            Modifier.fillMaxWidth().background(if (isOpen) colors.secondaryContainer else colors.surface)
                .combinedClickable(
                    onLongClickLabel = "更多操作",
                    onLongClick = { isMenuOpen = true },
                    onClick = { workspace.selectArticle(article.id) },
                )
                .padding(horizontal = 16.dp, vertical = if (isCompact) 8.dp else 12.dp),
            Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier.padding(top = 8.dp).size(7.dp)
                    .background(if (article.isRead) Color.Transparent else colors.primary, CircleShape)
                    .semantics { if (!article.isRead) contentDescription = "未读" },
            )
            Column(Modifier.weight(1f), Arrangement.spacedBy(if (isCompact) 1.dp else 4.dp)) {
                Text(
                    article.title,
                    color = if (article.isRead) colors.onSurfaceVariant else colors.onSurface,
                    // One weight for both states: a title that rewraps on being read leaves its row misshapen.
                    style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium),
                    maxLines = if (isCompact) 1 else 2,
                    overflow = TextOverflow.Ellipsis,
                )
                val snippet = (article.aiSummary ?: article.summary)?.ifBlank { null }
                if (!isCompact && snippet != null) {
                    Text(
                        snippet,
                        color = colors.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Metadata(article, showsFeed)
            }
            if (!isCompact && article.imageUrl != null) {
                AsyncImage(
                    article.imageUrl, null,
                    Modifier.size(72.dp).clip(RoundedCornerShape(10.dp)).background(colors.surfaceVariant),
                    contentScale = ContentScale.Crop,
                )
            }
        }
        DropdownMenu(isMenuOpen, { isMenuOpen = false }) {
            val close = { isMenuOpen = false }
            CompletionMenuItems(workspace, article, close)
            MenuItem(if (article.isStarred) "取消星标" else "加星标", close) { workspace.toggleStar(article) }
            if (article.url != null) {
                MenuItem("在浏览器中打开", close) { context.openWeb(article.url) }
                MenuItem("复制链接", close) { context.copyText(article.url) }
                MenuItem("分享…", close) { context.shareText(article.url) }
            }
        }
    }
}

@Composable
fun CompletionMenuItems(workspace: ReadingWorkspace, article: Article, close: () -> Unit) {
    if (!ReadProgress.isFinished(article.readProgress)) {
        MenuItem("标为读完", close) { workspace.reader.setFinished(article, true) }
    }
    if (article.isRead || ReadProgress.isFinished(article.readProgress)) {
        MenuItem("标为未读完", close) { workspace.reader.setFinished(article, false) }
    }
}

@Composable
private fun Metadata(article: Article, showsFeed: Boolean) =
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        val style = MaterialTheme.typography.labelMedium
        val color = MaterialTheme.colorScheme.onSurfaceVariant
        if (article.importance == "high") Text("重要", color = MaterialTheme.colorScheme.error, style = style)
        if (showsFeed && article.feedTitle != null) {
            Text(
                article.feedTitle, Modifier.weight(1f, fill = false),
                color, style = style, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
        Text(article.sortDate.atZone(ZoneId.systemDefault()).format(timeFormat), color = color, style = style)
        ReadProgress.percent(article.readProgress)?.let { Text("读到 $it%", color = color, style = style) }
        if (article.isStarred) Icon(Icons.Outlined.Star, "已加星标", Modifier.size(14.dp), Starred)
    }
