import SwiftData
import XCTest
@testable import Feedwise

@MainActor
final class WorkspaceTests: XCTestCase {
    private var container: ModelContainer!
    private var server: TestServer!
    private var workspace: ReadingWorkspace!

    override func setUp() async throws {
        container = try TestServer.makeContainer()
        server = TestServer(feeds: ["news": "article", "photos": "picture"])
        let client = TestServer.makeClient()
        workspace = ReadingWorkspace(
            apiClient: client,
            syncEngine: SyncEngine(apiClient: client, modelContext: container.mainContext),
            modelContext: container.mainContext
        )
        workspace.setUnreadOnly(false)
    }

    override func tearDown() async throws {
        // Or they would reach the next test's server.
        await workspace.syncEngine.flushMutations()
        MockURLProtocol.handler = nil
        AppPreferences.resetSyncState()
    }

    private var listed: [Int] { workspace.timeline.articles.map(\.id).compactMap { Int($0.dropFirst()) } }

    func testReadArticlesKeepTheirPlaceInTheUnreadList() async throws {
        server.addArticles(5, feed: "news")
        await workspace.syncEngine.sync()
        XCTAssertEqual(listed, [5, 4, 3, 2, 1])

        workspace.selectArticle(id: "a4")
        await workspace.syncEngine.sync()
        XCTAssertEqual(listed, [5, 4, 3, 2, 1])

        workspace.selectNeighbor(offset: 1)
        XCTAssertEqual(workspace.selectedArticleId, "a3")
        workspace.selectNeighbor(offset: -1)
        workspace.selectNeighbor(offset: -1)
        XCTAssertEqual(workspace.selectedArticleId, "a5")

        // An explicit refresh clears out what was read, except the article still open.
        await workspace.refresh()
        XCTAssertEqual(listed, [5, 2, 1])
    }

    func testLeavingUnreadShowsReadArticlesAgain() async throws {
        server.addArticles(3, feed: "news")
        await workspace.syncEngine.sync()
        workspace.selectArticle(id: "a3")
        workspace.select(.reader(.all))
        XCTAssertEqual(listed, [3, 2, 1])
        workspace.select(.reader(.unread))
        XCTAssertEqual(listed, [2, 1])
    }

    func testOlderArticlesPageInWithoutGaps() async throws {
        server.addArticles(400, feed: "news")
        await workspace.syncEngine.sync()
        workspace.select(.reader(.all))
        XCTAssertEqual(listed.count, 150)

        await workspace.timeline.loadMore()
        XCTAssertEqual(listed, Array((201...400).reversed()))
        while workspace.timeline.canLoadMore { await workspace.timeline.loadMore() }
        XCTAssertEqual(listed, Array((1...400).reversed()))
    }

    func testArticleCachedOutOfRangeStaysOutOfTheListUntilPagedIn() async throws {
        server.addArticles(400, feed: "news")
        await workspace.syncEngine.sync()
        workspace.select(.reader(.all))
        _ = try await workspace.syncEngine.article(id: "a7")
        workspace.timeline.cacheDidUpdate()
        XCTAssertEqual(listed.last, 251)
    }

    func testNextUnreadSkipsReadPagesOlderAndWraps() async throws {
        server.addArticles(1, feed: "news")
        server.addArticles(200, feed: "photos")
        await workspace.syncEngine.sync()
        workspace.select(.reader(.feed("news", "news")))
        XCTAssertEqual(listed, [])

        await workspace.selectNextUnread()
        XCTAssertEqual(workspace.selectedArticleId, "a1")

        workspace.select(.reader(.view("picture")))
        workspace.selectArticle(id: "a199")
        workspace.toggleFinished(workspace.timeline.articles[3])
        await workspace.selectNextUnread()
        XCTAssertEqual(workspace.selectedArticleId, "a197")
    }

    func testOtherPagesLeaveTheListAndArticleInPlace() async throws {
        server.addArticles(3, feed: "news")
        await workspace.syncEngine.sync()
        workspace.selectArticle(id: "a2")
        workspace.select(.hot)
        XCTAssertNil(workspace.markAllReadScope)
        workspace.select(.reader(.unread))
        XCTAssertEqual(workspace.selectedArticleId, "a2")
        XCTAssertEqual(listed, [3, 2, 1])
    }

    func testEnteringTheSameListAgainClearsOutReadArticles() async throws {
        server.addArticles(3, feed: "news")
        await workspace.syncEngine.sync()
        workspace.enter(.reader(.unread))
        workspace.selectArticle(id: "a2")
        workspace.closeArticle()
        XCTAssertEqual(listed, [3, 2, 1])
        workspace.enter(.reader(.unread))
        XCTAssertEqual(listed, [3, 1])
    }

