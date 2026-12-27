package top.ashark.feedwise.system

import android.app.Activity
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.net.toUri
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.unifiedpush.android.connector.FailedReason
import org.unifiedpush.android.connector.PushService
import org.unifiedpush.android.connector.UnifiedPush
import org.unifiedpush.android.connector.data.PushEndpoint
import org.unifiedpush.android.connector.data.PushMessage
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.ApiException
import top.ashark.feedwise.data.FeedwiseJson
import top.ashark.feedwise.data.InstantSettings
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
    var registered by mutableStateOf(preferences.pushEndpoint != null)
        private set
    var instant by mutableStateOf<InstantSettings?>(null)
        private set
    var isWorking by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set
    private var request: Job? = null
    private var renewal: Job? = null
    private var registration: CompletableDeferred<PushEndpoint>? = null

    fun refresh() {
        if (isWorking) return
        request?.cancel()
        request = scope.launch {
            try {
                instant = api.instant()
                errorMessage = null
            } catch (e: ApiException) {
                errorMessage = e.message
            }
        }
    }

    fun ignore() = change("ignore")
    fun disable() = change("disable")
    fun enable(activity: Activity) = change("enable", activity)

    fun permissionDenied() {
        errorMessage = PERMISSION_REQUIRED
    }

    private fun change(action: String, activity: Activity? = null) {
        if (isWorking) return
        request?.cancel()
        isWorking = true
        errorMessage = null
        request = scope.launch {
            try {
                if (activity != null) {
                    checkPermission()
                    val endpoint = requestEndpoint(activity)
                    checkPermission()
                    save(endpoint)
                }
                instant = api.setInstant(action)
            } catch (e: ApiException) {
                errorMessage = e.message
            } finally {
                isWorking = false
            }
        }
    }

    private fun checkPermission() {
        if (!Notifications.canPush(context)) throw ApiException(PERMISSION_REQUIRED)
    }

    /** A renewal can arrive without any user action. Only an explicit request may enable alerts. */
    private suspend fun requestEndpoint(activity: Activity): PushEndpoint {
        val key = api.vapidPublicKey().trimEnd('=')
        val pending = CompletableDeferred<PushEndpoint>()
        registration = pending
        try {
            UnifiedPush.tryUseCurrentOrDefaultDistributor(activity) { found ->
                if (registration === pending) {
                    if (found) register(key)
                    else pending.completeExceptionally(ApiException("没有可用的推送服务，请安装 ntfy 等 UnifiedPush 应用。"))
                }
            }
            return withTimeoutOrNull(45_000) { pending.await() }
                ?: throw ApiException("推送服务未响应，请检查推送应用后重试。")
        } finally {
            registration = null
        }
    }

    suspend fun renew() {
        if (!registered || isWorking || UnifiedPush.getSavedDistributor(context) == null) return
        try {
            val key = api.vapidPublicKey().trimEnd('=')
            if (registered && !isWorking) register(key)
        } catch (_: ApiException) {
            // Still subscribed at the last known address.
        }
    }

    private fun register(key: String) {
        try {
            UnifiedPush.register(context, vapid = key)
        } catch (_: UnifiedPush.VapidNotValidException) {
            registration?.completeExceptionally(ApiException("服务器推送密钥无效。"))
        }
    }

    fun didReceiveEndpoint(endpoint: PushEndpoint) {
        scope.launch {
            val pending = registration
            if (pending != null) {
                pending.complete(endpoint)
            } else if (registered && !isWorking) {
                renewal?.cancel()
                renewal = launch {
                    try {
                        save(endpoint)
                    } catch (e: ApiException) {
                        errorMessage = e.message
                    }
                }
            }
        }
    }

    private suspend fun save(endpoint: PushEndpoint) {
        val keys = endpoint.pubKeySet ?: throw ApiException("无法开启推送，请尝试其他推送服务。")
        val previous = preferences.pushEndpoint
        api.savePushSubscription(PushSubscriptionRequest(endpoint.url, PushKeys(keys.pubKey, keys.auth)))
        preferences.pushEndpoint = endpoint.url
        registered = true
        if (previous != null && previous != endpoint.url) remove(previous)
    }

    fun didFail(reason: FailedReason) {
        val message = when (reason) {
            FailedReason.NETWORK -> "推送服务连接不上网络，请稍后再试"
            FailedReason.ACTION_REQUIRED -> "请先打开推送服务应用完成设置"
            else -> "推送服务登记失败"
        }
        scope.launch { registration?.completeExceptionally(ApiException(message)) }
    }

    fun didUnregister() {
        scope.launch {
            registration?.completeExceptionally(ApiException("推送服务已取消注册，请重新开启。"))
            renewal?.cancel()
            val endpoint = preferences.pushEndpoint ?: return@launch
            preferences.pushEndpoint = null
            registered = false
            remove(endpoint)
        }
    }

    /** Sign-out affects this device only, leaving other devices on the account alone. */
    suspend fun unregister() {
        val endpoint = preferences.pushEndpoint
        reset()
        if (endpoint != null) remove(endpoint)
    }

    fun reset() {
        request?.cancel()
        renewal?.cancel()
        instant = null
        errorMessage = null
        preferences.pushEndpoint = null
        if (registered || registration != null) UnifiedPush.unregister(context)
        registered = false
    }

    private suspend fun remove(endpoint: String) {
        try {
            api.deletePushSubscription(endpoint)
        } catch (_: ApiException) {
            // The server drops the address once the distributor reports it gone.
        }
    }

    private companion object {
        const val PERMISSION_REQUIRED = "请在系统设置中允许 Feedwise 发送推送通知。"
    }
}

class FeedwisePushService : PushService() {
    override fun onNewEndpoint(endpoint: PushEndpoint, instance: String) = graph.push.didReceiveEndpoint(endpoint)

    override fun onMessage(message: PushMessage, instance: String) {
        // Anyone who learns the address can post to it, but only the server can encrypt for this device.
        if (!message.decrypted || !graph.push.registered) return
        val user = graph.auth.user ?: return
        val payload = runCatching {
            FeedwiseJson.decodeFromString<PushPayload>(message.content.decodeToString())
        }.getOrNull() ?: return
        val link = payload.deepLink?.toUri()?.let(DeepLink::parse)
            ?: DeepLink.webUrl(payload.url)?.let { DeepLink.Hot(null, it) }
        if (link is DeepLink.Radar) {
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
