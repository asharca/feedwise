package top.ashark.feedwise.system

import android.app.Activity
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.net.toUri
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.unifiedpush.android.connector.FailedReason
import org.unifiedpush.android.connector.PushService
import org.unifiedpush.android.connector.UnifiedPush
import org.unifiedpush.android.connector.data.PushEndpoint
import org.unifiedpush.android.connector.data.PushMessage
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.ChannelCreateRequest
import top.ashark.feedwise.data.FeedwiseJson
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.data.PushKeys
import top.ashark.feedwise.data.PushPayload
import top.ashark.feedwise.data.PushSubscriptionRequest
import top.ashark.feedwise.graph
import top.ashark.feedwise.reading.DeepLink

/**
 * Subscribes this device to the server's Web Push channel through UnifiedPush: an installed
 * distributor such as ntfy carries the messages, or else Google Play services do.
 */
class PushManager(
    private val context: Context,
    private val api: ApiClient,
    private val preferences: Preferences,
    private val scope: CoroutineScope,
) {
    var isEnabled by mutableStateOf(preferences.pushEndpoint != null)
        private set
    var isWorking by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set

    /** Needs an activity: with several distributors installed the system asks which one to use. */
    fun enable(activity: Activity) {
        if (isWorking) return
        isWorking = true
        errorMessage = null
        scope.launch {
            try {
                val key = api.vapidPublicKey().trimEnd('=')
                UnifiedPush.tryUseCurrentOrDefaultDistributor(activity) { found ->
                    if (found) register(key)
                    else fail("没有可用的推送服务。请安装 ntfy 等 UnifiedPush 应用，或改用「本机热点提醒」")
                }
            } catch (e: ApiException) {
                fail("开启失败：${e.message}")
            }
        }
    }

    /** Addresses can change while the app is not running, so ask for the current one now and then. */
    suspend fun renew() {
        if (!isEnabled || UnifiedPush.getSavedDistributor(context) == null) return
        try {
            register(api.vapidPublicKey().trimEnd('='))
        } catch (_: ApiException) {
            // Still subscribed at the last known address.
        }
    }

    private fun register(key: String) = try {
        UnifiedPush.register(context, vapid = key)
    } catch (_: UnifiedPush.VapidNotValidException) {
        fail("服务端的 VAPID 公钥无效")
    }

    fun didReceiveEndpoint(endpoint: PushEndpoint) {
        val keys = endpoint.pubKeySet ?: return fail("推送服务没有提供加密密钥")
        scope.launch {
            try {
                api.savePushSubscription(PushSubscriptionRequest(endpoint.url, PushKeys(keys.pubKey, keys.auth)))
                val previous = preferences.pushEndpoint
                preferences.pushEndpoint = endpoint.url
                isEnabled = true
                if (previous != null && previous != endpoint.url) api.deletePushSubscription(previous)
                if (api.channels().none { it.type == "webpush" }) {
                    api.createChannel(ChannelCreateRequest("webpush", "Android 推送", emptyMap()))
                }
                errorMessage = null
            } catch (e: ApiException) {
                errorMessage = "设备登记失败：${e.message}"
            } finally {
                isWorking = false
            }
        }
    }

    fun didFail(reason: FailedReason) = fail(
        when (reason) {
            FailedReason.NETWORK -> "推送服务连接不上网络，请稍后再试"
            FailedReason.ACTION_REQUIRED -> "请先打开推送服务应用完成设置"
            else -> "推送服务登记失败"
        },
    )

    private fun fail(message: String) {
        errorMessage = message
        isWorking = false
    }

    /** The distributor ended the registration. */
    fun didUnregister() {
        scope.launch { forgetEndpoint() }
    }

    suspend fun disable() {
        if (!isEnabled) return
        forgetEndpoint()
        UnifiedPush.unregister(context)
    }

    private suspend fun forgetEndpoint() {
        val endpoint = preferences.pushEndpoint ?: return
        preferences.pushEndpoint = null
        isEnabled = false
        try {
            api.deletePushSubscription(endpoint)
        } catch (_: ApiException) {
            // The server drops the address itself once the distributor reports it gone.
        }
    }
}

class FeedwisePushService : PushService() {
    override fun onNewEndpoint(endpoint: PushEndpoint, instance: String) = graph.push.didReceiveEndpoint(endpoint)

    override fun onMessage(message: PushMessage, instance: String) {
        // Anyone who learns the address can post to it, but only the server can encrypt for this device.
        if (!message.decrypted || !graph.push.isEnabled) return
        val payload = runCatching {
            FeedwiseJson.decodeFromString<PushPayload>(message.content.decodeToString())
        }.getOrNull() ?: return
        val link = payload.deepLink?.toUri()?.let(DeepLink::parse)
            ?: DeepLink.webUrl(payload.url)?.let { DeepLink.Hot(null, it) }
        if (link is DeepLink.Radar) {
            val user = graph.auth.user ?: return
            if (!graph.preferences.recordRadarNotification("${graph.preferences.serverUrl}|${user.id}", link.batch)) return
        }
        Notifications.show(
            this,
            Notifications.Channel.Push,
            tag = "push-${payload.deepLink}-${payload.url}-${payload.title}",
            title = payload.title,
            body = payload.body,
            link = link?.toUri(),
        )
    }

    override fun onRegistrationFailed(reason: FailedReason, instance: String) = graph.push.didFail(reason)

    override fun onUnregistered(instance: String) = graph.push.didUnregister()
}
