package top.ashark.feedwise

import android.content.Context
import androidx.room.Room
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.map
import okhttp3.OkHttpClient
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.AuthManager
import top.ashark.feedwise.data.CacheDatabase
import top.ashark.feedwise.data.KeystoreTokenStore
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.data.SyncEngine
import top.ashark.feedwise.reading.ChatSession
import top.ashark.feedwise.reading.DeepLink
import top.ashark.feedwise.reading.ReadingWorkspace
import top.ashark.feedwise.system.AppUpdater
import top.ashark.feedwise.system.BackgroundWork
import top.ashark.feedwise.system.HotMonitor
import top.ashark.feedwise.system.PushManager
import top.ashark.feedwise.system.SpeechPlayer
import top.ashark.feedwise.system.updateWidgets

/** Everything that lives as long as the process. */
class Graph(private val context: Context) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val preferences = Preferences(context)
    private val tokens = KeystoreTokenStore(preferences)
    private val http = OkHttpClient.Builder().readTimeout(45, TimeUnit.SECONDS).build()
    val api = ApiClient(http, serverUrl = { preferences.serverUrl }, token = { tokens.token })
    val database = Room.databaseBuilder(context, CacheDatabase::class.java, "cache.db").build()
    val syncEngine = SyncEngine(api, database, preferences, scope)
    val workspace = ReadingWorkspace(api, syncEngine, preferences, scope)
    val chat = ChatSession(api, syncEngine, scope)
    val auth = AuthManager(api, preferences, tokens, onAccountChanged = ::forgetAccount)
    val push = PushManager(context, api, preferences, scope)
    val speech = SpeechPlayer(context)
    var pendingLink: DeepLink? = null
    val hotMonitor = HotMonitor(context, api, preferences) { auth.user?.id }
    val updater = AppUpdater(context, http, preferences, scope)
    val unreadCount = syncEngine.feeds.map { feeds -> feeds.sumOf { it.unreadCount } }

    suspend fun refreshWidgets() = updateWidgets(context)

    suspend fun signOut() {
        workspace.prepareSignOut()
        push.disable()
        BackgroundWork.cancelAll(context)
        speech.stop()
        auth.signOut()
        forgetAccount()
    }

    private suspend fun forgetAccount() {
        chat.clear()
        workspace.reset()
        preferences.localHotEnabled = false
        preferences.widgetHotItems = emptyList()
        refreshWidgets()
    }
}
