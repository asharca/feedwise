package top.ashark.feedwise.reading

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.Article
import top.ashark.feedwise.data.CacheEvent
import top.ashark.feedwise.data.Feed
import top.ashark.feedwise.data.Highlight
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.data.SyncEngine

sealed interface Page {
    data class Reader(val destination: FeedDestination) : Page
    data object Picks : Page
    data object Highlights : Page
    data object Hot : Page
    data object Ai : Page
    data object Market : Page

    /** Whether the page is an article list. */
    val isReading: Boolean get() = this is Reader || this == Picks || this == Highlights

    val title: String
        get() = when (this) {
            is Reader -> destination.title
            Picks -> "每日精选"
            Highlights -> "片段收藏"
            Hot -> "热榜"
            Ai -> "AI 助手"
            Market -> "行情"
        }
}

/** A full screen on top of whatever page is showing. */
sealed interface Overlay {
    class Radar(val batch: String? = null) : Overlay
    data object Settings : Overlay
    data object Channels : Overlay
    data object AddChannel : Overlay
}

/**
 * Navigation and commands of the app, whatever screens are drawn around them. It lives as long as
 * the process, so rotating or folding the device changes the layout but not where the user is.
 */
class ReadingWorkspace(
    val api: ApiClient,
    val syncEngine: SyncEngine,
    val preferences: Preferences,
    private val scope: CoroutineScope,
) {
    val timeline = ArticleTimeline(api, syncEngine, preferences, scope)
    val reader = ArticleReader(api, syncEngine, preferences, scope)

    var selection by mutableStateOf<Page>(Page.Reader(FeedDestination.Unread))
        private set

    /** The latest page with an article list. It stays as it was while another page is showing. */
    var readingPage by mutableStateOf<Page>(Page.Reader(FeedDestination.Unread))
        private set

    /** On a phone the list covers the overview of feeds; a tablet shows both. */
    var isListOpen by mutableStateOf(false)
        private set
    var selectedArticleId by mutableStateOf<String?>(null)
        private set
    var unreadOnly by mutableStateOf(preferences.unreadOnly)
        private set
    var searchText by mutableStateOf("")
        private set
    var isSearching by mutableStateOf(false)
        private set
    val overlays = mutableStateListOf<Overlay>()

    /** The address to start from while the subscribe dialog is open. */
    var subscribeDraft by mutableStateOf<String?>(null)
    var errorMessage by mutableStateOf<String?>(null)

    /** A board or topic a link asked for, taken by the hot page once it shows. */
    var pendingHot by mutableStateOf<DeepLink.Hot?>(null)
    var pendingMarket by mutableStateOf<DeepLink.Market?>(null)

    /** Where the open article was linked from, to go back there when it closes. */
    private var articleOrigin: Page? = null
    private var openingHighlight: Job? = null
    private var searching: Job? = null
    private var syncing: Job? = null

    init {
        timeline.restart()
        syncEngine.onCacheEvent = { event ->
            when (event) {
                CacheEvent.Updated -> timeline.cacheDidUpdate()
                is CacheEvent.ArticleChanged -> {
                    timeline.articleDidChange(event.article)
                    reader.articleDidChange(event.article)
                }
                CacheEvent.Cleared -> {
                    timeline.clear()
                    reader.highlights.closeList()
                    reader.close()
                    selectedArticleId = null
                }
            }
        }
    }

    // Lifecycle

    /** Sync now unless that just happened, then every few minutes for as long as the app is in front. */
    fun didEnterForeground() {
        if (syncing?.isActive == true) return
        syncing = scope.launch {
            val last = syncEngine.lastSyncedAt
            if (last == null || Duration.between(last, Instant.now()).seconds >= 30) syncEngine.sync()
            while (true) {
                delay(SYNC_INTERVAL)
                syncEngine.sync()
            }
        }
    }

    fun didEnterBackground() {
        syncing?.cancel()
        reader.flushProgress()
    }

    suspend fun prepareSignOut() {
        syncing?.cancel()
        reader.flushProgress()
        syncEngine.flushMutations()
    }

    suspend fun reset() {
        syncEngine.clearCache()
        overlays.clear()
        subscribeDraft = null
        pendingHot = null
        select(Page.Reader(FeedDestination.Unread))
        showReadingPage(Page.Reader(FeedDestination.Unread))
        isListOpen = false
    }

    // Navigation

    fun select(page: Page) {
        overlays.clear()
        if (page != Page.Market) pendingMarket = null
        if (page == selection) return
        selection = page
        if (page.isReading && page != readingPage) showReadingPage(page)
    }

    /** Open a list from the overview, clearing out what has been read if it is the one already there. */
    fun enter(page: Page) {
        val isSame = page == readingPage
        select(page)
        isListOpen = true
        if (isSame) {
            endSearch()
            if (page == Page.Highlights) reader.highlights.load() else dropReadArticles()
        }
    }

    fun closeList() {
        openingHighlight?.cancel()
        endSearch()
        isListOpen = false
    }

    private fun showReadingPage(page: Page) {
        openingHighlight?.cancel()
        val leavingHighlights = readingPage == Page.Highlights
        if (leavingHighlights) reader.highlights.closeList()
        readingPage = page
        searching?.cancel()
        searchText = ""
        isSearching = false
        selectedArticleId = null
        articleOrigin = null
        reader.close()
        if (page == Page.Highlights) {
            reader.highlights.load()
        } else {
            val previous = timeline.query
            applyQuery()
            if (leavingHighlights && previous == timeline.query) timeline.restart()
        }
    }

    fun updateUnreadOnly(value: Boolean) {
        unreadOnly = value
        preferences.unreadOnly = value
        applyQuery()
    }

    private val isUnreadList get() = readingPage == Page.Reader(FeedDestination.Unread)
    val canToggleUnreadOnly: Boolean get() = !isUnreadList && readingPage is Page.Reader

    /** Whether read articles are left out of the list, by choice or because it is the unread list. */
    val hidesRead: Boolean get() = isUnreadList || (unreadOnly && canToggleUnreadOnly)

    fun beginSearch() {
        if (readingPage !is Page.Reader) select(Page.Reader(FeedDestination.All))
        isSearching = true
    }

    fun search(text: String) {
        searchText = text
        searching?.cancel()
        searching = scope.launch {
            delay(300)
            applyQuery()
        }
    }

    fun endSearch() {
        searching?.cancel()
        isSearching = false
        searchText = ""
        applyQuery()
    }

    private fun applyQuery() {
        val query = when (val page = readingPage) {
            is Page.Reader -> ArticleTimeline.Query(page.destination, unreadOnly, searchText.trim())
            Page.Highlights -> return
            else -> ArticleTimeline.Query(scope = null)
        }
        timeline.show(query)
    }

    fun open(link: DeepLink) {
        when (link) {
            is DeepLink.Article -> openArticle(link.id)
            is DeepLink.Radar -> {
                pendingHot = null
                select(Page.Hot)
                overlays += Overlay.Radar(link.batch)
            }
            is DeepLink.Hot -> {
                pendingHot = link
                select(Page.Hot)
            }
            is DeepLink.Market -> {
                pendingMarket = link
                select(Page.Market)
            }
            is DeepLink.Subscribe -> subscribeDraft = link.url
            DeepLink.Reader -> {
                closeArticle()
                enter(Page.Reader(FeedDestination.Unread))
            }
            DeepLink.Ai -> select(Page.Ai)
            DeepLink.HotPush -> {
                select(Page.Hot)
                overlays += Overlay.Settings
            }
        }
    }

    fun openArticle(id: String) {
        scope.launch { openArticle(id, null) }
    }

    fun openHighlight(item: Highlight) {
        openingHighlight?.cancel()
        openingHighlight = scope.launch { openArticle(item.articleId, item) }
    }

    private suspend fun openArticle(id: String, highlight: Highlight?) {
        try {
            val article = syncEngine.article(id)
            if (highlight != null && selection != Page.Highlights) return
            val origin = selection.takeUnless { it.isReading }
            select(readingPage)
            show(article)
            if (highlight != null) reader.locate(highlight)
            articleOrigin = origin
        } catch (e: ApiException) {
            errorMessage = "无法打开文章：${e.message}"
        }
    }

    // Articles

    fun selectArticle(id: String) {
        timeline.articles.firstOrNull { it.id == id }?.let(::show)
    }

    /**
     * Leave the article for the list, or for the page that linked to it. The reader keeps its
     * contents: it is still on screen while the page slides away, and reopening is instant.
     */
    fun closeArticle() {
        reader.flushProgress()
        selectedArticleId = null
        articleOrigin?.let(::select)
        articleOrigin = null
    }

    private fun show(article: Article) {
        articleOrigin = null
        selectedArticleId = article.id
        reader.open(article)
        if (readingPage != Page.Highlights) timeline.articles.getOrNull(currentIndex + 1)?.let(reader::prefetch)
    }

    /** -1 when nothing in the list is open. */
    private val currentIndex: Int get() = timeline.articles.indexOfFirst { it.id == selectedArticleId }

    /** The next unread article below the current one, paging in older ones, then wrapping to the top. */
    suspend fun selectNextUnread() {
        var start = currentIndex + 1
        while (true) {
            val articles = timeline.articles
            articles.drop(start).firstOrNull { !it.isRead }?.let { return show(it) }
            if (!timeline.canLoadMore || timeline.isLoading) break
            start = articles.size
            timeline.loadMore()
            if (timeline.articles.size <= start) break
        }
        val first = timeline.articles.firstOrNull { !it.isRead && it.id != selectedArticleId }
        if (first != null) show(first) else reader.announce("没有更多未读文章")
    }

    fun toggleFinished(article: Article) = reader.setFinished(article, !ReadProgress.isFinished(article.readProgress))

    fun toggleStar(article: Article) = syncEngine.updateArticleState(article, isStarred = !article.isStarred)

    fun deleteHighlight(item: Highlight) = perform("删除片段失败") { reader.highlights.delete(item) }

    suspend fun refresh() {
        syncEngine.sync()
        dropReadArticles()
    }

    private fun dropReadArticles() = timeline.restart(retained = selectedArticleId)

    // Feeds

    /** What a bulk "mark read" would sweep. Search results, picks and starred articles are left alone. */
    val markAllReadScope: FeedDestination?
        get() = (readingPage as? Page.Reader)?.destination
            ?.takeIf { selection.isReading && it != FeedDestination.Starred && searchText.isEmpty() }

    fun markAllRead(scope: FeedDestination) = perform("未能全部标为已读") {
        syncEngine.markAllRead(scope)
        dropReadArticles()
    }

    fun refreshFeed(feed: Feed) = perform("刷新失败") {
        api.refreshFeed(feed.subscriptionId)
        syncEngine.sync()
    }

    fun rename(feed: Feed, title: String) = perform("重命名失败") {
        api.renameFeed(feed.subscriptionId, title)
        syncEngine.sync()
        replaceReadingPage(feed, Page.Reader(FeedDestination.Feed(feed.feedId, title)))
    }

    fun move(feed: Feed, folderId: String?) = perform("移动失败") {
        api.moveFeed(feed.subscriptionId, folderId)
        syncEngine.sync()
    }

    fun unsubscribe(feed: Feed) = perform("取消订阅失败") {
        api.unsubscribe(feed.subscriptionId)
        replaceReadingPage(feed, Page.Reader(FeedDestination.Unread))
        syncEngine.sync()
    }

    private fun replaceReadingPage(feed: Feed, replacement: Page) {
        val shown = (readingPage as? Page.Reader)?.destination as? FeedDestination.Feed
        if (shown?.id != feed.feedId) return
        if (selection == readingPage) selection = replacement
        showReadingPage(replacement)
    }

    private fun perform(failure: String, action: suspend () -> Unit) {
        scope.launch {
            try {
                action()
            } catch (e: ApiException) {
                errorMessage = "$failure：${e.message}"
            }
        }
    }

    private companion object {
        const val SYNC_INTERVAL = 5 * 60 * 1000L
    }
}