    func testClosingACitedArticleReturnsToWhereItWasCited() async throws {
        server.addArticles(3, feed: "news")
        await workspace.syncEngine.sync()
        workspace.select(.ai)
        workspace.openArticle(id: "a1")
        for _ in 0..<100 where workspace.selectedArticleId == nil { try await Task.sleep(for: .milliseconds(10)) }
        XCTAssertEqual(workspace.selection, .reader(.unread))
        XCTAssertEqual(workspace.selectedArticleId, "a1")
        workspace.closeArticle()
        XCTAssertEqual(workspace.selection, .ai)

        // From then on the list behaves as usual.
        workspace.select(.reader(.unread))
        workspace.selectArticle(id: "a3")
        workspace.closeArticle()
        XCTAssertEqual(workspace.selection, .reader(.unread))
    }

    func testReopeningAnArticleMarksItReadAgain() async throws {
        server.addArticles(1, feed: "news")
        await workspace.syncEngine.sync()
        workspace.selectArticle(id: "a1")
        workspace.closeArticle()
        let article = workspace.timeline.articles[0]
        workspace.reader.setFinished(article, to: false)
        XCTAssertFalse(article.isRead)
        workspace.selectArticle(id: "a1")
        XCTAssertTrue(article.isRead)
        XCTAssertEqual(article.readProgress, 0)
    }

    func testCompletionOverridesPendingScrollAndOpeningAloneNeverFinishes() async throws {
        server.addArticles(1, feed: "news")
        await workspace.syncEngine.sync()
        let article = try XCTUnwrap(workspace.timeline.articles.first)
        article.readProgress = 0.42
        workspace.selectArticle(id: article.id)
        XCTAssertTrue(article.isRead)
        XCTAssertEqual(article.readProgress, 0.42)
        workspace.reader.didScroll(to: 0.65)
        workspace.toggleFinished(article)
        workspace.reader.flushProgress()
        XCTAssertTrue(article.isRead)
        XCTAssertEqual(article.readProgress, 1)
        XCTAssertEqual(workspace.reader.progress, 1)
        XCTAssertEqual(workspace.syncEngine.totalUnreadCount, 0)

        await workspace.syncEngine.flushMutations()
        XCTAssertEqual(server.mutations.last?["isRead"] as? Bool, true)
        XCTAssertEqual(server.mutations.last?["readProgress"] as? Double, 1)
        workspace.toggleFinished(article)
        workspace.closeArticle()
        XCTAssertFalse(article.isRead)
        XCTAssertEqual(article.readProgress, 0)
        XCTAssertEqual(workspace.reader.progress, 0)
        XCTAssertEqual(workspace.syncEngine.totalUnreadCount, 1)
        await workspace.syncEngine.flushMutations()
        XCTAssertEqual(server.mutations.last?["isRead"] as? Bool, false)
        XCTAssertEqual(server.mutations.last?["readProgress"] as? Double, 0)
    }

    func testMarkUnfinishedPreservesCurrentPositionAndListEditsLeaveReaderAlone() async throws {
        server.addArticles(2, feed: "news")
        await workspace.syncEngine.sync()
        let current = workspace.timeline.articles[0]
        let other = workspace.timeline.articles[1]
        workspace.selectArticle(id: current.id)
        workspace.reader.didScroll(to: 0.63)
        workspace.toggleFinished(other)
        XCTAssertEqual(other.readProgress, 1)
        XCTAssertEqual(workspace.reader.progress, 0.63)
        workspace.reader.setFinished(current, to: false)
        workspace.closeArticle()
        XCTAssertFalse(current.isRead)
        XCTAssertEqual(current.readProgress, 0.63)
        await workspace.syncEngine.flushMutations()
        let sent = try XCTUnwrap(server.mutations.last { $0["articleId"] as? String == current.id })
        XCTAssertEqual(sent["isRead"] as? Bool, false)
        XCTAssertEqual(sent["readProgress"] as? Double, 0.63)
    }

    func testReopeningBeforeSyncSendsProgressResetBeforeAutomaticRead() async throws {
        server.addArticles(1, feed: "news")
        await workspace.syncEngine.sync()
        let article = try XCTUnwrap(workspace.timeline.articles.first)
        article.readProgress = Double(Float(0.95))
        workspace.toggleFinished(article)
        XCTAssertFalse(article.isRead)
        XCTAssertEqual(article.readProgress, 0)
        workspace.selectArticle(id: article.id)
        XCTAssertTrue(article.isRead)
        await workspace.syncEngine.flushMutations()
        XCTAssertEqual(server.mutations.compactMap { $0["isRead"] as? Bool }, [false, true])
        XCTAssertEqual(server.mutations.first?["readProgress"] as? Double, 0)
        XCTAssertNil(server.mutations.last?["readProgress"])
    }

    func testClearingTheCacheReleasesEveryArticle() async throws {
        server.addArticles(3, feed: "news")
        await workspace.syncEngine.sync()
        workspace.selectArticle(id: "a3")
        workspace.syncEngine.clearLocalCache()
        XCTAssertNil(workspace.reader.article)
        XCTAssertNil(workspace.selectedArticleId)
        XCTAssertTrue(workspace.timeline.groups.isEmpty)
        await workspace.syncEngine.sync()
        XCTAssertEqual(listed.count, 3)
    }
}
