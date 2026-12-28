package top.ashark.feedwise

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import top.ashark.feedwise.data.HighlightRequest
import top.ashark.feedwise.reading.FeedDestination
import top.ashark.feedwise.reading.Page

@RunWith(RobolectricTestRunner::class)
class WorkspaceTest {
    private val unread = Page.Reader(FeedDestination.Unread)
    private val all = Page.Reader(FeedDestination.All)

    private fun runWorkspace(test: suspend TestApp.() -> Unit) = runApp("news" to "article", "photos" to "picture") {
        workspace
        test()
    }

    @Test
    fun `read articles keep their place in the unread list until a refresh`() = runWorkspace {
        server.addArticles(5, "news")
        syncEngine.sync()
        waitForList(5, 4, 3, 2, 1)
        workspace.selectArticle("a4")
        syncEngine.sync()
        waitForList(5, 4, 3, 2, 1)
        assertTrue(workspace.timeline.articles[1].isRead)
        workspace.selectArticle("a5")
        // An explicit refresh clears out what was read, except the article still open.
        workspace.refresh()
        waitForList(5, 3, 2, 1)
    }

    @Test
    fun `leaving the unread list shows read articles again`() = runWorkspace {
        server.addArticles(3, "news")
        syncEngine.sync()
        waitForList(3, 2, 1)
        workspace.selectArticle("a3")
        workspace.select(all)
        waitForList(3, 2, 1)
        workspace.select(unread)
        waitForList(2, 1)
    }

    @Test
    fun `older articles page in without gaps`() = runWorkspace {
        server.addArticles(400, "news")
        syncEngine.sync()
        workspace.select(all)
        waitFor("the cached page") { listed.size == 150 }
        workspace.timeline.loadMore()
        assertEquals((400 downTo 201).toList(), listed)
        while (workspace.timeline.canLoadMore) workspace.timeline.loadMore()
        assertEquals((400 downTo 1).toList(), listed)
    }

    @Test
    fun `an article cached out of range stays out of the list until paged in`() = runWorkspace {
        server.addArticles(400, "news")
        syncEngine.sync()
        workspace.select(all)
        waitFor("the cached page") { listed.size == 150 }
        syncEngine.article("a7")
        workspace.timeline.cacheDidUpdate()
        syncEngine.read { }
        assertEquals(251, listed.last())
    }

    @Test
    fun `next unread skips read articles and pages in older ones`() = runWorkspace {
        server.addArticles(1, "news")
        server.addArticles(200, "photos")
        syncEngine.sync()
        workspace.select(Page.Reader(FeedDestination.Feed("news", "news")))
        waitFor("an empty list") { workspace.timeline.isReady }
        assertEquals(emptyList<Int>(), listed)
        workspace.selectNextUnread()
        assertEquals("a1", workspace.selectedArticleId)

        workspace.select(Page.Reader(FeedDestination.View("picture")))
        waitFor("photos") { listed.firstOrNull() == 201 }
        workspace.selectArticle("a199")
        workspace.toggleFinished(workspace.timeline.articles[3])
        workspace.selectNextUnread()
        assertEquals("a197", workspace.selectedArticleId)
    }

    @Test
    fun `other pages leave the list and article in place`() = runWorkspace {
        server.addArticles(3, "news")
        syncEngine.sync()
        waitForList(3, 2, 1)
        workspace.selectArticle("a2")
        workspace.select(Page.Hot)
        assertNull(workspace.markAllReadScope)
        workspace.select(unread)
        assertEquals("a2", workspace.selectedArticleId)
        assertEquals(listOf(3, 2, 1), listed)
    }

    @Test
    fun `entering the same list again clears out read articles`() = runWorkspace {
        server.addArticles(3, "news")
        syncEngine.sync()
        waitForList(3, 2, 1)
        workspace.enter(unread)
        workspace.selectArticle("a2")
        workspace.closeArticle()
        assertEquals(listOf(3, 2, 1), listed)
        workspace.enter(unread)
        waitForList(3, 1)
    }

    @Test
    fun `closing a cited article returns to where it was cited`() = runWorkspace {
        server.addArticles(3, "news")
        syncEngine.sync()
        waitForList(3, 2, 1)
        workspace.select(Page.Ai)
        workspace.openArticle("a1")
        waitFor("the article") { workspace.selectedArticleId == "a1" }
        assertEquals(unread, workspace.selection)
        workspace.closeArticle()
        assertEquals(Page.Ai, workspace.selection)
        // From then on the list behaves as usual.
        workspace.select(unread)
        workspace.selectArticle("a3")
        workspace.closeArticle()
        assertEquals(unread, workspace.selection)
    }

    @Test
    fun `reopening an article marks it read again`() = runWorkspace {
        server.addArticles(1, "news")
        syncEngine.sync()
        waitForList(1)
        workspace.selectArticle("a1")
        workspace.closeArticle()
        workspace.reader.setFinished(workspace.timeline.articles[0], false)
        assertFalse(workspace.timeline.articles[0].isRead)
        workspace.selectArticle("a1")
        assertTrue(workspace.timeline.articles[0].isRead)
        waitFor("the edits to be stored") { dao.article("a1")!!.isRead && dao.pendingIds().isEmpty() }
    }

