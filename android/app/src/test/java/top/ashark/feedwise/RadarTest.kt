package top.ashark.feedwise

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import top.ashark.feedwise.data.ApiClient
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.reading.DeepLink
import top.ashark.feedwise.reading.Overlay
import top.ashark.feedwise.reading.Page
import top.ashark.feedwise.ui.RadarModel

@RunWith(RobolectricTestRunner::class)
class RadarTest {
    private val batch = "12345678-1234-4321-a321-123456789abc"
    private val requests = mutableListOf<String>()
    private fun card(key: String, opened: Boolean = false) =
        """{"key":"$key","title":"新闻","topic":"兴趣","reason":"热度","opened":$opened,"reduced":false,"rising":true,"reports":[]}"""
    private var cards = card("one")
    private val api = ApiClient(OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val body = Buffer().also { request.body?.writeTo(it) }.readUtf8()
        requests += "${request.method} ${request.url.encodedPath} ${request.url.query ?: body}"
        val data = if (request.method == "GET") """{"cards":[$cards],"recommendations":[]}""" else "null"
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("")
            .body("""{"success":true,"data":$data}""".toResponseBody()).build()
    }.build(), { "https://feedwise.test" }, { "test-token" })

    @Test
    fun `batch intent replaces previous navigation`() = runApp {
        workspace.open(DeepLink.Hot("news", "https://example.com"))
        workspace.open(DeepLink.HotPush)
        workspace.open(DeepLink.Radar(batch))
        assertEquals(Page.Hot, workspace.selection)
        assertNull(workspace.pendingHot)
        assertEquals(batch, (workspace.overlays.single() as Overlay.Radar).batch)
    }

    @Test
    fun `market notification replaces previous notification and leaves no pending asset after leaving`() = runApp {
        workspace.open(DeepLink.Radar(batch))
        val link = DeepLink.Market("btc")
        workspace.open(link)
        assertEquals(Page.Market, workspace.selection)
        assertTrue(workspace.overlays.isEmpty())
        assertEquals(link, workspace.pendingMarket)
        workspace.select(Page.Hot)
        assertNull(workspace.pendingMarket)
    }

    @Test
    fun `single notification opens precisely its card and records the read once`() = runBlocking {
        val model = RadarModel(api, batch)
        model.refresh()
        assertEquals("one", model.expanded)
        assertTrue(model.feed!!.cards.single().opened)
        cards = card("one", true)
        model.refresh()
        assertEquals(listOf("GET /api/radar batch=$batch", "POST /api/radar {\"key\":\"one\",\"action\":\"open\"}", "GET /api/radar batch=$batch"), requests)
    }

    @Test
    fun `digest only marks selected item and foreground reload picks up remote reads`() = runBlocking {
        cards += ",${card("two")}"
        val model = RadarModel(api, batch)
        model.refresh()
        assertNull(model.expanded)
        assertFalse(model.feed!!.cards.any { it.opened })
        model.toggle(model.feed!!.cards.last())
        assertEquals(listOf(false, true), model.feed!!.cards.map { it.opened })
        cards = "${card("one", true)},${card("two", true)}"
        model.refresh()
        assertTrue(model.feed!!.cards.all { it.opened })
        model.feedback(model.feed!!.cards.first(), "dismiss")
        assertEquals("two", model.feed!!.cards.single().key)
    }

    @Test
    fun `not interested and restore affect all cards on that topic only`() = runBlocking {
        cards += ",${card("two")},${card("three").replace("兴趣", "其他")}"
        val model = RadarModel(api, null)
        model.refresh()
        model.feedback(model.feed!!.cards.first(), "reduce")
        assertEquals(listOf(true, true, false), model.feed!!.cards.map { it.reduced })
        model.feedback(model.feed!!.cards[1], "restore")
        assertFalse(model.feed!!.cards.any { it.reduced })
    }

    @Test
    fun `duplicate deliveries survive preference reload per account`() {
        val context = ApplicationProvider.getApplicationContext<Application>()
        assertTrue(Preferences(context).recordRadarNotification("one", batch))
        assertFalse(Preferences(context).recordRadarNotification("one", batch))
        assertTrue(Preferences(context).recordRadarNotification("two", batch))
    }
}
