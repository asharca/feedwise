package top.ashark.feedwise.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.room.withTransaction
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import top.ashark.feedwise.reading.FeedDestination

sealed interface CacheEvent {
    /** Anything may have changed. */
    data object Updated : CacheEvent

    /** One article changed. Sent once for the edit itself and again when it is stored. */
    data class ArticleChanged(val article: Article) : CacheEvent

    data object Cleared : CacheEvent
}

/**
 * Keeps the cache in step with the server. Call it from the main thread: [cacheLock] puts reads and
 * edits in the order they were asked for, so a list never shows a state older than the user's last tap.
 */
class SyncEngine(
    private val api: ApiClient,
    private val database: CacheDatabase,
    private val preferences: Preferences,
    private val scope: CoroutineScope,
) {
    private val dao = database.dao()
    private val cacheLock = Mutex()
    private val pushLock = Mutex()

    /** The server drops mutations older than its own row, so they must be stamped in server time. */
    private var serverClockOffset = Duration.ZERO

    var isSyncing by mutableStateOf(false)
        private set
    var lastSyncedAt by mutableStateOf<Instant?>(null)
        private set
    var lastError by mutableStateOf<String?>(null)
        private set

    val folders: Flow<List<Folder>> = dao.observeFolders()
    val feeds: Flow<List<Feed>> = dao.observeFeeds()
    val pendingCount: Flow<Int> = dao.observePendingCount()

    var onCacheEvent: ((CacheEvent) -> Unit)? = null

    suspend fun <T> read(block: suspend CacheDao.() -> T): T = cacheLock.withLock { dao.block() }

    private suspend fun <T> edit(block: suspend CacheDao.() -> T): T =
        cacheLock.withLock { database.withTransaction { dao.block() } }

    // Pull

    suspend fun sync(fullReset: Boolean = false) {
        if (isSyncing) return
        isSyncing = true
        lastError = null
        try {
            if (fullReset) preferences.resetSyncState()
            // Queued offline edits go first, or the pull would bring back the state they replace.
            flushMutations()
            if (preferences.lastArticleSeq == null || preferences.articleHorizon == null) pullLatest() else pullNew()
        } catch (e: ApiException) {
            lastError = e.message
        } finally {
            isSyncing = false
        }
        onCacheEvent?.invoke(CacheEvent.Updated)
    }

    /** Cache the newest articles and remember how far back that reaches. */
    private suspend fun pullLatest() {
        val response = pull(afterSeq = null, limit = LATEST_PAGE_SIZE)
        val oldest = response.articles.lastOrNull()?.sortDate
        preferences.articleHorizon = if (response.hasMore && oldest != null) oldest else Instant.EPOCH
    }

    private suspend fun pullNew() {
        val known = read { feeds() }.mapTo(HashSet()) { it.feedId }
        val added = LinkedHashSet<String>()
        for (page in 1..MAX_PAGES) {
            val response = pull(preferences.lastArticleSeq, PAGE_SIZE)
            response.feeds.mapTo(added) { it.feedId }
            if (!response.hasMore) break
            // Away for too long to replay everything: start over from today.
            if (page == MAX_PAGES) pullLatest()
        }
        added -= known
        for (feedId in added) backfill(feedId)
    }

    private suspend fun pull(afterSeq: Long?, limit: Int): SyncResponse {
        val requestedAt = Instant.now()
        val response = api.sync(preferences.lastSyncCursor, afterSeq, limit)
        serverClockOffset = Duration.between(requestedAt, response.serverTime)
        store(response)
        preferences.lastSyncCursor = response.serverTime.toString()
        if (response.nextSeq > (preferences.lastArticleSeq ?: 0)) preferences.lastArticleSeq = response.nextSeq
        lastSyncedAt = Instant.now()
        return response
    }

    /** A feed the server already knew has articles from before our sequence cursor, which sync never sends. */
    private suspend fun backfill(feedId: String) {
        val horizon = preferences.articleHorizon ?: Instant.EPOCH
        var cursor: String? = null
        var reached = Instant.MAX
        repeat(MAX_PAGES) {
            val page = api.articles(FeedDestination.Feed(feedId, ""), cursor = cursor, limit = 100)
            cacheListItems(page.items)
            val oldest = page.items.lastOrNull()?.sortDate
            if (page.nextCursor == null || oldest == null || oldest < horizon) return
            cursor = page.nextCursor
            reached = oldest
        }
        // Gave up early, so nothing older than this is complete any more.
        preferences.articleHorizon = reached
    }

    private suspend fun store(response: SyncResponse) = edit {
        upsertFolders(response.folders.map { Folder(it.id, it.name, it.position ?: 0) })
        deleteFoldersExcept(response.folders.map { it.id })

        val current = response.feeds.mapTo(HashSet()) { it.feedId }
        val removed = feeds().map { it.feedId }.filter { it !in current }
        for (feedIds in removed.chunked(MAX_VARIABLES)) {
            hideArticles(feedIds)
            deleteFeeds(feedIds)
        }
        upsertFeeds(response.feeds.map(::Feed))

        // Edits the server has not received yet must survive.
        val pending = pendingIds().toSet()
        val cached = articlesById(response.articles.map { it.id } + response.stateChanges.map { it.articleId })
        val changed = LinkedHashMap<String, Article>()
        for (dto in response.articles) {
            changed[dto.id] = cached[dto.id]?.updated(dto, dto.id in pending) ?: Article(dto)
        }
        for (change in response.stateChanges) {
            if (change.articleId in pending) continue
            val article = changed[change.articleId] ?: cached[change.articleId] ?: continue
            changed[change.articleId] = article.copy(
                isRead = change.isRead,
                isStarred = change.isStarred,
                readProgress = change.readProgress,
                isHidden = change.isHidden,
            )
        }
        upsertArticles(changed.values.toList())
    }

    private suspend fun CacheDao.articlesById(ids: List<String>): Map<String, Article> =
        ids.chunked(MAX_VARIABLES).flatMap { articles(it) }.associateBy { it.id }

    /** Upsert a server list page, returning the cached articles in page order. */
    suspend fun cacheListItems(items: List<ArticleDto>): List<Article> = edit {
        val cached = articlesById(items.map { it.id })
        val pending = pendingIds().toSet()
        items.map { cached[it.id]?.withState(it, it.id in pending) ?: Article(it) }.also { upsertArticles(it) }
    }

    /** The cached article, fetched from the server first when it is not cached yet. */
    suspend fun article(id: String): Article = read { article(id) } ?: storeDetail(api.article(id))

    /** Store a freshly fetched body along with what else the detail endpoint knows. */
    suspend fun storeDetail(detail: ArticleDto): Article {
        val stored = edit {
            val isPending = pending(detail.id) != null
            val article = article(detail.id)?.let {
                it.copy(
                    aiSummary = detail.aiSummary ?: it.aiSummary,
                    importance = detail.importance ?: it.importance,
                    readProgress = if (isPending) it.readProgress else detail.readProgress ?: it.readProgress,
                )
            } ?: Article(detail)
            upsertArticles(listOf(article))
            val full = detail.fullContentHtml ?: content(detail.id)?.fullHtml
            upsertContent(ArticleContent(detail.id, detail.contentHtml.orEmpty(), full, Instant.now()))
            article
        }
        onCacheEvent?.invoke(CacheEvent.ArticleChanged(stored))
        return stored
    }

    suspend fun storeFullText(id: String, html: String) = edit {
        upsertContent(
            content(id)?.copy(fullHtml = html) ?: ArticleContent(id, html = null, fullHtml = html, Instant.EPOCH),
        )
    }

    suspend fun storeSummary(id: String, summary: String, importance: String?): Article? {
        val stored = edit {
            article(id)?.let { it.copy(aiSummary = summary, importance = importance ?: it.importance) }
                ?.also { upsertArticles(listOf(it)) }
        }
        stored?.let { onCacheEvent?.invoke(CacheEvent.ArticleChanged(it)) }
        return stored
    }

    // Edit

    fun updateArticleState(
        article: Article,
        isRead: Boolean? = null,
        isStarred: Boolean? = null,
        readProgress: Double? = null,
    ) {
        fun Article.edited() = copy(
            isRead = isRead ?: this.isRead,
            isStarred = isStarred ?: this.isStarred,
            readProgress = readProgress ?: this.readProgress,
        )
        onCacheEvent?.invoke(CacheEvent.ArticleChanged(article.edited()))

        // Started right here, so that the edit takes the lock ahead of any read that follows.
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val stored = edit {
                val pending = pending(article.id)
                // Reopening offline must not erase a queued explicit progress reset.
                val reopening = isRead == true && readProgress == null &&
                    pending?.isRead == false && pending.readProgress != null
                upsertPending(
                    PendingMutation(
                        articleId = article.id,
                        isRead = if (reopening) false else isRead ?: pending?.isRead,
                        isStarred = isStarred ?: pending?.isStarred,
                        readProgress = readProgress ?: pending?.readProgress,
                        updatedAt = Instant.now(),
                    ),
                )
                val before = article(article.id) ?: return@edit null
                if (isRead != null && isRead != before.isRead) adjustUnread(before.feedId, if (isRead) -1 else 1)
                before.edited().also { upsertArticles(listOf(it)) }
            }
            stored?.let { onCacheEvent?.invoke(CacheEvent.ArticleChanged(it)) }
            flushMutations()
        }
    }

    /** Mark a whole scope read on the server, then mirror it locally. */
    suspend fun markAllRead(scope: FeedDestination) {
        flushMutations()
        val feeds = read { feeds() }
        val affected = when (scope) {
            FeedDestination.Starred -> return
            FeedDestination.All, FeedDestination.Unread -> feeds.also { api.markAllRead() }
            is FeedDestination.Folder ->
                feeds.filter { it.folderId == scope.id }.also { api.markAllRead(folderId = scope.id) }
            is FeedDestination.Feed ->
                feeds.filter { it.feedId == scope.id }.also { api.markAllRead(feedId = scope.id) }
            // The endpoint cannot filter by view, and without a filter it sweeps the whole account.
            is FeedDestination.View ->
                feeds.filter { it.view == scope.view && it.unreadCount > 0 }
                    .onEach { api.markAllRead(feedId = it.feedId) }
        }
        edit {
            for (feedIds in affected.map { it.feedId }.chunked(MAX_VARIABLES)) {
                markRead(feedIds)
                clearUnread(feedIds)
            }
        }
        onCacheEvent?.invoke(CacheEvent.Updated)
    }

    // Push

    /** Send every queued edit. They stay queued, for the next sync to retry, when the server is out of reach. */
    suspend fun flushMutations() = pushLock.withLock {
        while (true) {
            val batch = read { pendingBatch(MAX_MUTATIONS) }
            if (batch.isEmpty()) break
            try {
                api.pushMutations(
                    batch.map {
                        MutationInput(
                            it.articleId, it.isRead, it.isStarred, it.readProgress,
                            it.updatedAt.plus(serverClockOffset),
                        )
                    },
                )
            } catch (_: ApiException) {
                break
            }
            edit {
                for (sent in batch) {
                    val now = pending(sent.articleId) ?: continue
                    if (now == sent) {
                        if (sent.isRead == false && sent.readProgress != null && article(sent.articleId)?.isRead == true) {
                            // The server has applied the reset. Now sync the subsequent open.
                            upsertPending(sent.copy(isRead = true, readProgress = null, isStarred = null, updatedAt = Instant.now()))
                        } else {
                            deletePending(sent.articleId)
                        }
                    } else {
                        // Edited meanwhile. Restamp it, or the server sees it as older than what it just stored.
                        upsertPending(now.copy(updatedAt = Instant.now()))
                    }
                }
            }
        }
    }

    suspend fun clearCache() {
        onCacheEvent?.invoke(CacheEvent.Cleared)
        cacheLock.withLock {
            withContext(Dispatchers.IO) { database.clearAllTables() }
            preferences.resetSyncState()
        }
        lastSyncedAt = null
        onCacheEvent?.invoke(CacheEvent.Updated)
    }

    private companion object {
        const val LATEST_PAGE_SIZE = 150
        const val PAGE_SIZE = 200
        const val MAX_PAGES = 5
        const val MAX_MUTATIONS = 200

        /** SQLite before Android 11 takes at most 999 variables in one statement. */
        const val MAX_VARIABLES = 900
    }
}
