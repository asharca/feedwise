package top.ashark.feedwise

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.system.AppUpdater

@RunWith(RobolectricTestRunner::class)
class AppUpdaterTest {
    private var published = 0
    private var status = 200
    private var publishedName = "1.0.0"
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val http = OkHttpClient.Builder().addInterceptor { chain ->
        val body = """{"versionCode":$published,"versionName":"$publishedName","url":"https://example.com/app.apk"}"""
        Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1)
            .code(status).message("").body(body.toResponseBody()).build()
    }.build()

    private fun updater() = AppUpdater(
        context, http, Preferences(context), CoroutineScope(Dispatchers.Unconfined),
        manifestUrl = "https://example.com/android.json", installedVersion = 5,
    )

    @Test
    fun `only a newer version is offered`() = runBlocking {
        val updater = updater()
        for (version in listOf(4, 5)) {
            published = version
            updater.check(reportsFailure = true)
            assertNull(updater.offer)
            assertEquals(AppUpdater.State.UpToDate, updater.state)
        }
        published = 6
        updater.check(reportsFailure = true)
        assertEquals(6, updater.offer?.versionCode)
    }

    @Test
    fun `a legacy install can upgrade to the shared calendar release`() = runBlocking {
        published = 20261201
        publishedName = "2026.12.1"
        val updater = updater()
        updater.check(reportsFailure = true)
        assertEquals(publishedName, updater.offer?.versionName)
    }

    @Test
    fun `a version put off stays quiet until the next one`() = runBlocking {
        published = 6
        updater().run {
            check(reportsFailure = false)
            dismiss()
        }
        val restarted = updater()
        restarted.check(reportsFailure = false)
        assertNull(restarted.offer)
        published = 7
        restarted.check(reportsFailure = false)
        assertEquals(7, restarted.offer?.versionCode)
    }

    @Test
    fun `a failed check speaks up only when asked for`() = runBlocking {
        status = 404
        val updater = updater()
        updater.check(reportsFailure = false)
        assertEquals(AppUpdater.State.Idle, updater.state)
        updater.check(reportsFailure = true)
        assertTrue(updater.state is AppUpdater.State.Failed)
    }
}
