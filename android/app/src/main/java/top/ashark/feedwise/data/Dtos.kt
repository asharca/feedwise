package top.ashark.feedwise.data

import java.time.Instant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Account

@Serializable
data class UserDto(val id: String, val name: String, val email: String, val image: String? = null)

@Serializable
data class MeResponse(val user: UserDto)

@Serializable
data class SignInRequest(val email: String, val password: String, val rememberMe: Boolean = true)

@Serializable
data class CodeExchangeRequest(val code: String, val codeVerifier: String)

@Serializable
data class TokenResponse(val token: String)

// Sync

@Serializable
data class SyncResponse(
    val serverTime: Timestamp,
    val hasMore: Boolean,
    val nextSeq: Long,
    val folders: List<FolderDto>,
    val feeds: List<FeedDto>,
    val articles: List<ArticleDto>,
    val stateChanges: List<StateChangeDto>,
)

@Serializable
data class FolderDto(val id: String, val name: String, val parentId: String? = null, val position: Int? = null)

@Serializable
data class FeedDto(
    val id: String,
    val feedId: String,
    val url: String,
    val title: String,
    val feedTitle: String? = null,
    val siteUrl: String? = null,
    val signedIconUrl: String? = null,
    val folderId: String? = null,
    val position: Int? = null,
    val view: String,
    val unreadCount: Int,
    val lastFetchError: String? = null,
    val consecutiveFailures: Int,
)

/** An article as sync, list pages and the detail endpoint describe it; each leaves out what it does not know. */
@Serializable
data class ArticleDto(
    val seq: Long = 0,
    val id: String,
    val feedId: String,
    val feedTitle: String? = null,
    val url: String? = null,
    val title: String? = null,
    val author: String? = null,
    val summary: String? = null,
    val aiSummary: String? = null,
    val importance: String? = null,
    val imageUrl: String? = null,
    val signedImageUrl: String? = null,
    val view: String,
    val publishedAt: Timestamp? = null,
    val createdAt: Timestamp,
    val isRead: Boolean,
    val isStarred: Boolean,
    val readProgress: Double? = null,
    val contentHtml: String? = null,
    val fullContentHtml: String? = null,
) {
    val sortDate: Instant get() = publishedAt ?: createdAt
}

@Serializable
data class StateChangeDto(
    val articleId: String,
    val isRead: Boolean,
    val isStarred: Boolean,
    val readProgress: Double,
    val isHidden: Boolean,
)

@Serializable
data class MutationInput(
    val articleId: String,
    val isRead: Boolean?,
    val isStarred: Boolean?,
    val readProgress: Double?,
    val clientUpdatedAt: Timestamp,
)

@Serializable
data class MutationsRequest(val mutations: List<MutationInput>)

// Articles

@Serializable
data class ArticleListPage(val items: List<ArticleDto>, val nextCursor: String? = null)

@Serializable
data class DailyPicks(val items: List<ArticleDto>)

@Serializable
data class Highlight(
    val id: String,
    val articleId: String,
    val title: String,
    val text: String,
    val start: Int,
    val prefix: String,
    val suffix: String,
    val createdAt: Timestamp,
)

@Serializable
data class HighlightPage(val items: List<Highlight>, val nextCursor: String? = null)

@Serializable
data class HighlightRequest(val articleId: String, val text: String, val start: Int, val prefix: String, val suffix: String)

@Serializable
data class FullTextResponse(
    val status: String,
    val html: String? = null,
    val contentHtml: String? = null,
    val fullContentHtml: String? = null,
    val error: String? = null,
) {
    val resolvedHtml: String? get() = fullContentHtml ?: contentHtml ?: html
}

@Serializable
data class SummarizeResponse(
    val summary: String? = null,
    val importance: String? = null,
    val skipped: String? = null,
)

@Serializable
data class SubscribeResponse(val results: List<SubscribeResult>)

@Serializable
data class SubscribeResult(val url: String, val feedId: String? = null, val error: String? = null)

// Hot lists

@Serializable
data class HotBoardsResponse(val boards: List<HotBoard>)

@Serializable
data class HotSource(
    val key: String,
    val name: String,
    val category: String = "",
    val region: String = "cn",
)

@Serializable
data class HotItem(
    val id: String,
    val title: String,
    val url: String,
    val rank: Int,
    val rankDelta: Int? = null,
    val isNew: Boolean,
    val desc: String? = null,
)

@Serializable
data class HotBoard(
    val source: HotSource,
    val status: String,
    val error: String? = null,
    val items: List<HotItem>,
)

@Serializable
data class HotRisingItem(
    val id: String,
    val title: String,
    val url: String,
    val rank: Int,
    val rankDelta: Int? = null,
    val isNew: Boolean = false,
    val source: HotSource,
)

