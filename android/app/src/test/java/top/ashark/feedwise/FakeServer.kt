package top.ashark.feedwise

import android.app.Application
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.CacheDatabase
import top.ashark.feedwise.data.FeedwiseJson
import top.ashark.feedwise.data.Highlight
import top.ashark.feedwise.data.HighlightPage
import top.ashark.feedwise.data.HighlightRequest
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.data.SyncEngine
import top.ashark.feedwise.reading.ReadingWorkspace

/** A tiny in-memory Feedwise server, faithful in paging and ordering. */
class FakeServer(vararg subscribed: Pair<String, String>) : Interceptor {
    data class Entry(val seq: Int, val feed: String, val date: Instant, val isRead: Boolean = false) {
        val id get() = "a$seq"
    }

    /** Subscribed feed ids and their content view. */
    @Volatile var feeds = mapOf(*subscribed)
    @Volatile private var articles = emptyList<Entry>()
    val markAllReadQueries = mutableListOf<String?>()
    val mutations = mutableListOf<JsonObject>()
    private val highlights = mutableListOf<Highlight>()
    var firstMutationStoredAt: Instant? = null
    @Volatile var mutationDelay = 0L
    @Volatile var isOffline = false

    /** Later articles are newer, one minute apart. */
    fun addArticles(count: Int, feed: String) {
        repeat(count) {
            val seq = articles.size + 1
            articles = articles + Entry(seq, feed, START.plusSeconds(seq * 60L))
        }
    }

    private val visible get() = articles.filter { it.feed in feeds }

    private fun json(entry: Entry) = buildJsonObject {
        put("seq", entry.seq)
        put("id", entry.id)
        put("feedId", entry.feed)
        put("feedTitle", entry.feed)
        put("title", "Article ${entry.seq}")
        put("view", feeds[entry.feed] ?: "article")
        put("publishedAt", entry.date.toString())
        put("createdAt", entry.date.toString())
        put("isRead", entry.isRead)
        put("isStarred", false)
        put("readProgress", 0)
        put("contentHtml", "<p>Body</p>")
    }

    override fun intercept(chain: Interceptor.Chain): Response {
        if (isOffline) throw java.io.IOException("offline")
        val request = chain.request()
        val body = Buffer().also { request.body?.writeTo(it) }.readUtf8()
        val data = when {
            request.url.encodedPath == "/api/highlights" && request.method == "POST" -> {
                val input = FeedwiseJson.decodeFromString<HighlightRequest>(body)
                val saved = highlights.find { it.articleId == input.articleId && it.start == input.start && it.text == input.text }
                    ?: Highlight(
                        "${input.articleId}-${input.start}", input.articleId, "Article", input.text,
                        input.start, input.prefix, input.suffix, START,
                    ).also { highlights.add(0, it) }
                FeedwiseJson.encodeToJsonElement(Highlight.serializer(), saved)
            }
            request.url.encodedPath == "/api/highlights" -> {
                val articleId = request.url.queryParameter("articleId")
                val cursor = request.url.queryParameter("cursor")
                val page = if (articleId != null) HighlightPage(highlights.filter { it.articleId == articleId })
                else {
                    val start = cursor?.removePrefix("after+")?.toInt() ?: 0
                    HighlightPage(highlights.drop(start).take(2), "after+${start + 2}".takeIf { start + 2 < highlights.size })
                }
                FeedwiseJson.encodeToJsonElement(HighlightPage.serializer(), page)
            }
            request.url.encodedPath.startsWith("/api/highlights/") && request.method == "DELETE" ->
                JsonPrimitive(highlights.removeAll { it.id == request.url.pathSegments.last() })
            else -> respond(request.url.encodedPath, request.url::queryParameter, request.url.query, body)
        }
        return Response.Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(if (data == null) 404 else 200)
            .message("")
            .body(
                buildJsonObject {
                    put("success", data != null)
                    if (data != null) put("data", data)
                }.toString().toResponseBody("application/json".toMediaType()),
            )
            .build()
    }

