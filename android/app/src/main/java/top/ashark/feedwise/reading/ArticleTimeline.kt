package top.ashark.feedwise.reading

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.Article
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.data.SyncEngine

/**
 * The article list as a stable snapshot. Reading an article changes its row but never removes it,
 * so the reader keeps their place; rows only leave on a new query or an explicit refresh.
 */
class ArticleTimeline(
    private val api: ApiClient,
    private val syncEngine: SyncEngine,
    private val preferences: Preferences,
    private val scope: CoroutineScope,
) {
    /** A null [scope] stands for the daily picks. */
    data class Query(val scope: FeedDestination?, val unreadOnly: Boolean = false, val search: String = "") {
        /** Search results and picks are ordered by the server; everything else comes from the cache. */
        val isRemote get() = scope == null || search.isNotEmpty()
    }

    data class Group(val title: String, val articles: List<Article>)

    /**
     * How far a query has been paged past what sync keeps cached. [base] is the horizon in force when
     * paging began: once sync moves past it there may be a gap in between.
     */
    private data class Paging(val cursor: String?, val oldest: Instant, val base: Instant)

    var query by mutableStateOf(Query(FeedDestination.Unread))
        private set
    var articles by mutableStateOf<List<Article>>(emptyList())
        private set
    var groups by mutableStateOf<List<Group>>(emptyList())
        private set

    /** False from the moment a query is chosen until its first rows are known. */
    var isReady by mutableStateOf(false)
        private set
    var isLoading by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set

    private val pagings = HashMap<Query, Paging>()
    private var remoteCursor: String? = null
    private var remoteIsComplete by mutableStateOf(false)
    private var oldestShown by mutableStateOf(Instant.EPOCH)
    private var reloading: Job? = null

    /** Identifies the current query's requests, so late answers for another list are ignored. */
    private var generation = 0

    val canLoadMore: Boolean get() = if (query.isRemote) !remoteIsComplete else oldestShown > Instant.EPOCH

    fun show(newQuery: Query) {
        if (newQuery == query) return
        query = newQuery
        isReady = false
        replaceArticles(emptyList())
        restart()
    }

    /** Rebuild from scratch, dropping rows that no longer match. The [retained] article survives regardless. */
    fun restart(retained: String? = null) {
        generation++
        isLoading = false
        errorMessage = null
        if (query.isRemote) {
            remoteCursor = null
            remoteIsComplete = false
            replaceArticles(emptyList())
            scope.launch(start = CoroutineStart.UNDISPATCHED) { loadMore() }
        } else {
            reload { it.id == retained }
        }
    }

    /** Pick up synced changes without disturbing the rows already on screen. */
    fun cacheDidUpdate() {
        if (!query.isRemote) {
            reloadKeepingRows()
            return
        }
        val started = generation
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val shown = articles.map { it.id }
            val fresh = syncEngine.read { shown.chunked(900).flatMap { articles(it) } }.associateBy { it.id }
            if (started == generation) {
                replaceArticles(articles.mapNotNull { (fresh[it.id] ?: it).takeUnless(Article::isHidden) })
            }
        }
    }

    fun articleDidChange(article: Article) {
        if (articles.any { it.id == article.id }) {
            replaceArticles(articles.map { if (it.id == article.id) article else it })
        }
    }

    fun clear() {
        generation++
        isLoading = false
        pagings.clear()
        remoteCursor = null
        remoteIsComplete = true
        oldestShown = Instant.EPOCH
        replaceArticles(emptyList())
    }

    suspend fun loadMore() {
        reloading?.join()
        if (isLoading || !canLoadMore) return
        val started = generation
        isLoading = true
        errorMessage = null
        try {
            if (query.isRemote) loadRemotePage(started) else extendCache(started)
        } catch (e: ApiException) {
            if (started == generation) errorMessage = e.message
        } finally {
            if (started == generation) {
                isLoading = false
                isReady = true
            }
        }
    }

    private suspend fun loadRemotePage(started: Int) {
        val current = query
        val (items, next) = if (current.scope == null) {
            api.dailyPicks().items to null
        } else {
            val page = api.articles(current.scope, current.search, current.unreadOnly, remoteCursor)
            page.items to page.nextCursor
        }
        if (started != generation) return
        val cached = syncEngine.cacheListItems(items)
        if (started != generation) return
        remoteCursor = next
        remoteIsComplete = next == null
        val shown = articles.mapTo(HashSet()) { it.id }
        replaceArticles(articles + cached.filter { it.id !in shown })
    }

    /** Page the server past the range that sync keeps complete, then reveal it from the cache. */
    private suspend fun extendCache(started: Int) {
        val current = query
        val shown = oldestShown
        var paging = pagings[current] ?: Paging(cursor = null, oldest = shown, base = shown)
        do {
            val page = api.articles(current.scope!!, unreadOnly = current.unreadOnly, cursor = paging.cursor, limit = 100)
            if (started != generation) return
            syncEngine.cacheListItems(page.items)
            paging = paging.copy(
                cursor = page.nextCursor,
                oldest = if (page.nextCursor == null) Instant.EPOCH else page.items.lastOrNull()?.sortDate ?: Instant.EPOCH,
            )
        } while (paging.oldest >= shown && paging.oldest > Instant.EPOCH)
        if (started != generation) return
        pagings[current] = paging
        reloadKeepingRows()
        reloading?.join()
    }

    private fun reloadKeepingRows() {
        val shown = articles.mapTo(HashSet()) { it.id }
        reload { it.id in shown }
    }

    private fun reload(isRetained: (Article) -> Boolean) {
        val current = query
        val scope = current.scope ?: return
        val started = generation
        reloading = this.scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val horizon = preferences.articleHorizon ?: Instant.EPOCH
            pagings[current]?.let { if (horizon > it.base) pagings.remove(current) }
            val since = pagings[current]?.oldest ?: horizon
            val (cached, folderFeeds) = syncEngine.read {
                val members = if (scope is FeedDestination.Folder) {
                    feeds().filter { it.folderId == scope.id }.mapTo(HashSet()) { it.feedId }
                } else {
                    emptySet()
                }
                articlesSince(since) to members
            }
            if (started != generation) return@launch
            oldestShown = since
            replaceArticles(
                cached.filter {
                    val isInScope = when (scope) {
                        is FeedDestination.View -> it.view == scope.view
                        is FeedDestination.Feed -> it.feedId == scope.id
                        is FeedDestination.Folder -> it.feedId in folderFeeds
                        else -> true
                    }
                    val isWanted = !(it.isRead && (current.unreadOnly || scope == FeedDestination.Unread)) &&
                        (it.isStarred || scope != FeedDestination.Starred)
                    isInScope && (isWanted || isRetained(it))
                },
            )
            isReady = true
        }
    }

    private fun replaceArticles(newArticles: List<Article>) {
        articles = newArticles
        groups = when {
            newArticles.isEmpty() -> emptyList()
            query.scope == null -> listOf(Group("今日精选", newArticles))
            else -> groupByDay(newArticles, LocalDate.now(), ZoneId.systemDefault())
        }
    }

    companion object {
        private val thisYear = DateTimeFormatter.ofPattern("M月d日")
        private val otherYear = DateTimeFormatter.ofPattern("yyyy年M月d日")

        fun groupByDay(articles: List<Article>, today: LocalDate, zone: ZoneId): List<Group> =
            articles.groupBy { it.sortDate.atZone(zone).toLocalDate() }.map { (day, members) ->
                val title = when (ChronoUnit.DAYS.between(day, today)) {
                    0L -> "今天"
                    1L -> "昨天"
                    in 2L..6L -> day.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.SIMPLIFIED_CHINESE)
                    else -> day.format(if (day.year == today.year) thisYear else otherYear)
                }
                Group(title, members)
            }
    }
}
