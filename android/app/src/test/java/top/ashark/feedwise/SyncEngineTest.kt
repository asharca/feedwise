package top.ashark.feedwise

import java.time.Instant
import kotlinx.coroutines.delay
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import top.ashark.feedwise.reading.FeedDestination

@RunWith(RobolectricTestRunner::class)
class SyncEngineTest {
    private suspend fun TestApp.cached() = dao.articlesSince(Instant.EPOCH)

    @Test
    fun `an offline edit survives syncing and is sent later`() = runApp("news" to "article") {
        server.addArticles(2, "news")
        syncEngine.sync()
        server.isOffline = true
        syncEngine.updateArticleState(dao.article("a1")!!, isRead = true, readProgress = 0.42)
        waitFor("the edit to be queued") { dao.pending("a1") != null }
        syncEngine.sync()
        assertNotNull(syncEngine.lastError)
        assertTrue(dao.article("a1")!!.isRead)
        assertEquals(1, dao.feeds().single().unreadCount)

        server.isOffline = false
        syncEngine.sync()
        assertNull(syncEngine.lastError)
        assertNull(dao.pending("a1"))
        assertEquals(1, server.mutations.size)
        assertEquals(0.42, dao.article("a1")!!.readProgress, 0.0)
    }

    @Test
    fun `reopening offline sends the manual reset before marking read again`() = runApp("news" to "article") {
        server.addArticles(1, "news")
        syncEngine.sync()
        server.isOffline = true
        syncEngine.updateArticleState(dao.article("a1")!!, isRead = false, readProgress = 0.0)
        waitFor("reset queued") { dao.pending("a1")?.isRead == false }
        syncEngine.updateArticleState(dao.article("a1")!!, isRead = true)
        waitFor("reopened locally") { dao.article("a1")!!.isRead }
        server.isOffline = false
        syncEngine.flushMutations()
        assertEquals(listOf(false, true), server.mutations.map { it["isRead"]!!.jsonPrimitive.boolean })
        assertEquals("0.0", server.mutations.first()["readProgress"]!!.jsonPrimitive.content)
        assertNull(server.mutations.last()["readProgress"])
        assertNull(dao.pending("a1"))
    }
    @Test
    fun `marking a view read never touches other feeds`() = runApp("news" to "article", "photos" to "picture") {
        server.addArticles(3, "news")
        server.addArticles(3, "photos")
        syncEngine.sync()
        syncEngine.markAllRead(FeedDestination.View("picture"))
        assertEquals(listOf("feedId=photos"), server.markAllReadQueries)
        assertEquals(setOf("news"), cached().filter { !it.isRead }.map { it.feedId }.toSet())
        assertEquals(3, dao.feeds().sumOf { it.unreadCount })
    }

    @Test
    fun `an edit made while a push is in flight is sent afterwards`() = runApp("news" to "article") {
        server.addArticles(1, "news")
        syncEngine.sync()
        val article = dao.article("a1")!!
        server.mutationDelay = 200
        syncEngine.updateArticleState(article, isRead = true)
        delay(80)
        syncEngine.updateArticleState(article, isStarred = true)
        waitFor("the queue to drain") { dao.pendingIds().isEmpty() }

        assertEquals(2, server.mutations.size)
        assertNull(server.mutations.first()["isStarred"])
        assertTrue(server.mutations.last()["isStarred"]!!.jsonPrimitive.boolean)
        // The server ignores anything stamped before the row it already holds.
        val stamp = Instant.parse(server.mutations.last()["clientUpdatedAt"]!!.jsonPrimitive.content)
        assertFalse(stamp.isBefore(server.firstMutationStoredAt!!.minusMillis(5)))
    }

    @Test
    fun `sync fetches every page of new articles`() = runApp("news" to "article") {
        server.addArticles(2, "news")
        syncEngine.sync()
        server.addArticles(450, "news")
        syncEngine.sync()
        assertNull(syncEngine.lastError)
        assertEquals(452, cached().size)
    }

    @Test
    fun `a long absence starts over from the newest articles`() = runApp("news" to "article") {
        server.addArticles(2, "news")
        syncEngine.sync()
        server.addArticles(1500, "news")
        syncEngine.sync()
        assertNull(syncEngine.lastError)
        assertEquals("a1502", cached().first().id)
        assertEquals(dao.article("a1353")!!.sortDate, preferences.articleHorizon)
    }

    @Test
    fun `a new subscription brings its backlog and unsubscribing hides it`() = runApp("news" to "article") {
        // Ingested for another account first, so its sequence numbers are already behind our cursor.
        server.addArticles(4, "shared")
        server.addArticles(2, "news")
        syncEngine.sync()
        assertEquals(0, cached().count { it.feedId == "shared" })
        server.feeds += "shared" to "article"
        syncEngine.sync()
        assertEquals(4, cached().count { it.feedId == "shared" })
        server.feeds -= "shared"
        syncEngine.sync()
        assertEquals(0, cached().count { it.feedId == "shared" })
    }
}