    private fun respond(path: String, query: (String) -> String?, rawQuery: String?, body: String): JsonElement? {
        val limit = query("limit")?.toInt() ?: 50
        return when (path) {
            "/api/mobile/sync" -> {
                val afterSeq = query("afterSeq")?.toInt()
                val rows = if (afterSeq != null) visible.filter { it.seq > afterSeq } else visible.reversed()
                val page = rows.take(limit)
                buildJsonObject {
                    put("serverTime", Instant.now().toString())
                    put("hasMore", rows.size > limit)
                    put("nextSeq", page.maxOfOrNull { it.seq } ?: afterSeq ?: 0)
                    put("folders", buildJsonArray { })
                    put("stateChanges", buildJsonArray { })
                    put(
                        "feeds",
                        buildJsonArray {
                            for ((id, view) in feeds) add(
                                buildJsonObject {
                                    put("id", "sub-$id")
                                    put("feedId", id)
                                    put("url", "https://example.com/$id")
                                    put("title", id)
                                    put("view", view)
                                    put("unreadCount", articles.count { it.feed == id && !it.isRead })
                                    put("consecutiveFailures", 0)
                                },
                            )
                        },
                    )
                    put("articles", buildJsonArray { page.forEach { add(json(it)) } })
                }
            }
            "/api/articles" -> {
                val rows = visible.reversed()
                    .filter { query("feedId") == null || it.feed == query("feedId") }
                    .filter { query("unread") != "true" || !it.isRead }
                    .filter { query("search") == null || query("search")!! in "Article ${it.seq}" }
                    .filter { query("cursor") == null || it.seq < query("cursor")!!.toInt() }
                val page = rows.take(limit)
                buildJsonObject {
                    put("items", buildJsonArray { page.forEach { add(json(it)) } })
                    put("nextCursor", if (rows.size > limit) page.last().seq.toString() else null)
                }
            }
            "/api/articles/mark-all-read" -> {
                markAllReadQueries += rawQuery
                articles = articles.map {
                    if (query("feedId") == null || it.feed == query("feedId")) it.copy(isRead = true) else it
                }
                buildJsonObject { }
            }
            "/api/mobile/mutations" -> {
                Thread.sleep(mutationDelay)
                val batch = FeedwiseJson.parseToJsonElement(body).jsonObject["mutations"]!!.jsonArray.map { it.jsonObject }
                synchronized(mutations) { mutations += batch }
                val read = batch.mapNotNull { m ->
                    m["isRead"]?.jsonPrimitive?.boolean?.let { m["articleId"]!!.jsonPrimitive.content to it }
                }.toMap()
                articles = articles.map { it.copy(isRead = read[it.id] ?: it.isRead) }
                if (firstMutationStoredAt == null) firstMutationStoredAt = Instant.now()
                JsonPrimitive(batch.size)
            }
            else -> articles.firstOrNull { it.id == path.substringAfterLast('/') }?.let(::json)
        }
    }

    private companion object {
        val START: Instant = Instant.ofEpochSecond(1_790_000_000)
    }
}

/** The app without its screens, driven from the test's own thread. */
class TestApp(val server: FakeServer, scope: CoroutineScope) {
    private val context: Context = ApplicationProvider.getApplicationContext<Application>()
    val preferences = Preferences(context)
    val database = Room.inMemoryDatabaseBuilder(context, CacheDatabase::class.java).build()
    val dao = database.dao()
    val api = ApiClient(
        OkHttpClient.Builder().addInterceptor(server).build(),
        serverUrl = { "https://feedwise.test" },
        token = { "test-token" },
    )
    val syncEngine = SyncEngine(api, database, preferences, scope)
    val workspace by lazy { ReadingWorkspace(api, syncEngine, preferences, scope) }

    val listed get() = workspace.timeline.articles.map { it.id.drop(1).toInt() }

    suspend fun waitFor(what: String, condition: suspend () -> Boolean) = try {
        withTimeout(5000) { while (!condition()) delay(5) }
    } catch (e: kotlinx.coroutines.TimeoutCancellationException) {
        throw AssertionError("Timed out waiting for $what; listed $listed", e)
    }

    suspend fun waitForList(vararg expected: Int) = waitForList(expected.toList())

    suspend fun waitForList(expected: List<Int>) = waitFor("list $expected") { listed == expected }
}

fun runApp(vararg feeds: Pair<String, String>, test: suspend TestApp.() -> Unit) = runBlocking(Dispatchers.Default.limitedParallelism(1)) {
    val job = Job()
    val app = TestApp(FakeServer(*feeds), CoroutineScope(coroutineContext + job))
    app.preferences.resetSyncState()
    app.preferences.unreadOnly = false
    try {
        app.test()
        app.syncEngine.flushMutations()
    } finally {
        job.cancelAndJoin()
        app.database.close()
    }
}
