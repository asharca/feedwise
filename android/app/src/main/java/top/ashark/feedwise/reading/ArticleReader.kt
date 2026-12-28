package top.ashark.feedwise.reading

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.Article
import top.ashark.feedwise.data.ArticleContent
import top.ashark.feedwise.data.Highlight
import top.ashark.feedwise.data.HighlightRequest
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.data.SyncEngine

/** A page for the web view. A new instance means it has to load, scrolled to the reader's progress. */
class ReaderDocument(
    val articleId: String,
    val title: String,
    val meta: String,
    val summary: String?,
    val body: String,
    val baseUrl: String?,
)

/** The open article with its loading and scroll state. The screen only draws it and reports scrolling. */
class ArticleReader(
    private val api: ApiClient,
    private val syncEngine: SyncEngine,
    private val preferences: Preferences,
    private val scope: CoroutineScope,
) {
    val highlights = Highlights(api, scope)
    var pendingHighlight by mutableStateOf<Highlight?>(null)
        private set
    var article by mutableStateOf<Article?>(null)
        private set
    var document by mutableStateOf<ReaderDocument?>(null)
        private set
    var showsFullText by mutableStateOf(false)
        private set
    var isLoading by mutableStateOf(false)
        private set
    var isLoadingFullText by mutableStateOf(false)
        private set
    var isSummarizing by mutableStateOf(false)
        private set
    var progress by mutableStateOf(0.0)
        private set
    var resumedPercent by mutableStateOf<Int?>(null)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set

    /** A passing remark that clears itself. */
    var notice by mutableStateOf<String?>(null)
        private set

    /** Counts requests to scroll to the top. */
    var topRequests by mutableStateOf(0)
        private set

    private var styleState by mutableStateOf(preferences.readerStyle)
    var style
        get() = styleState
        set(value) {
            styleState = value
            preferences.readerStyle = value
        }

    private var content: ArticleContent? = null
    private var triedOtherBody = false
    private var progressChanged = false
    private var unsavedProgress: Double? = null
    private var loading: Job? = null
    private var saving: Job? = null
    private var clearing: Job? = null
    private val prefetching = HashSet<String>()

    // Opening

    fun open(newArticle: Article) {
        highlights.openArticle(newArticle.id)
        pendingHighlight = null
        if (!newArticle.isRead) syncEngine.updateArticleState(newArticle, isRead = true)
        if (newArticle.id == article?.id) {
            // Opened again after its body failed to load.
            if (loading?.isActive != true) load(newArticle.id)
            return
        }
        flushProgress()
        reset()
        article = newArticle.copy(isRead = true)
        progress = ReadProgress.resumeFrom(newArticle.readProgress)
        document = null
        load(newArticle.id)
    }

    private fun load(id: String) {
        loading?.cancel()
        errorMessage = null
        loading = scope.launch {
            content = syncEngine.read { content(id) }
            val fresh = isFresh(content)
            isLoading = content?.html == null || (pendingHighlight != null && !fresh)
            if (document == null) {
                render()
                announceResume()
            }
            if (fresh) return@launch
            try {
                val detail = api.article(id)
                val stored = syncEngine.storeDetail(if (progressChanged) detail.copy(readProgress = null) else detail)
                content = syncEngine.read { content(id) }
                isLoading = false
                if (!progressChanged) {
                    // Another device may have read further since the last sync.
                    progress = ReadProgress.resumeFrom(stored.readProgress)
                    announceResume()
                }
                render()
            } catch (e: ApiException) {
                isLoading = false
                if (content?.html == null) {
                    errorMessage = "正文加载失败：${e.message}"
                    render()
                }
            }
        }
    }

    private fun isFresh(content: ArticleContent?) =
        content?.html != null && Duration.between(content.cachedAt, Instant.now()) < CONTENT_LIFETIME

    fun close() {
        flushProgress()
        highlights.openArticle(null)
        pendingHighlight = null
        reset()
        article = null
        document = null
    }

    /** Fetch the body ahead of time so that moving on to it is instant. */
    fun prefetch(next: Article) {
        if (!prefetching.add(next.id)) return
        scope.launch {
            try {
                if (!isFresh(syncEngine.read { content(next.id) })) {
                    val detail = api.article(next.id)
                    if (article?.id != next.id) syncEngine.storeDetail(detail)
                }
            } catch (_: ApiException) {
                // Opening the article fetches it again and reports any error then.
            } finally {
                prefetching -= next.id
            }
        }
    }

    private fun reset() {
        loading?.cancel()
        saving?.cancel()
        clearing?.cancel()
        content = null
        showsFullText = false
        isLoading = false
        isLoadingFullText = false
        isSummarizing = false
        progress = 0.0
        resumedPercent = null
        errorMessage = null
        notice = null
        progressChanged = false
    }

    fun articleDidChange(changed: Article) {
        if (changed.id == article?.id) article = changed
    }

    private fun render() {
        val article = article ?: return
        val body = content?.fullHtml?.takeIf { showsFullText }
            ?: content?.html?.ifEmpty { null }
            ?: article.summary?.let { "<p>${ReaderHtml.escape(it)}</p>" }
            ?: if (isLoading) "" else "<p>暂无正文内容</p>"
        document = ReaderDocument(
            articleId = article.id,
            title = article.title,
            meta = listOfNotNull(article.feedTitle, article.author, article.sortDate.atZone(ZoneId.systemDefault()).format(dateFormat))
                .filter { it.isNotBlank() }
                .joinToString(" · "),
            summary = article.aiSummary,
            body = body,
            baseUrl = article.url,
        )
    }

    // Actions

    fun saveHighlight(request: HighlightRequest) {
        if (request.articleId != article?.id) return
        scope.launch {
            try {
                highlights.save(request)
                if (article?.id == request.articleId) announce("已收藏片段")
            } catch (e: ApiException) {
                if (article?.id == request.articleId) errorMessage = "收藏失败：${e.message}"
            }
        }
    }

    fun locate(item: Highlight) {
        triedOtherBody = false
        pendingHighlight = item
        resumedPercent = null
    }

    fun didLocate(item: Highlight, found: Boolean) {
        if (pendingHighlight != item) return
        if (!found && !triedOtherBody && content?.fullHtml != null && content?.html != null) {
            triedOtherBody = true
            showsFullText = !showsFullText
            render()
            return
        }
        pendingHighlight = null
        if (!found) announce("当前正文中未找到片段，收藏的文字仍保留")
    }

    suspend fun toggleFullText() {
        val id = article?.id ?: return
        if (isLoadingFullText) return
        if (!showsFullText && content?.fullHtml == null) {
            isLoadingFullText = true
            errorMessage = null
            try {
                val result = api.fullText(id)
                val html = result.resolvedHtml
                if (html != null) syncEngine.storeFullText(id, html)
                if (article?.id != id) return
                if (html == null) {
                    errorMessage = result.error ?: "没有提取到全文"
                    return
                }
                content = syncEngine.read { content(id) }
            } catch (e: ApiException) {
                if (article?.id == id) errorMessage = "全文提取失败：${e.message}"
                return
            } finally {
                if (article?.id == id) isLoadingFullText = false
            }
        }
        if (article?.id != id) return
        showsFullText = !showsFullText
        progress = 0.0
        render()
    }

    suspend fun summarize() {
        val target = article ?: return
        if (target.aiSummary != null || isSummarizing) return
        isSummarizing = true
        errorMessage = null
        try {
            val result = api.summarize(target.id)
            if (result.summary == null) {
                if (article?.id == target.id) {
                    errorMessage = if (result.skipped == "too-short") "文章太短，不需要摘要" else "没有生成摘要"
                }
                return
            }
            // The reader may have moved on while this was generated; the summary is kept regardless.
            syncEngine.storeSummary(target.id, result.summary, result.importance)
            // The summary sits above the text, so show it from the top.
            if (article?.id == target.id) {
                progress = 0.0
                render()
            }
        } catch (e: ApiException) {
            if (article?.id == target.id) errorMessage = "摘要生成失败：${e.message}"
        } finally {
            if (article?.id == target.id) isSummarizing = false
        }
    }

    /** The text to read aloud. */
    val speechText: String
        get() = content?.fullHtml?.takeIf { showsFullText } ?: content?.html ?: article?.summary.orEmpty()

    fun dismissError() {
        errorMessage = null
    }

    fun announce(text: String) {
        notice = text
        clearBannersLater()
    }

    // Scrolling

    fun didScroll(value: Double) {
        progressChanged = true
        progress = ReadProgress.normalize(value)
        if (ReadProgress.normalize(article?.readProgress) >= ReadProgress.COMPLETE) return
        saving?.cancel()
        if (progress >= ReadProgress.COMPLETE) {
            resumedPercent = null
            unsavedProgress = 1.0
            flushProgress()
            return
        }
        unsavedProgress = progress
        saving = scope.launch {
            delay(900)
            flushProgress()
        }
    }

    fun flushProgress() {
        val value = unsavedProgress ?: return
        val article = article ?: return
        unsavedProgress = null
        val saved = ReadProgress.normalize(article.readProgress)
        if (saved >= ReadProgress.COMPLETE || abs(value - saved) < 0.005) return
        syncEngine.updateArticleState(article, readProgress = value)
    }

    fun setFinished(target: Article, finished: Boolean) {
        val current = article?.takeIf { it.id == target.id }
        val saved = (current ?: target).readProgress
        val value = when {
            finished -> 1.0
            ReadProgress.isFinished(saved) -> 0.0
            current != null -> unsavedProgress ?: saved
            else -> saved
        }
        if (current != null) replaceProgress(value)
        syncEngine.updateArticleState(current ?: target, isRead = finished, readProgress = value)
    }

    private fun replaceProgress(value: Double) {
        progressChanged = true
        resumedPercent = null
        saving?.cancel()
        unsavedProgress = null
        progress = value
    }

    fun restartFromTop() {
        val article = article ?: return
        replaceProgress(0.0)
        topRequests++
        syncEngine.updateArticleState(article, readProgress = 0.0)
    }

    private fun announceResume() {
        if (pendingHighlight != null || progressChanged) return
        resumedPercent = ReadProgress.percent(progress)
        if (resumedPercent != null) clearBannersLater()
    }

    private fun clearBannersLater() {
        clearing?.cancel()
        clearing = scope.launch {
            delay(4000)
            resumedPercent = null
            notice = null
        }
    }

    private companion object {
        /** Signed image links in cached content stay valid for a week. */
        val CONTENT_LIFETIME: Duration = Duration.ofHours(24)
        val dateFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy年M月d日 HH:mm")
    }
}
