package top.ashark.feedwise.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Rect
import android.os.SystemClock
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.RowScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Article
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Circle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.FormatSize
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.BottomAppBar
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlin.math.roundToInt
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.data.FeedwiseJson
import top.ashark.feedwise.data.Highlight
import top.ashark.feedwise.data.HighlightRequest
import top.ashark.feedwise.data.ReaderStyle
import top.ashark.feedwise.reading.ArticleReader
import top.ashark.feedwise.reading.Page
import top.ashark.feedwise.reading.ReadProgress
import top.ashark.feedwise.reading.ReaderColors
import top.ashark.feedwise.reading.ReaderDocument
import top.ashark.feedwise.reading.ReaderHighlights
import top.ashark.feedwise.reading.ReaderHtml
import top.ashark.feedwise.reading.ReadingWorkspace
import top.ashark.feedwise.system.SpeechPlayer

/** With [onBack] it is a phone's screen, with the actions within reach of the thumb. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReaderScreen(graph: Graph, onBack: (() -> Unit)?) {
    val workspace = graph.workspace
    val reader = workspace.reader
    if (reader.article == null) {
        EmptyState(Icons.AutoMirrored.Outlined.MenuBook, "选择一篇文章", "从左侧列表中打开。")
        return
    }
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(reader.article?.feedTitle.orEmpty(), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { if (onBack != null) BackButton(onBack) },
                actions = {
                    if (onBack == null) ArticleActions(workspace)
                    StyleButton(reader)
                    ArticleMenu(graph)
                    if (onBack == null) NextButton(workspace)
                },
            )
        },
        bottomBar = {
            if (onBack != null) {
                BottomAppBar {
                    ArticleActions(workspace)
                    Spacer(Modifier.weight(1f))
                    NextButton(workspace)
                }
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            ArticleWebView(reader)
            if (reader.isLoading) Loading(Modifier.align(Alignment.Center))
            LinearProgressIndicator(
                { reader.progress.toFloat() },
                Modifier.fillMaxWidth(),
                trackColor = Color.Transparent,
                gapSize = 0.dp,
                drawStopIndicator = {},
            )
            Column(
                Modifier.align(Alignment.BottomCenter).padding(16.dp),
                Arrangement.spacedBy(8.dp),
                Alignment.CenterHorizontally,
            ) { Banners(reader, graph.speech) }
        }
    }
}

@Composable
private fun ArticleActions(workspace: ReadingWorkspace) {
    val reader = workspace.reader
    val article = reader.article ?: return
    val scope = rememberCoroutineScope()
    if (ReadProgress.isFinished(article.readProgress)) {
        IconAction("标为未读完", Icons.Filled.CheckCircle, tint = MaterialTheme.colorScheme.primary) { workspace.toggleFinished(article) }
    } else {
        IconAction("标为读完", Icons.Outlined.Circle) { workspace.toggleFinished(article) }
    }
    if (article.isStarred) IconAction("取消星标", Icons.Filled.Star, tint = Starred) { workspace.toggleStar(article) }
    else IconAction("加星标", Icons.Outlined.StarOutline) { workspace.toggleStar(article) }
    if (reader.isLoadingFullText) {
        BusyAction()
    } else {
        IconAction(
            if (reader.showsFullText) "显示原文" else "显示全文",
            Icons.AutoMirrored.Outlined.Article,
            tint = if (reader.showsFullText) MaterialTheme.colorScheme.primary else Color.Unspecified,
        ) { scope.launch { reader.toggleFullText() } }
    }
    if (reader.isSummarizing) BusyAction()
    else IconAction("AI 摘要", Icons.Outlined.AutoAwesome, enabled = article.aiSummary == null) {
        scope.launch { reader.summarize() }
    }
}

@Composable
private fun BusyAction() = Box(Modifier.size(48.dp), Alignment.Center) {
    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
}

@Composable
private fun NextButton(workspace: ReadingWorkspace) {
    if (workspace.readingPage == Page.Highlights) return
    val scope = rememberCoroutineScope()
    IconAction("下一篇未读", Icons.Outlined.KeyboardArrowDown) { scope.launch { workspace.selectNextUnread() } }
}

@Composable
private fun ArticleMenu(graph: Graph) {
    val context = LocalContext.current
    val reader = graph.workspace.reader
    val article = reader.article ?: return
    var isOpen by remember { mutableStateOf(false) }
    val close = { isOpen = false }
    var showHighlights by remember(article.id) { mutableStateOf(false) }
    if (showHighlights) ArticleHighlights(graph.workspace) { showHighlights = false }
    Box {
        IconAction("更多", Icons.Outlined.MoreVert) { isOpen = true }
        DropdownMenu(isOpen, close) {
            CompletionMenuItems(graph.workspace, article, close)
            MenuItem("本文片段", close) { showHighlights = true }
            if (article.url != null) {
                MenuItem("在浏览器中打开", close) { context.openWeb(article.url) }
                MenuItem("复制链接", close) { context.copyText(article.url) }
                MenuItem("分享…", close) { context.shareText(article.url) }
            }
            if (graph.speech.articleId == article.id) MenuItem("停止朗读", close) { graph.speech.stop() }
            else MenuItem("朗读", close) { graph.speech.play(article.id, article.title, reader.speechText) }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StyleButton(reader: ArticleReader) {
    var isOpen by remember { mutableStateOf(false) }
    IconAction("排版", Icons.Outlined.FormatSize) { isOpen = true }
    if (isOpen) {
        ModalBottomSheet({ isOpen = false }) {
            Column(Modifier.navigationBarsPadding().padding(bottom = 16.dp)) { StyleControls(reader) }
        }
    }
}

/** Shown from the reader and in settings. */
@Composable
fun StyleControls(reader: ArticleReader) = Column(Modifier.padding(horizontal = 16.dp)) {
    val style = reader.style
    val sizes = ReaderStyle.fontSizes
    Segments(listOf(false to "黑体", true to "宋体"), style.usesSerif) { reader.style = style.copy(usesSerif = it) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("字号 ${style.fontSize}", Modifier.weight(1f))
        Slider(
            style.fontSize.toFloat(), { reader.style = style.copy(fontSize = it.roundToInt()) }, Modifier.weight(3f),
            valueRange = sizes.first.toFloat()..sizes.last.toFloat(),
            steps = sizes.last - sizes.first - 1,
        )
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("行距", Modifier.weight(1f))
        Slider(style.lineHeight, { reader.style = style.copy(lineHeight = it) }, Modifier.weight(3f), valueRange = 1.4f..2.1f)
    }
}

