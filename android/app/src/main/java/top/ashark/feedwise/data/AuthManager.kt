package top.ashark.feedwise.data

import android.net.Uri
import android.util.Base64
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.security.MessageDigest
import java.security.SecureRandom

class AuthManager(
    private val api: ApiClient,
    private val preferences: Preferences,
    private val tokens: TokenStore,
    /** Called before another account's data can mix with what is cached for the last one. */
    private val onAccountChanged: suspend () -> Unit,
) {
    /** Known from the last session, so the app opens offline without asking the server. */
    var user by mutableStateOf(preferences.currentUser.takeIf { tokens.token != null })
        private set
    var isBusy by mutableStateOf(false)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set

    suspend fun signIn(serverUrl: String, email: String, password: String) {
        if (serverUrl.isBlank() || email.isBlank() || password.isEmpty()) {
            errorMessage = "请填写服务器地址、邮箱和密码"
            return
        }
        attempt { finish(serverUrl, api.signIn(serverUrl, email.trim(), password)) }
    }

    /** The address to open in a browser, or null when the server address makes no sense. */
    fun beginBrowserSignIn(serverUrl: String): String? {
        val random = ByteArray(32).also(SecureRandom()::nextBytes)
        val verifier = base64Url(random)
        val challenge = base64Url(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        return try {
            errorMessage = null
            api.browserLoginUrl(serverUrl, challenge).also {
                preferences.pendingLogin = PendingLogin(Preferences.normalizeServerUrl(serverUrl), verifier)
            }
        } catch (e: ApiException) {
            errorMessage = e.message
            null
        }
    }

    suspend fun finishBrowserSignIn(callback: Uri) {
        // Without a sign-in of our own under way, the code may be someone else's account.
        val pending = preferences.pendingLogin ?: return
        preferences.pendingLogin = null
        val code = callback.getQueryParameter("code")
        if (code == null) {
            errorMessage = "服务端版本过旧，不支持 Android 浏览器登录，请使用邮箱和密码登录"
            return
        }
        attempt { finish(pending.serverUrl, api.exchangeLoginCode(pending.serverUrl, code, pending.codeVerifier)) }
    }

    private suspend fun finish(serverUrl: String, token: String) {
        preferences.serverUrl = serverUrl
        tokens.token = token
        try {
            val account = api.me().user
            if (preferences.currentUser?.id.let { it != null && it != account.id }) onAccountChanged()
            preferences.currentUser = account
            user = account
        } catch (e: ApiException) {
            tokens.token = null
            throw e
        }
    }

    /**
     * Notice a session that ended elsewhere. The account stays on record: signing in to it again
     * finds the cache and the unsent edits as they were.
     */
    suspend fun verifySession() {
        try {
            val account = api.me().user
            preferences.currentUser = account
            user = account
        } catch (e: UnauthorizedException) {
            tokens.token = null
            user = null
            errorMessage = e.message
        } catch (_: ApiException) {
            // Offline: keep going with what is cached.
        }
    }

    private suspend fun attempt(action: suspend () -> Unit) {
        if (isBusy) return
        isBusy = true
        errorMessage = null
        try {
            action()
        } catch (e: ApiException) {
            errorMessage = e.message
        } finally {
            isBusy = false
        }
    }

    fun signOut() {
        tokens.token = null
        preferences.currentUser = null
        user = null
        errorMessage = null
    }

    private fun base64Url(bytes: ByteArray) =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
}
