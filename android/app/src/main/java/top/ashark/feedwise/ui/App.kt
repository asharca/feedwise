package top.ashark.feedwise.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Article
import androidx.compose.material.icons.automirrored.outlined.TrendingUp
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import top.ashark.feedwise.Graph
import top.ashark.feedwise.reading.Overlay
import top.ashark.feedwise.reading.Page

@Composable
fun App(graph: Graph) = FeedwiseTheme {
    UpdateDialog(graph.updater)
    val user = graph.auth.user
    if (user == null) {
        LoginScreen(graph)
        return@FeedwiseTheme
    }
    val workspace = graph.workspace
    LaunchedEffect(user.id) {
        graph.pendingLink?.let(workspace::open)
        graph.pendingLink = null
    }
    val hot = remember(user.id) { HotModel(graph) }
    val market = remember(user.id) { MarketModel(graph) }

    Surface(Modifier.fillMaxSize()) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val isWide = maxWidth >= 840.dp
            val overlays = workspace.overlays
            // An overlay covers what is below rather than replacing it, which keeps that as it was.
            Box(Modifier.covered(overlays.isNotEmpty())) {
                if (isWide) TabletLayout(graph, hot, market) else PhoneLayout(graph, hot, market)
                // Reading aloud goes on after leaving the article, whose screen has its own controls.
                if (!workspace.selection.isReading || workspace.selectedArticleId == null) {
                    Box(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp, 0.dp, 16.dp, 96.dp)) {
                        SpeechControls(graph.speech)
                    }
                }
            }
            // The handler added last goes first, so add this one only once an overlay is there.
            if (overlays.isNotEmpty()) BackHandler { overlays.removeAt(overlays.lastIndex) }
            overlays.forEachIndexed { index, overlay ->
                key(index, overlay) {
                    Surface(Modifier.fillMaxSize().covered(index < overlays.lastIndex)) { OverlayScreen(graph, overlay) }
                }
            }
        }
    }

    workspace.subscribeDraft?.let { SubscribeDialog(graph, it) }
    workspace.errorMessage?.let { message ->
        AlertDialog(
            onDismissRequest = { workspace.errorMessage = null },
            confirmButton = { TextButton({ workspace.errorMessage = null }) { Text("好") } },
            title = { Text("操作未完成") },
            text = { Text(message) },
        )
    }
}

/** Screen readers should not find what the user cannot see. */
private fun Modifier.covered(isCovered: Boolean) = if (isCovered) clearAndSetSemantics { } else this

@Composable
private fun OverlayScreen(graph: Graph, overlay: Overlay) {
    val close = { graph.workspace.overlays.remove(overlay); Unit }
    when (overlay) {
        Overlay.Settings -> SettingsScreen(graph, onBack = close)
        is Overlay.Radar -> RadarScreen(graph, overlay.batch, close)
        Overlay.HotRules -> HotRulesScreen(graph, close)
        Overlay.Channels -> ChannelsScreen(graph, close)
        is Overlay.RuleEditor -> RuleEditorScreen(graph, overlay, close)
        Overlay.AddChannel -> AddChannelScreen(graph, close)
    }
}

private class Destination(val title: String, val icon: ImageVector, val page: Page?)

private val destinations = listOf(
    Destination("阅读", Icons.AutoMirrored.Outlined.Article, page = null),
    Destination("热榜", Icons.Outlined.LocalFireDepartment, Page.Hot),
    Destination("AI 助手", Icons.Outlined.AutoAwesome, Page.Ai),
    Destination("行情", Icons.AutoMirrored.Outlined.TrendingUp, Page.Market),
)

@Composable
private fun PhoneLayout(graph: Graph, hot: HotModel, market: MarketModel) {
    val workspace = graph.workspace
    if (workspace.selection.isReading && workspace.selectedArticleId != null) {
        BackHandler(onBack = workspace::closeArticle)
    } else if (!workspace.selection.isReading) {
        BackHandler { workspace.select(workspace.readingPage) }
    } else if (workspace.isListOpen) {
        BackHandler(onBack = workspace::closeList)
    }

    val depth = when {
        !workspace.selection.isReading -> 0
        workspace.selectedArticleId != null -> 2
        workspace.isListOpen -> 1
        else -> 0
    }
    AnimatedContent(
        depth,
        transitionSpec = {
            val direction = if (targetState > initialState) 1 else -1
            (slideInHorizontally { it / 4 * direction } + fadeIn()) togetherWith
                (slideOutHorizontally { -it / 4 * direction } + fadeOut())
        },
    ) { shown ->
        when (shown) {
            2 -> ReaderScreen(graph, onBack = workspace::closeArticle)
            1 -> ArticleListScreen(workspace, onBack = workspace::closeList)
            else -> Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.navigationBars)) {
                    PageContent(graph, workspace.selection, hot, market) {
                        OverviewScreen(graph, showsSelection = false, onOpen = workspace::enter)
                    }
                }
                NavigationBar {
                    for (item in destinations) {
                        NavigationBarItem(
                            selected = if (item.page == null) workspace.selection.isReading else workspace.selection == item.page,
                            onClick = { workspace.select(item.page ?: workspace.readingPage) },
                            icon = { Icon(item.icon, null) },
                            label = { Text(item.title) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TabletLayout(graph: Graph, hot: HotModel, market: MarketModel) {
    val workspace = graph.workspace
    if (!workspace.selection.isReading) {
        BackHandler { workspace.select(workspace.readingPage) }
    } else if (workspace.selectedArticleId != null) {
        BackHandler(onBack = workspace::closeArticle)
    }
    Row(Modifier.fillMaxSize()) {
        Box(Modifier.width(280.dp).fillMaxHeight()) {
            OverviewScreen(graph, showsSelection = true, onOpen = workspace::enter)
        }
        VerticalDivider()
        PageContent(graph, workspace.selection, hot, market) {
            Row {
                Box(Modifier.width(340.dp).fillMaxHeight()) { ArticleListScreen(workspace, onBack = null) }
                VerticalDivider()
                ReaderScreen(graph, onBack = null)
            }
        }
    }
}

@Composable
private fun PageContent(graph: Graph, page: Page, hot: HotModel, market: MarketModel, reading: @Composable () -> Unit) =
    when (page) {
        is Page.Reader, Page.Picks -> reading()
        Page.Hot -> HotScreen(graph.workspace, hot)
        Page.Ai -> ChatScreen(graph)
        Page.Market -> MarketScreen(market)
    }
