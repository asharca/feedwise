package top.ashark.feedwise.reading

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.Highlight
import top.ashark.feedwise.data.HighlightRequest

/** The paged collection and the open article can be visible side by side on tablets. */
class Highlights(private val api: ApiClient, private val scope: CoroutineScope) {
    val items = mutableStateListOf<Highlight>()
    var nextCursor by mutableStateOf<String?>(null)
        private set
    var loading by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    private var requestedCursor: String? = null
    val refreshing get() = loading && requestedCursor == null && items.isNotEmpty()

    var inArticle by mutableStateOf<List<Highlight>>(emptyList())
        private set
    var articleError by mutableStateOf<String?>(null)
        private set
    var loadingArticle by mutableStateOf(false)
        private set

    // Serialize loads with edits so that an earlier GET cannot undo a save or deletion.
    private val requests = Mutex()
    private var articleId: String? = null
    private var articleJob: Job? = null
    private var listJob: Job? = null

    fun openArticle(id: String?) {
        articleJob?.cancel()
        if (id != articleId) inArticle = emptyList()
        articleId = id
        articleError = null
        loadingArticle = id != null
        if (id == null) return
        articleJob = scope.launch {
            try {
                requests.withLock { inArticle = api.highlights(articleId = id).items }
            } catch (e: ApiException) {
                articleError = e.message
            }
            loadingArticle = false
        }
    }

    fun closeList() {
        listJob?.cancel()
        listJob = null
        items.clear()
        nextCursor = null
        loading = false
        error = null
    }

    fun retry() = load(requestedCursor)

    fun load(cursor: String? = null) {
        if (loading) return
        requestedCursor = cursor
        loading = true
        error = null
        listJob = scope.launch {
            try {
                requests.withLock {
                    val page = api.highlights(cursor = cursor)
                    if (cursor == null) items.clear()
                    items.addAll(page.items)
                    nextCursor = page.nextCursor
                }
            } catch (e: ApiException) {
                error = e.message
            }
            loading = false
        }
    }

    suspend fun save(request: HighlightRequest) = requests.withLock {
        val saved = api.saveHighlight(request)
        if (saved.articleId == articleId && inArticle.none { it.id == saved.id }) inArticle = inArticle + saved
        // An idempotent save can return an older item beyond the current page.
        if (listJob == null || items.any { it.id == saved.id }) return@withLock
        val before = items.indexOfFirst { it.createdAt < saved.createdAt }
        if (before >= 0) items.add(before, saved) else if (nextCursor == null) items.add(saved)
    }

    suspend fun delete(item: Highlight) = requests.withLock {
        api.deleteHighlight(item.id)
        items.removeAll { it.id == item.id }
        if (articleId == item.articleId) inArticle = inArticle.filterNot { it.id == item.id }
    }
}
