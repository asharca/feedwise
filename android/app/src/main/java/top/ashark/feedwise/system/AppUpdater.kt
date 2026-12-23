package top.ashark.feedwise.system

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.IntentCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import okhttp3.OkHttpClient
import okhttp3.Request
import top.ashark.feedwise.BuildConfig
import top.ashark.feedwise.data.FeedwiseJson
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.graph

/** The newest version, as the release workflow describes it. */
@Serializable
data class AppRelease(val versionCode: Int, val versionName: String, val url: String)

/**
 * Installs new versions from GitHub. Android itself refuses a package that is not signed with the
 * key of the installed one, so the download needs no check of its own.
 */
class AppUpdater(
    private val context: Context,
    private val http: OkHttpClient,
    private val preferences: Preferences,
    private val scope: CoroutineScope,
    private val manifestUrl: String = BuildConfig.UPDATE_MANIFEST_URL,
    private val installedVersion: Int = BuildConfig.VERSION_CODE,
) {
    sealed interface State {
        data object Idle : State
        data object Checking : State
        data object UpToDate : State
        data object Available : State
        data class Downloading(val percent: Int) : State
        data object Installing : State
        data class Failed(val message: String) : State
    }

    var state by mutableStateOf<State>(State.Idle)
        private set
    var release by mutableStateOf<AppRelease?>(null)
        private set
    private var dismissed by mutableStateOf(preferences.dismissedUpdate)
    private var checkedAt = 0L

    private val isBusy get() = state == State.Checking || state is State.Downloading || state == State.Installing

    /** The update to offer in a dialog, unless the user already put it off. */
    val offer: AppRelease? get() = release?.takeIf { it.versionCode != dismissed }

    fun didEnterForeground() {
        if (!preferences.autoUpdate || System.currentTimeMillis() - checkedAt < CHECK_INTERVAL) return
        scope.launch { check(reportsFailure = false) }
    }

    fun checkNow() {
        scope.launch {
            check(reportsFailure = true)
            // Asking for it overrides having put it off.
            if (release != null) remember(dismissed = 0)
        }
    }

    suspend fun check(reportsFailure: Boolean) {
        if (isBusy) return
        state = State.Checking
        state = try {
            val latest = fetchRelease()
            checkedAt = System.currentTimeMillis()
            release = latest.takeIf { it.versionCode > installedVersion }
            if (release == null) State.UpToDate else State.Available
        } catch (_: IOException) {
            if (reportsFailure) State.Failed("无法连接 GitHub，请检查网络后重试") else idle()
        } catch (_: SerializationException) {
            if (reportsFailure) State.Failed("更新信息无法识别") else idle()
        }
    }

    private fun idle() = if (release == null) State.Idle else State.Available

    private suspend fun fetchRelease(): AppRelease = runInterruptible(Dispatchers.IO) {
        http.newCall(Request.Builder().url(manifestUrl).build()).execute().use {
            if (!it.isSuccessful) throw IOException("HTTP ${it.code}")
            FeedwiseJson.decodeFromString(it.body.string())
        }
    }

    fun dismiss() {
        remember(dismissed = release?.versionCode ?: return)
        if (state is State.Failed) state = State.Available
    }

    private fun remember(dismissed: Int) {
        this.dismissed = dismissed
        preferences.dismissedUpdate = dismissed
    }

    /** Starts the update, or first sends the user to where Android lets this app install packages. */
    fun update() {
        if (!context.packageManager.canRequestPackageInstalls()) {
            context.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            return
        }
        scope.launch { install() }
    }

    /** Run by the daily job: installs unnoticed where Android allows it, and otherwise says so once. */
    suspend fun updateInBackground(isInUse: () -> Boolean) {
        if (!preferences.autoUpdate) return
        check(reportsFailure = false)
        val release = release ?: return
        if (installsSilently() && !isInUse()) {
            install(mayStart = { !isInUse() })
        } else {
            notifyAvailable(release)
        }
    }

    private fun notifyAvailable(release: AppRelease) {
        if (release.versionCode == dismissed || release.versionCode == preferences.notifiedUpdate) return
        preferences.notifiedUpdate = release.versionCode
        Notifications.show(
            context, Notifications.Channel.Update, "update",
            "Feedwise ${release.versionName} 可以更新", "点按打开并安装新版本。", link = null,
        )
    }

    /** From Android 12 an app may replace itself without a confirmation, though some systems still ask. */
    private fun installsSilently(): Boolean =
        Build.VERSION.SDK_INT >= 31 && context.packageManager.canRequestPackageInstalls()

    private suspend fun install(mayStart: () -> Boolean = { true }) {
        val release = release ?: return
        if (isBusy) return
        state = State.Downloading(0)
        val installer = context.packageManager.packageInstaller
        var session: PackageInstaller.Session? = null
        try {
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            params.setAppPackageName(context.packageName)
            if (Build.VERSION.SDK_INT >= 31) {
                params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
            val id = installer.createSession(params)
            session = installer.openSession(id)
            download(release.url, session)
            if (!mayStart()) {
                session.abandon()
                state = State.Available
                return
            }
            state = State.Installing
            val result = Intent(context, UpdateReceiver::class.java).setAction(UpdateReceiver.INSTALL_RESULT)
            // The system adds the outcome to the intent, which it can only do to a mutable one.
            val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            session.commit(
                PendingIntent.getBroadcast(context, id, result, PendingIntent.FLAG_UPDATE_CURRENT or mutable).intentSender,
            )
        } catch (_: IOException) {
            session?.abandon()
            state = State.Failed("下载失败，请检查网络后重试")
        } finally {
            session?.close()
        }
    }

    private suspend fun download(url: String, session: PackageInstaller.Session) = runInterruptible(Dispatchers.IO) {
        http.newCall(Request.Builder().url(url).build()).execute().use { response ->
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            val total = response.body.contentLength()
            session.openWrite("feedwise.apk", 0, total).use { output ->
                val input = response.body.byteStream()
                val buffer = ByteArray(64 * 1024)
                var written = 0L
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    output.write(buffer, 0, count)
                    written += count
                    val percent = if (total > 0) (written * 100 / total).toInt() else 0
                    if (state != State.Downloading(percent)) state = State.Downloading(percent)
                }
                session.fsync(output)
            }
        }
    }

    fun didFinishInstall(result: Intent) {
        when (result.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                state = State.Available
                if (isInForeground()) {
                    val confirm = IntentCompat.getParcelableExtra(result, Intent.EXTRA_INTENT, Intent::class.java) ?: return
                    context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } else {
                    release?.let(::notifyAvailable)
                }
            }
            // The user said no; the offer stands.
            PackageInstaller.STATUS_FAILURE_ABORTED -> state = State.Available
            PackageInstaller.STATUS_SUCCESS -> Unit
            PackageInstaller.STATUS_FAILURE_STORAGE -> state = State.Failed("存储空间不足")
            else -> state = State.Failed("安装失败，请到 GitHub 下载新版本手动安装")
        }
    }

    companion object {
        private val CHECK_INTERVAL = TimeUnit.HOURS.toMillis(12)

        fun isInForeground() = ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    }
}

class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            INSTALL_RESULT -> context.graph.updater.didFinishInstall(intent)
            // Android closes the app to replace it and does not open it again.
            Intent.ACTION_MY_PACKAGE_REPLACED -> Notifications.show(
                context, Notifications.Channel.Update, "update",
                "Feedwise 已更新到 ${BuildConfig.VERSION_NAME}", "点按打开。", link = null,
            )
        }
    }

    companion object {
        const val INSTALL_RESULT = "top.ashark.feedwise.INSTALL_RESULT"
    }
}
