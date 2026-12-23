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
        workspace.toggleRead(workspace.timeline.articles[3])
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
        workspace.toggleRead(article)
        XCTAssertFalse(article.isRead)
        workspace.selectArticle(id: "a1")
        XCTAssertTrue(article.isRead)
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
