package top.ashark.feedwise.data

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import java.time.Instant
import kotlinx.serialization.Serializable

@Serializable
data class ReaderStyle(
    val fontSize: Int = 17,
    val usesSerif: Boolean = false,
    val lineHeight: Float = 1.68f,
) {
    companion object {
        val fontSizes = 13..28
    }
}

/** A hot topic as the home screen widget shows it. */
@Serializable
data class WidgetHotItem(val title: String, val sourceKey: String, val sourceName: String, val url: String)

class Preferences(context: Context) {
    private val store: SharedPreferences = context.getSharedPreferences("feedwise", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = store.getString("serverUrl", null) ?: DEFAULT_SERVER_URL
        set(value) = store.edit { putString("serverUrl", normalizeServerUrl(value)) }

    /** Who the saved token belongs to, so the app can open without asking the server first. */
    var currentUser: UserDto?
        get() = decode("currentUser")
        set(value) = encode("currentUser", value)

    var lastSyncCursor: String?
        get() = store.getString("lastSyncCursor", null)
        set(value) = store.edit { putString("lastSyncCursor", value) }

    var lastArticleSeq: Long?
        get() = if (store.contains("lastArticleSeq")) store.getLong("lastArticleSeq", 0) else null
        set(value) = store.edit { if (value == null) remove("lastArticleSeq") else putLong("lastArticleSeq", value) }

    /**
     * Every visible article newer than this is cached. Older ones are only cached piecemeal, so a
     * list that shows them must first page through the server. Null until the first complete sync.
     */
    var articleHorizon: Instant?
        get() = if (store.contains("articleHorizon")) Instant.ofEpochMilli(store.getLong("articleHorizon", 0)) else null
        set(value) = store.edit {
            if (value == null) remove("articleHorizon") else putLong("articleHorizon", value.toEpochMilli())
        }

    fun resetSyncState() = store.edit {
        remove("lastSyncCursor")
        remove("lastArticleSeq")
        remove("articleHorizon")
    }

    var readerStyle: ReaderStyle
        get() = decode("readerStyle") ?: ReaderStyle()
        set(value) = encode("readerStyle", value)

    var unreadOnly: Boolean
        get() = store.getBoolean("unreadOnly", false)
        set(value) = store.edit { putBoolean("unreadOnly", value) }

    private var compactListState by mutableStateOf(store.getBoolean("compactList", false))
    var compactList: Boolean
        get() = compactListState
        set(value) {
            compactListState = value
            store.edit { putBoolean("compactList", value) }
        }

    private var collapsedFoldersState by mutableStateOf(store.getStringSet("collapsedFolders", null).orEmpty().toSet())
    var collapsedFolders: Set<String>
        get() = collapsedFoldersState
        set(value) {
            collapsedFoldersState = value
            store.edit { putStringSet("collapsedFolders", value) }
        }

    var localHotEnabled: Boolean
        get() = store.getBoolean("localHotEnabled", false)
        set(value) = store.edit { putBoolean("localHotEnabled", value) }

    var localHotKeywords: List<String>
        get() = decode("localHotKeywords") ?: emptyList()
        set(value) = encode("localHotKeywords", value)

    var seenHotIds: List<String>
        get() = decode("seenHotIds") ?: emptyList()
        set(value) = encode("seenHotIds", value.takeLast(300))

    var widgetHotItems: List<WidgetHotItem>
        get() = decode("widgetHotItems") ?: emptyList()
        set(value) = encode("widgetHotItems", value)

    private var autoUpdateState by mutableStateOf(store.getBoolean("autoUpdate", true))
    var autoUpdate: Boolean
        get() = autoUpdateState
        set(value) {
            autoUpdateState = value
            store.edit { putBoolean("autoUpdate", value) }
        }

    /** Version codes the user put off, and was last notified about. */
    var dismissedUpdate: Int
        get() = store.getInt("dismissedUpdate", 0)
        set(value) = store.edit { putInt("dismissedUpdate", value) }

    var notifiedUpdate: Int
        get() = store.getInt("notifiedUpdate", 0)
        set(value) = store.edit { putInt("notifiedUpdate", value) }

    /** The push address the server holds for this device. */
    var pushEndpoint: String?
        get() = store.getString("pushEndpoint", null)
        set(value) = store.edit { putString("pushEndpoint", value) }

    /** Kept while the browser is open, which may outlast this process. */
    var pendingLogin: PendingLogin?
        get() = decode("pendingLogin")
        set(value) = encode("pendingLogin", value)

    var encryptedToken: String?
        get() = store.getString("token", null)
        set(value) = store.edit { putString("token", value) }

    private inline fun <reified T> decode(key: String): T? =
        store.getString(key, null)?.let { runCatching { FeedwiseJson.decodeFromString<T>(it) }.getOrNull() }

    private inline fun <reified T> encode(key: String, value: T?) = store.edit {
        putString(key, value?.let { FeedwiseJson.encodeToString(it) })
    }

    companion object {
        const val DEFAULT_SERVER_URL = "https://feedwise.ashark.top"

        fun normalizeServerUrl(raw: String): String {
            val trimmed = raw.trim().trimEnd('/')
            return if (trimmed.isEmpty() || "://" in trimmed) trimmed else "https://$trimmed"
        }
    }
}

@Serializable
data class PendingLogin(val serverUrl: String, val codeVerifier: String)
