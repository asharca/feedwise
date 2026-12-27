package top.ashark.feedwise

import androidx.core.net.toUri
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import top.ashark.feedwise.data.Preferences
import top.ashark.feedwise.data.ReaderStyle
import top.ashark.feedwise.reading.DeepLink
import top.ashark.feedwise.reading.ReadProgress
import top.ashark.feedwise.reading.ReaderColors
import top.ashark.feedwise.reading.ReaderDocument
import top.ashark.feedwise.reading.ReaderHtml
import top.ashark.feedwise.system.SpeechPlayer

@RunWith(RobolectricTestRunner::class)
class PoliciesTest {
    @Test
    fun `progress is clamped and resumes only midway`() {
        assertEquals(0.0, ReadProgress.normalize(Double.NaN), 0.0)
        assertEquals(1.0, ReadProgress.normalize(1.8), 0.0)
        assertEquals(0.95, ReadProgress.normalize(0.95f.toDouble()), 0.0)
        assertEquals(0.01, ReadProgress.resumeFrom(0.01f.toDouble()), 0.0)
        assertEquals(0.0, ReadProgress.resumeFrom(0.95f.toDouble()), 0.0)
        assertEquals(94, ReadProgress.percent(0.949))
        assertNull(ReadProgress.percent(0.005))
        assertNull(ReadProgress.percent(1.0))
    }

    @Test
    fun `deep links round trip and only carry web addresses`() {
        val links = listOf(
            DeepLink.Article("a b"), DeepLink.Hot("zhihu", "https://example.com/?a=1&b=2"), DeepLink.Hot(null, null),
            DeepLink.Subscribe("https://example.com/feed"), DeepLink.Reader, DeepLink.Ai, DeepLink.HotPush,
            DeepLink.Market("rtx-5090"),
        )
        for (link in links) assertEquals(link, DeepLink.parse(link.toUri()))
        assertNull(DeepLink.parse("feedwise://subscribe?url=javascript:alert(1)".toUri()))
        assertNull(DeepLink.parse("https://article/1".toUri()))
        assertNull(DeepLink.parse("feedwise://market?asset=".toUri()))
        assertEquals("https://example.com/a", DeepLink.urlInSharedText("标题 https://example.com/a，来自某应用"))
        assertNull(DeepLink.urlInSharedText("没有链接"))
    }

    @Test
    fun `radar notifications require a complete batch and preserve event URLs`() {
        val link = DeepLink.Radar("12345678-1234-4321-a321-123456789abc")
        assertEquals(link, DeepLink.parse(link.toUri()))
        assertNull(DeepLink.parse("feedwise://radar/1-2-3-4-5".toUri()))
        assertNull(DeepLink.parse("${link.toUri()}/extra".toUri()))
        val event = DeepLink.Hot(null, "https://example.com/hot/events/1?q=a+b&n=2")
        assertEquals(event, DeepLink.parse(event.toUri()))
    }

    @Test
    fun `speech is split at sentences and within the engine limit`() {
        assertEquals(listOf("标题。", "第一句！", "第二句"), SpeechPlayer.split("标题。\n第一句！第二句\n……"))
        assertTrue(SpeechPlayer.split("字".repeat(1000)).all { it.length <= 300 })
    }

    @Test
    fun `server addresses are normalized`() {
        assertEquals("https://example.com", Preferences.normalizeServerUrl(" example.com// "))
        assertEquals("http://10.0.0.2:3000", Preferences.normalizeServerUrl("http://10.0.0.2:3000/"))
    }

    @Test
    fun `the reader page escapes metadata and forbids scripts`() {
        val document = ReaderDocument("1", "<script>", "a & b", "摘要\n<b>", "<p>正文</p>", null)
        val colors = ReaderColors("#000", "#000", "#000", "#000", "#000", isDark = false)
        val html = ReaderHtml.build(document, ReaderHtml.variables(ReaderStyle(), colors))
        assertFalse("<script>" in html)
        assertTrue("script-src 'none'" in html)
        assertTrue("摘要<br>&lt;b&gt;" in html)
        assertTrue("<article><p>正文</p></article>" in html)
    }
}