@Composable
private fun Banners(reader: ArticleReader, speech: SpeechPlayer) {
    reader.errorMessage?.let {
        Banner {
            Text(it, Modifier.weight(1f, fill = false), color = MaterialTheme.colorScheme.error)
            IconAction("关闭提示", Icons.Outlined.Close, onClick = reader::dismissError)
        }
    }
    speech.errorMessage?.let {
        Banner {
            Text(it, Modifier.weight(1f, fill = false), color = MaterialTheme.colorScheme.error)
            IconAction("关闭提示", Icons.Outlined.Close) { speech.errorMessage = null }
        }
    }
    reader.notice?.let { Banner { Text(it, Modifier.padding(vertical = 12.dp)) } }
    reader.resumedPercent?.let {
        Banner {
            Text("已回到上次读到的 $it%")
            TextButton(reader::restartFromTop) { Text("从头阅读") }
        }
    }
    SpeechControls(speech)
}

@Composable
fun SpeechControls(speech: SpeechPlayer) {
    if (speech.articleId == null) return
    Banner {
        Text(speech.title, Modifier.weight(1f, fill = false), maxLines = 1, overflow = TextOverflow.Ellipsis)
        IconAction(
            if (speech.isPaused) "继续朗读" else "暂停朗读",
            if (speech.isPaused) Icons.Outlined.PlayArrow else Icons.Outlined.Pause,
            onClick = speech::togglePause,
        )
        IconAction("停止朗读", Icons.Outlined.Stop, onClick = speech::stop)
    }
}