    @Test
    fun `manual completion wins over pending scroll and can be undone offline`() = runWorkspace {
        server.addArticles(1, "news")
        syncEngine.sync()
        waitForList(1)
        server.isOffline = true
        workspace.selectArticle("a1")
        val reader = workspace.reader
        assertTrue(reader.article!!.isRead)
        assertEquals(0.0, reader.article!!.readProgress, 0.0)
        reader.didScroll(0.38)
        workspace.toggleFinished(workspace.timeline.articles.single())
        assertEquals(1.0, reader.progress, 0.0)
        waitFor("queued completion") { dao.pending("a1")?.let { it.isRead == true && it.readProgress == 1.0 } == true }
        workspace.toggleFinished(reader.article!!)
        reader.flushProgress()
        assertEquals(0.0, reader.progress, 0.0)
        waitFor("queued reset") { dao.pending("a1")?.let { it.isRead == false && it.readProgress == 0.0 } == true }
        assertFalse(workspace.timeline.articles.single().isRead)
        assertEquals(0.0, dao.article("a1")!!.readProgress, 0.0)
    }

    @Test
    fun `marking unfinished keeps pending partial progress and dismisses resume`() = runWorkspace {
        server.addArticles(1, "news")
        syncEngine.sync()
        waitForList(1)
        server.isOffline = true
        val reader = workspace.reader
        workspace.selectArticle("a1")
        reader.didScroll(0.25)
        reader.close()
        workspace.selectArticle("a1")
        waitFor("resume banner") { reader.resumedPercent == 25 }
        reader.didScroll(0.62)
        reader.setFinished(reader.article!!, false)
        assertNull(reader.resumedPercent)
        waitFor("queued partial progress") { dao.pending("a1")?.let { it.isRead == false && it.readProgress == 0.62 } == true }
        assertEquals(0.62, reader.progress, 0.0)
    }

    @Test
    fun `search asks the server and ending it restores the list`() = runWorkspace {
        server.addArticles(12, "news")
        syncEngine.sync()
        workspace.enter(all)
        waitForList((12 downTo 1).toList())
        workspace.beginSearch()
        workspace.search("Article 1")
        waitForList(12, 11, 10, 1)
        workspace.endSearch()
        waitForList((12 downTo 1).toList())
    }

    @Test
    fun `reviewing a finished article does not return it to the unfinished list`() = runWorkspace {
        server.addArticles(2, "news")
        syncEngine.sync()
        waitForList(2, 1)
        val reader = workspace.reader
        workspace.selectArticle("a1")
        reader.didScroll(0.95)
        reader.didScroll(0.18)
        reader.flushProgress()
        assertEquals(0.18, reader.progress, 0.0)
        waitFor("completion saved") { dao.article("a1")?.readProgress == 1.0 }
        workspace.selectArticle("a2")
        reader.didScroll(0.69)
        reader.didScroll(0.30)
        reader.flushProgress()
        waitFor("partial progress saved") { dao.article("a2")?.readProgress == 0.30 }
        workspace.selectArticle("a1")
        assertNull(reader.resumedPercent)
    }

    @Test
    fun `passages survive reopening and removal updates both views without starring`() = runWorkspace {
        server.addArticles(2, "news")
        syncEngine.sync()
        waitForList(2, 1)
        val reader = workspace.reader
        val highlights = reader.highlights
        workspace.selectArticle("a1")
        val quote = HighlightRequest("a1", "ody", 1, "B", "")
        highlights.save(quote)
        highlights.save(quote)
        assertEquals("ody", highlights.inArticle.single().text)
        assertFalse(reader.article!!.isStarred)
        workspace.selectArticle("a2")
        waitFor("second article highlights") { !highlights.loadingArticle }
        assertTrue(highlights.inArticle.isEmpty())
        highlights.save(quote.copy(articleId = "a2"))
        highlights.save(HighlightRequest("a2", "B", 0, "", "ody"))
        workspace.closeArticle()
        workspace.enter(Page.Highlights)
        waitFor("first passages") { !highlights.loading }
        assertEquals(listOf("B", "ody"), highlights.items.map { it.text })
        highlights.load(highlights.nextCursor)
        waitFor("next passages") { !highlights.loading }
        assertEquals(listOf("a2", "a2", "a1"), highlights.items.map { it.articleId })
        val source = highlights.items.last()
        workspace.openHighlight(source)
        waitFor("source") { reader.pendingHighlight == source && !highlights.loadingArticle }
        assertEquals("a1", workspace.selectedArticleId)
        assertEquals(source, highlights.inArticle.single())
        reader.didLocate(source, found = false)
        assertEquals(source, highlights.items.last())
        workspace.deleteHighlight(source)
        waitFor("deletion") { highlights.inArticle.isEmpty() }
        assertFalse(source in highlights.items)
        workspace.closeArticle()
        assertEquals(Page.Highlights, workspace.selection)
        assertTrue(api.highlights(articleId = "a1").items.isEmpty())
    }

    @Test
    fun `clearing the cache releases every article`() = runWorkspace {
        server.addArticles(3, "news")
        syncEngine.sync()
        waitForList(3, 2, 1)
        workspace.selectArticle("a3")
        waitFor("the article to be sent") { dao.pendingIds().isEmpty() && dao.article("a3")!!.isRead }
        syncEngine.clearCache()
        assertNull(workspace.reader.article)
        assertNull(workspace.selectedArticleId)
        waitForList()
        syncEngine.sync()
        waitForList(2, 1)
    }
}
