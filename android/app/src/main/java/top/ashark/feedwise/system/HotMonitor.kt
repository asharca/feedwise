package top.ashark.feedwise.system

import android.app.NotificationManager
import android.content.Context
import androidx.core.net.toUri
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.reading.DeepLink

class HotMonitor(
    private val context: Context,
    private val api: ApiClient,
    private val preferences: Preferences,
    private val userId: () -> String?,
) {
    private val checking = Mutex()

    suspend fun check(): Boolean = checking.withLock {
        val user = userId() ?: return false
        val server = preferences.serverUrl
        if (!preferences.localHotEnabled || !Notifications.areEnabled(context) || Notifications.needsPermission(context)) return false
        val channel = context.getSystemService(NotificationManager::class.java).getNotificationChannel(Notifications.Channel.Hot.id)
        if (channel?.importance == NotificationManager.IMPORTANCE_NONE) return false
        val notice = api.claimRadar() ?: return false
        val link = DeepLink.parse(notice.deepLink.toUri()) as? DeepLink.Radar ?: return false
        if (!preferences.localHotEnabled || userId() != user || preferences.serverUrl != server) return false
        if (!preferences.recordRadarNotification("$server|$user", notice.id)) return false
        Notifications.show(context, Notifications.Channel.Hot, "radar-${notice.id}", notice.title, notice.body, link.toUri())
        true
    }
}