@Composable
private fun Banner(content: @Composable RowScope.() -> Unit) = Surface(
    shape = MaterialTheme.shapes.extraLarge,
    color = MaterialTheme.colorScheme.surfaceContainerHigh,
    shadowElevation = 3.dp,
) {
    Row(Modifier.padding(start = 16.dp, end = 8.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically, content)
}

@Composable
private fun ArticleWebView(reader: ArticleReader) {
    val colors = MaterialTheme.colorScheme
    val isDark = isSystemInDarkTheme()
    val variables = ReaderHtml.variables(
        reader.style,
        ReaderColors(
            text = colors.onSurface.css,
            muted = colors.onSurfaceVariant.css,
            link = colors.primary.css,
            border = colors.outlineVariant.css,
            fill = colors.surfaceContainerHigh.css,
            isDark = isDark,
        ),
    )
    val context = LocalContext.current
    var crashes by remember { mutableStateOf(0) }
    key(crashes) {
        val view = remember { ReaderWebView(context, reader, onCrash = { crashes++ }) }
        DisposableEffect(view) {
            onDispose {
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
            }
        }
        LaunchedEffect(view, reader.document) { view.show(reader.document, variables) }
        LaunchedEffect(view, reader.highlights.inArticle, reader.pendingHighlight, reader.isLoading) {
            view.highlight()
        }
        LaunchedEffect(view, variables) { view.run(ReaderHtml.styleScript(variables)) }
        val firstRequest = remember { reader.topRequests }
        LaunchedEffect(view, reader.topRequests) { if (reader.topRequests != firstRequest) view.scrollToTop() }
        AndroidView({ view }, Modifier.fillMaxSize())
    }
}

private val Color.css: String get() = "#%06X".format(toArgb() and 0xFFFFFF)

/** Draws an article and tells the reader how far it was scrolled by hand. */
@SuppressLint("ViewConstructor", "SetJavaScriptEnabled", "ClickableViewAccessibility")
private class ReaderWebView(context: Context, private val reader: ArticleReader, private val onCrash: () -> Unit) :
    WebView(context) {
    private var page = 0
    private var isLoaded = false
    private var restoringUntil = 0L
    private var baseUrl: String? = null
    private var document: ReaderDocument? = null
    private var rendered = emptyList<Highlight>()

    init {
        setBackgroundColor(android.graphics.Color.TRANSPARENT)
        // For our own scripts only: the page's policy blocks any that an article brings along.
        settings.javaScriptEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        webViewClient = Client()
        setOnTouchListener { _, _ ->
            restoringUntil = 0
            false
        }
        setOnScrollChangeListener { _, _, y, _, _ ->
            if (isLoaded && SystemClock.uptimeMillis() >= restoringUntil) {
                val range = computeVerticalScrollRange() - computeVerticalScrollExtent()
                reader.didScroll(if (range > 0) y.toDouble() / range else 0.0)
            }
        }
    }

    override fun startActionMode(callback: ActionMode.Callback, type: Int): ActionMode? {
        if (type != ActionMode.TYPE_FLOATING) return super.startActionMode(callback, type)
        return super.startActionMode(SelectionMenu(callback), type)
    }

    private inner class SelectionMenu(private val original: ActionMode.Callback) : ActionMode.Callback2() {
        private val saveId = View.generateViewId()

        private fun addAction(menu: Menu) {
            if (menu.findItem(saveId) == null) {
                menu.add(Menu.NONE, saveId, Menu.FIRST, "收藏片段").setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
            }
        }

        override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
            if (!original.onCreateActionMode(mode, menu)) return false
            addAction(menu)
            return true
        }

        override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean {
            val changed = original.onPrepareActionMode(mode, menu)
            addAction(menu)
            return changed
        }

        override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
            if (item.itemId != saveId) return original.onActionItemClicked(mode, item)
            val current = document ?: return true
            evaluateJavascript(ReaderHighlights.selection(current.articleId)) { result ->
                if (current !== reader.document) return@evaluateJavascript
                when (result) {
                    "null" -> reader.announce("请在正文中选择文字")
                    "false" -> reader.announce("每个片段最多 4000 个字符")
                    else -> reader.saveHighlight(FeedwiseJson.decodeFromString<HighlightRequest>(result))
                }
                mode.finish()
            }
            return true
        }

        override fun onDestroyActionMode(mode: ActionMode) = original.onDestroyActionMode(mode)

        override fun onGetContentRect(mode: ActionMode, view: View, outRect: Rect) {
            if (original is ActionMode.Callback2) original.onGetContentRect(mode, view, outRect)
            else super.onGetContentRect(mode, view, outRect)
        }
    }

    fun highlight() {
        if (!isLoaded || document !== reader.document || reader.isLoading) return
        val focus = reader.pendingHighlight
        val items = reader.highlights.inArticle
        if (focus == null && rendered == items) return
        val visible = if (focus != null && items.none { it.id == focus.id }) items + focus else items
        rendered = visible
        val expected = page
        evaluateJavascript(ReaderHighlights.render(visible, focus)) { found ->
            if (focus != null && page == expected && document === reader.document) reader.didLocate(focus, found == "true")
        }
    }

    fun show(document: ReaderDocument?, variables: Map<String, String>) {
        page++
        isLoaded = false
        this.document = document
        rendered = emptyList()
        baseUrl = document?.baseUrl
        val html = document?.let { ReaderHtml.build(it, variables, page) }.orEmpty()
        loadDataWithBaseURL(baseUrl, html, "text/html", "utf-8", null)
    }

    /** The previous page can report late, after this one started loading, so ask which one is there. */
    private fun checkLoaded() {
        if (isLoaded) return
        val expected = page
        evaluateJavascript("document.documentElement.dataset.page") { shown ->
            if (isLoaded || page != expected || shown != "\"$expected\"") return@evaluateJavascript
            isLoaded = true
            val progress = reader.progress
            highlight()
            if (progress > 0 && reader.pendingHighlight == null) {
                restoringUntil = SystemClock.uptimeMillis() + ReaderHtml.RESTORE_MILLIS
                run(ReaderHtml.restoreScript(progress))
            }
        }
    }

    fun run(script: String) = evaluateJavascript(script, null)

    fun scrollToTop() {
        restoringUntil = SystemClock.uptimeMillis() + 1000
        run("window.scrollTo({ top: 0, behavior: 'smooth' })")
    }

    private inner class Client : WebViewClient() {
        // Images may take long after the text is there.
        override fun onPageCommitVisible(view: WebView, url: String?) = checkLoaded()

        override fun onPageFinished(view: WebView, url: String?) = checkLoaded()

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (!request.isForMainFrame) return false
            val url = request.url
            if (url.fragment != null && url.toString().substringBefore('#') == baseUrl?.substringBefore('#')) return false
            // Never leave the article: the page would replace it.
            if (url.scheme == "mailto") context.sendMail(url)
            else context.openWeb(url.toString())
            return true
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            onCrash()
            return true
        }
    }
}
