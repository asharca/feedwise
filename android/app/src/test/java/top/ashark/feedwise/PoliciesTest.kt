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
import top.ashark.feedwise.system.Keyword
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
        )
        for (link in links) assertEquals(link, DeepLink.parse(link.toUri()))
        assertNull(DeepLink.parse("feedwise://subscribe?url=javascript:alert(1)".toUri()))
        assertNull(DeepLink.parse("https://article/1".toUri()))
        assertEquals("https://example.com/a", DeepLink.urlInSharedText("标题 https://example.com/a，来自某应用"))
        assertNull(DeepLink.urlInSharedText("没有链接"))
    }

    @Test
    fun `short Latin keywords match whole words only`() {
        for (text in listOf("AI 大模型", "谈谈AI的未来", "two AIs met", "Open AI!")) assertTrue(text, Keyword("ai").isIn(text))
        for (text in listOf("he said so", "Ukraine", "Eastwood")) assertFalse(text, Keyword("AI").isIn(text))
        assertTrue(Keyword("RTX").isIn("RTX5090 发布"))
        assertTrue(Keyword("open").isIn("OpenAI"))
        assertTrue(Keyword("模型").isIn("大模型"))
        assertTrue(Keyword("C++").isIn("学习 c++ 26"))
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
