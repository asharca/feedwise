package top.ashark.feedwise.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Highlight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import top.ashark.feedwise.data.Highlight
import top.ashark.feedwise.reading.Page
import top.ashark.feedwise.reading.ReadingWorkspace

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HighlightListScreen(workspace: ReadingWorkspace, onBack: (() -> Unit)?) {
    val collection = workspace.reader.highlights
    Screen(Page.Highlights.title, onBack) { padding ->
        PullToRefreshBox(
            collection.refreshing,
            { collection.load() },
            Modifier.fillMaxSize().padding(padding),
        ) {
            HighlightRows(workspace, articleOnly = false, onOpen = workspace::openHighlight)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArticleHighlights(workspace: ReadingWorkspace, close: () -> Unit) {
    ModalBottomSheet(close) {
        SectionTitle("本文片段")
        HighlightRows(workspace, articleOnly = true) {
            close()
            workspace.reader.locate(it)
        }
    }
}

@Composable
private fun HighlightRows(workspace: ReadingWorkspace, articleOnly: Boolean, onOpen: (Highlight) -> Unit) {
    val reader = workspace.reader
    val collection = reader.highlights
    val items = if (articleOnly) collection.inArticle else collection.items
    val error = if (articleOnly) collection.articleError else collection.error
    val loading = if (articleOnly) collection.loadingArticle else collection.loading
    var deleting by remember { mutableStateOf<Highlight?>(null) }
    LazyColumn(Modifier.fillMaxSize()) {
        items(items, key = { it.id }) { item ->
            val selected = !articleOnly && workspace.selectedArticleId == item.articleId
            Row(
                Modifier.fillMaxWidth().background(if (selected) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent)
                    .clickable(onClickLabel = "定位到原文") { onOpen(item) }.padding(start = 16.dp, end = 4.dp, top = 12.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f), Arrangement.spacedBy(8.dp)) {
                    Text(item.text, style = MaterialTheme.typography.bodyLarge)
                    if (!articleOnly) Text(
                        item.title, maxLines = 2, overflow = TextOverflow.Ellipsis,
                        style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
                    )
                }
                IconAction("删除片段", Icons.Outlined.DeleteOutline) { deleting = item }
            }
            HorizontalDivider()
        }
        when {
            loading -> if (articleOnly || !collection.refreshing) item { Loading() }
            error != null -> item {
                Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Note(error, isError = true)
                    TextButton({
                        if (articleOnly) collection.openArticle(reader.article?.id) else collection.retry()
                    }) { Text("重试") }
                }
            }
            !articleOnly && collection.nextCursor != null -> item {
                LaunchedEffect(collection.nextCursor) { collection.load(collection.nextCursor) }
            }
            items.isEmpty() -> item {
                Box(Modifier.fillParentMaxSize()) {
                    EmptyState(Icons.Outlined.Highlight, "还没有收藏片段", "长按选中正文中的文字，点按「收藏片段」。")
                }
            }
        }
    }
    deleting?.let { item ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("删除收藏片段？") },
            text = { Text(item.text, maxLines = 5, overflow = TextOverflow.Ellipsis) },
            dismissButton = { TextButton({ deleting = null }) { Text("取消") } },
            confirmButton = {
                TextButton({
                    workspace.deleteHighlight(item)
                    deleting = null
                }) { Text("删除", color = MaterialTheme.colorScheme.error) }
            },
        )
    }
}
