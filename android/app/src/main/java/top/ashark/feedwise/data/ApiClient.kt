package top.ashark.feedwise.data

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import top.ashark.feedwise.reading.FeedDestination

/** Carries a message fit to show the user. */
open class ApiException(message: String, cause: Throwable? = null) : Exception(message, cause)

class UnauthorizedException : ApiException("登录已过期，请重新登录")

class ApiClient(
    private val http: OkHttpClient,
    private val serverUrl: () -> String,
    private val token: () -> String?,
) {
    // The model may work for minutes before it answers.
    private val chatHttp = http.newBuilder().readTimeout(15, TimeUnit.MINUTES).build()

    private fun url(path: String, query: List<Pair<String, String?>>, base: String = serverUrl()): HttpUrl {
        val builder = (Preferences.normalizeServerUrl(base) + path).toHttpUrlOrNull()?.newBuilder()
            ?: throw ApiException("服务器地址无效")
        for ((name, value) in query) if (value != null) builder.addQueryParameter(name, value)
        return builder.build()
    }

    private suspend fun execute(client: OkHttpClient, request: Request): Reply = try {
        runInterruptible(Dispatchers.IO) {
            client.newCall(request).execute().use { Reply(it.code, it.header("set-auth-token"), it.body.string()) }
        }
    } catch (e: IOException) {
        throw ApiException("无法连接服务器，请检查网络", e)
    }

    private class Reply(val status: Int, val authToken: String?, val body: String) {
        val json: JsonObject? = runCatching { FeedwiseJson.parseToJsonElement(body) as? JsonObject }.getOrNull()

        fun text(name: String) = (json?.get(name) as? JsonPrimitive)?.contentOrNull
    }

    private suspend fun call(
        method: String,
        path: String,
        vararg query: Pair<String, String?>,
        body: JsonElement? = null,
        client: OkHttpClient = http,
        base: String = serverUrl(),
        authenticated: Boolean = true,
    ): JsonElement {
        val payload = body?.toString()?.toRequestBody(JSON)
            ?: if (method == "GET" || method == "DELETE") null else ByteArray(0).toRequestBody()
        val request = Request.Builder()
            .url(url(path, query.toList(), base))
            .method(method, payload)
            .header("Accept", "application/json")
        if (authenticated) token()?.let { request.header("Authorization", "Bearer $it") }
        if (path == "/api/push/subscriptions") request.header("User-Agent", "Feedwise/Android")

        val reply = execute(client, request.build())
        if (reply.status == 401) throw UnauthorizedException()
        if (reply.status == 404 && path == "/api/radar" && query.any { it.first == "batch" && it.second != null }) {
            throw ApiException("这批热点已过期或不可用，请查看最新热点")
        }
        val succeeded = (reply.json?.get("success") as? JsonPrimitive)?.booleanOrNull
        if (reply.status >= 400 || succeeded == false) {
            throw ApiException(reply.text("error") ?: "请求失败（HTTP ${reply.status}）")
        }
        if (succeeded == null) throw ApiException("服务器返回了无法识别的内容，请检查服务器地址")
        return reply.json["data"] ?: JsonNull
    }

    private inline fun <reified T> JsonElement.decode(): T = try {
        FeedwiseJson.decodeFromJsonElement(this)
    } catch (e: SerializationException) {
        throw ApiException("数据解析失败，服务端版本可能与应用不匹配", e)
    }

    private inline fun <reified T> json(value: T) = FeedwiseJson.encodeToJsonElement(value)

    // Account

    suspend fun signIn(serverUrl: String, email: String, password: String): String {
        val base = Preferences.normalizeServerUrl(serverUrl)
        val request = Request.Builder()
            .url(url("/api/auth/sign-in/email", emptyList(), base))
            .post(FeedwiseJson.encodeToString(SignInRequest(email, password)).toRequestBody(JSON))
            .header("Accept", "application/json")
            .header("Origin", base)
            .build()
        val reply = execute(http, request)
        if (reply.status >= 400) {
            throw ApiException(
                if (reply.status == 401) "邮箱或密码不正确"
                else reply.text("message") ?: reply.text("error") ?: "登录失败（HTTP ${reply.status}）",
            )
        }
        return (reply.authToken ?: reply.text("token"))?.takeIf { it.isNotEmpty() }
            ?: throw ApiException("服务器未返回登录凭据，请检查服务器地址")
    }

    fun browserLoginUrl(serverUrl: String, codeChallenge: String): String = url(
        "/api/mobile/auth/handoff",
        listOf("callback" to LOGIN_CALLBACK, "code_challenge" to codeChallenge),
        serverUrl,
    ).toString()

    suspend fun exchangeLoginCode(serverUrl: String, code: String, verifier: String): String = call(
        "POST",
        "/api/mobile/auth/token",
        body = json(CodeExchangeRequest(code, verifier)),
        base = serverUrl,
        authenticated = false,
    ).decode<TokenResponse>().token

    suspend fun me(): MeResponse = call("GET", "/api/mobile/auth/me").decode()

    // Sync

    suspend fun sync(cursor: String?, afterSeq: Long?, limit: Int): SyncResponse = call(
        "GET", "/api/mobile/sync",
        "limit" to "$limit", "cursor" to cursor, "afterSeq" to afterSeq?.toString(),
    ).decode()

    suspend fun pushMutations(mutations: List<MutationInput>) {
        call("POST", "/api/mobile/mutations", body = json(MutationsRequest(mutations)))
    }

    // Articles

    suspend fun article(id: String): ArticleDto = call("GET", "/api/articles/$id", "signImages" to "1").decode()

    suspend fun fullText(id: String): FullTextResponse = call("POST", "/api/articles/$id/full-content").decode()

    suspend fun summarize(id: String): SummarizeResponse =
        call("POST", "/api/articles/$id/summarize", client = chatHttp).decode()

    suspend fun markAllRead(feedId: String? = null, folderId: String? = null) {
        call("POST", "/api/articles/mark-all-read", "feedId" to feedId, "folderId" to folderId)
    }

    /** One newest-first page of the server's articles for a scope. */
    suspend fun articles(
        scope: FeedDestination,
        search: String? = null,
        unreadOnly: Boolean = false,
        cursor: String? = null,
        limit: Int = 50,
    ): ArticleListPage = call(
        "GET", "/api/articles",
        "limit" to "$limit",
        "starred" to "true".takeIf { scope == FeedDestination.Starred },
        "view" to (scope as? FeedDestination.View)?.view,
        "folderId" to (scope as? FeedDestination.Folder)?.id,
        "feedId" to (scope as? FeedDestination.Feed)?.id,
        "unread" to "true".takeIf { unreadOnly || scope == FeedDestination.Unread },
        "search" to search?.ifEmpty { null },
        "cursor" to cursor,
    ).decode()

    suspend fun dailyPicks(): DailyPicks = call("GET", "/api/picks").decode()

    suspend fun highlights(articleId: String? = null, cursor: String? = null): HighlightPage =
        call("GET", "/api/highlights", "articleId" to articleId, "cursor" to cursor).decode()

    suspend fun saveHighlight(request: HighlightRequest): Highlight =
        call("POST", "/api/highlights", body = json(request)).decode()

    suspend fun deleteHighlight(id: String) {
        call("DELETE", "/api/highlights/$id")
    }

    // Feeds

    suspend fun subscribe(url: String, folderId: String?): SubscribeResponse = call(
        "POST", "/api/feeds",
        body = buildJsonObject {
            put("url", url)
            if (folderId != null) put("folderId", folderId)
        },
    ).decode()

    suspend fun refreshFeed(subscriptionId: String) {
        call("POST", "/api/feeds/$subscriptionId/refresh")
    }

    suspend fun renameFeed(subscriptionId: String, title: String) {
        call("PATCH", "/api/feeds/$subscriptionId", body = buildJsonObject { put("customTitle", title) })
    }

    /** A null folder has to be sent as such: it takes the feed out of the one it is in. */
    suspend fun moveFeed(subscriptionId: String, folderId: String?) {
        call("PATCH", "/api/feeds/$subscriptionId", body = buildJsonObject { put("folderId", folderId) })
    }

    suspend fun unsubscribe(subscriptionId: String) {
        call("DELETE", "/api/feeds/$subscriptionId")
    }

    // Hot lists and market

    suspend fun radar(batch: String? = null): RadarFeed = call("GET", "/api/radar", "batch" to batch).decode()

    suspend fun radarAction(key: String, action: String) {
        call("POST", "/api/radar", body = buildJsonObject { put("key", key); put("action", action) })
    }

    suspend fun hotBoards(category: String = "all"): HotBoardsResponse =
        call("GET", "/api/hot", "category" to category).decode()

    suspend fun hotTrending(): HotTrendingResponse = call("GET", "/api/hot/trending").decode()

    suspend fun hotEvents(): HotEventsResponse = call("GET", "/api/hot/events").decode()

    suspend fun hotEvent(id: String): HotEventDetail = call("GET", "/api/hot/events/$id").decode()

    suspend fun setHotEventFollowed(id: String, followed: Boolean) {
        call(if (followed) "PUT" else "DELETE", "/api/hot/events/$id/follow")
    }

    suspend fun marketOverview(category: String, region: String): MarketOverview =
        call("GET", "/api/market/overview", "category" to category, "region" to region).decode()

    suspend fun marketHistory(slug: String, range: String): MarketHistory =
        call("GET", "/api/market/assets/$slug/history", "range" to range).decode()

    suspend fun marketInterest(slug: String): MarketInterest = call("GET", "/api/market/assets/$slug/interest").decode()

    suspend fun setMarketInterest(slug: String, action: String): MarketInterest = call(
        "POST", "/api/market/assets/$slug/interest", body = buildJsonObject { put("action", action) },
    ).decode()

    // Notifications

    suspend fun instant(): InstantSettings = call("GET", "/api/instant", "platform" to "android").decode()

    suspend fun setInstant(action: String): InstantSettings = call(
        "POST", "/api/instant", body = buildJsonObject { put("action", action); put("platform", "android") },
    ).decode()

    suspend fun channels(): List<NotificationChannel> = call("GET", "/api/notification-channels").decode()

    suspend fun createChannel(channel: ChannelCreateRequest): NotificationChannel =
        call("POST", "/api/notification-channels", body = json(channel)).decode()

    suspend fun updateChannel(id: String, patch: ChannelPatchRequest): NotificationChannel =
        call("PATCH", "/api/notification-channels/$id", body = json(patch)).decode()

    suspend fun deleteChannel(id: String) {
        call("DELETE", "/api/notification-channels/$id")
    }

    suspend fun testChannel(id: String) {
        call("POST", "/api/notification-channels/$id/test")
    }

    suspend fun vapidPublicKey(): String = call("GET", "/api/push/vapid-public-key").decode<VapidKey>().publicKey

    suspend fun savePushSubscription(subscription: PushSubscriptionRequest) {
        call("POST", "/api/push/subscriptions", body = json(subscription))
    }

    suspend fun deletePushSubscription(endpoint: String) {
        call("DELETE", "/api/push/subscriptions", body = buildJsonObject { put("endpoint", endpoint) })
    }

    // AI

    suspend fun chat(messages: List<ChatTurn>): ChatResponse =
        call("POST", "/api/ai/chat", body = json(ChatRequest(messages)), client = chatHttp).decode()

    companion object {
        const val LOGIN_CALLBACK = "feedwise://auth-callback"
        private val JSON = "application/json".toMediaType()
    }
}