@Serializable
data class HotTrendingResponse(
    val crossPlatform: List<HotCluster> = emptyList(),
    val rising: List<HotRisingItem> = emptyList(),
)

@Serializable
data class HotCluster(val id: String = "", val title: String, val sources: List<HotClusterSource>)

@Serializable
data class HotClusterSource(val source: HotSource, val title: String, val url: String, val rank: Int)

@Serializable
data class HotEventsResponse(val events: List<HotEventSummary>)

@Serializable
data class HotEventSummary(
    val id: String,
    val title: String,
    val sources: List<HotClusterSource>,
    val score: Double = 0.0,
    val delta: Double = 0.0,
    val firstSeenAt: String = "",
    val followed: Boolean = false,
)

@Serializable
data class HotEventReport(
    val id: String,
    val source: HotSource,
    val title: String,
    val url: String,
    val rank: Int? = null,
    val peakRank: Int = 0,
    val firstSeenAt: String = "",
)

@Serializable
data class HotEventArticle(
    val id: String,
    val title: String,
    val feedTitle: String? = null,
    val publishedAt: String = "",
)

@Serializable
data class HotEventFollow(val channelIds: List<String> = emptyList())

@Serializable
data class HotEventDetail(
    val id: String,
    val title: String,
    val score: Double = 0.0,
    val peakScore: Double = 0.0,
    val firstSeenAt: String = "",
    val reports: List<HotEventReport> = emptyList(),
    val articles: List<HotEventArticle> = emptyList(),
    val follow: HotEventFollow? = null,
)

// Market

@Serializable
data class MarketOverview(val assets: List<MarketAsset>)

@Serializable
data class MarketAsset(
    val id: String,
    val slug: String,
    val name: String,
    val symbol: String? = null,
    val cnUsSpreadPct: Double? = null,
    val tickers: List<MarketTicker>,
)

@Serializable
data class MarketTicker(
    val id: String,
    val label: String,
    val latest: MarketPrice? = null,
    val sparkline: List<MarketPoint>,
)

@Serializable
data class MarketPrice(val price: Double, val currency: String, val change24hPct: Double? = null)

@Serializable
data class MarketPoint(val t: String, val priceUsd: Double)

@Serializable
data class MarketHistory(val series: List<MarketSeries>)

@Serializable
data class MarketSeries(val tickerId: String, val label: String, val points: List<MarketPoint>)

@Serializable
data class MarketInterest(val followed: Boolean, val excluded: Boolean)

// Instant alerts and notification channels

@Serializable
data class InstantSettings(val enabled: Boolean, val ignored: Boolean, val available: Boolean) {
    val shouldPrompt: Boolean get() = !enabled && !ignored
}

@Serializable
data class NotificationChannel(
    val id: String,
    val type: String,
    val name: String,
    val enabled: Boolean,
    val lastError: String? = null,
    val lastSentAt: Timestamp? = null,
) {
    val typeName: String
        get() = when (type) {
            "apns" -> "Apple 设备通知"
            "bark" -> "Bark"
            "telegram" -> "Telegram"
            "feishu" -> "飞书"
            "dingtalk" -> "钉钉"
            "wecom" -> "企业微信"
            "ntfy" -> "ntfy"
            "webhook" -> "Webhook"
            "webpush" -> "Android / 浏览器推送"
            else -> type
        }
}

@Serializable
data class ChannelCreateRequest(val type: String, val name: String, val config: Map<String, String>)

@Serializable
data class ChannelPatchRequest(val name: String? = null, val enabled: Boolean? = null)

@Serializable
data class VapidKey(val publicKey: String)

@Serializable
data class PushKeys(val p256dh: String, val auth: String)

@Serializable
data class PushSubscriptionRequest(val endpoint: String, val keys: PushKeys)

// AI chat

@Serializable
data class ChatTurn(val role: String, val content: String)

@Serializable
data class ChatRequest(val messages: List<ChatTurn>)

@Serializable
data class ChatArticle(val id: String, val title: String, val feedTitle: String = "")

@Serializable
data class ChatActivity(val name: String, val label: String, val status: String)

@Serializable
data class ChatResponse(
    val reply: String,
    val articles: List<ChatArticle> = emptyList(),
    val activities: List<ChatActivity> = emptyList(),
    val mutatedDomains: List<String> = emptyList(),
)

/** What the server encrypts into a push message. */
@Serializable
data class PushPayload(
    val title: String = "Feedwise",
    val body: String = "",
    val url: String? = null,
    val deepLink: String? = null,
    @SerialName("tag") val source: String? = null,
)
