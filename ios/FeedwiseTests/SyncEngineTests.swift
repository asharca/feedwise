import SwiftData
import XCTest
@testable import Feedwise

@MainActor
final class SyncEngineTests: XCTestCase {
    override func tearDown() async throws {
        MockURLProtocol.handler = nil
        AppPreferences.resetSyncState()
    }

    func testBlankFeedNameFallsBackToTheFeedsOwnTitle() throws {
        func title(feedTitle: String) throws -> String {
            let json = """
            {"id": "s", "feedId": "f", "url": "https://example.com/rss", "title": "", "feedTitle": \(feedTitle),
             "view": "article", "unreadCount": 0, "consecutiveFailures": 0}
            """
            return CachedFeed(from: try JSONDecoder().decode(MobileFeedDTO.self, from: Data(json.utf8))).title
        }
        XCTAssertEqual(try title(feedTitle: "\"GitHub Trending\""), "GitHub Trending")
        XCTAssertEqual(try title(feedTitle: "null"), "https://example.com/rss")
    }

    func testDeltaSyncAndOfflineMutationQueue() async throws {
        AppPreferences.resetSyncState()
        let container = try TestServer.makeContainer()
        let context = container.mainContext
        let engine = SyncEngine(apiClient: TestServer.makeClient(), modelContext: context)

        let now = Date()
        let syncResponse = MobileSyncResponse(
            serverTime: now,
            hasMore: false,
            nextSeq: 10,
            folders: [MobileFolderDTO(id: "f1", name: "News", parentId: nil, position: 0)],
            feeds: [
                MobileFeedDTO(
                    id: "sub1",
                    feedId: "feed1",
                    url: "https://example.com/rss",
                    title: "Example",
                    feedTitle: "Example",
                    siteUrl: nil,
                    iconUrl: nil,
                    signedIconUrl: nil,
                    folderId: "f1",
                    position: 0,
                    view: "article",
                    fetchFullText: false,
                    unreadCount: 1,
                    lastFetchedAt: now,
                    lastFetchError: nil,
                    errorCode: nil,
                    consecutiveFailures: 0
                )
            ],
            tags: [],
            articles: [
                MobileArticleDTO(
                    seq: 10,
                    id: "a1",
                    feedId: "feed1",
                    feedTitle: "Example",
                    url: "https://example.com/a1",
                    title: "Article 1",
                    author: nil,
                    summary: "Sum",
                    aiSummary: nil,
                    importance: nil,
                    imageUrl: nil,
                    signedImageUrl: nil,
                    view: "article",
                    publishedAt: now,
                    createdAt: now,
                    fullContentStatus: nil,
                    isRead: false,
                    isStarred: false,
                    readProgress: 0
                )
            ],
            stateChanges: []
        )

        engine.applySyncResponse(syncResponse, replaceFeeds: true)

        let articles = try context.fetch(FetchDescriptor<CachedArticle>())
        XCTAssertEqual(articles.count, 1)
        let article = try XCTUnwrap(articles.first)

        // Simulate offline failure on pushMutations so mutation stays queued
        MockURLProtocol.handler = { req in
            let url = req.url!
            if url.path == "/api/mobile/mutations" {
                let res = HTTPURLResponse(url: url, statusCode: 500, httpVersion: nil, headerFields: nil)!
                return (res, Data(#"{"success":false,"error":"offline"}"#.utf8))
            }
            let res = HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!
            return (res, Data())
        }

        engine.updateArticleState(article, isRead: true, isStarred: true)
        try await Task.sleep(nanoseconds: 150_000_000)

        XCTAssertEqual(article.isRead, true)
        XCTAssertEqual(article.isStarred, true)
        let queued = try context.fetch(FetchDescriptor<PendingMutation>())
        XCTAssertEqual(queued.count, 1)

        // Apply stale remote stateChange; pending local mutation must protect it
        let staleDelta = MobileSyncResponse(
            serverTime: now,
            hasMore: false,
            nextSeq: 10,
            folders: [],
            feeds: [],
            tags: [],
            articles: [],
            stateChanges: [
                MobileStateChangeDTO(
                    articleId: "a1",
                    isRead: false,
                    isStarred: false,
                    readProgress: 0,
                    isHidden: false,
                    readAt: nil,
                    updatedAt: now
                )
            ]
        )
        engine.applySyncResponse(staleDelta, replaceFeeds: false)
        XCTAssertEqual(article.isRead, true)
        XCTAssertEqual(article.isStarred, true)

        // Now server accepts mutation batch; queue must clear
        MockURLProtocol.handler = { req in
            let url = req.url!
            let res = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            let payload = """
            {"success":true,"data":{"applied":1,"skipped":0,"serverTime":"2026-12-21T00:15:00.000Z"}}
            """.data(using: .utf8)!
            return (res, payload)
        }
        await engine.flushMutations()
        let remaining = try context.fetch(FetchDescriptor<PendingMutation>())
        XCTAssertEqual(remaining.count, 0)
        XCTAssertFalse(engine.hasPendingMutation(for: "a1"))

        // Read progress mutation queues and exposes pending state until flushed
        MockURLProtocol.handler = { req in
            let url = req.url!
            let res = HTTPURLResponse(url: url, statusCode: 500, httpVersion: nil, headerFields: nil)!
            return (res, Data(#"{"success":false,"error":"offline"}"#.utf8))
        }
        engine.updateArticleState(article, readProgress: 0.42)
        try await Task.sleep(nanoseconds: 150_000_000)

        XCTAssertEqual(article.readProgress, 0.42)
        XCTAssertTrue(engine.hasPendingMutation(for: "a1"))
        let progressQueued = try context.fetch(FetchDescriptor<PendingMutation>())
        XCTAssertEqual(progressQueued.first?.readProgress, 0.42)
    }

    func testMarkAllReadInAViewNeverTouchesOtherFeeds() async throws {
        let container = try TestServer.makeContainer()
        let server = TestServer(feeds: ["news": "article", "photos": "picture"])
        server.addArticles(3, feed: "news")
        server.addArticles(3, feed: "photos")
        let engine = SyncEngine(apiClient: TestServer.makeClient(), modelContext: container.mainContext)
        await engine.sync()

        try await engine.markAllRead(in: .view("picture"))

        XCTAssertEqual(server.markAllReadQueries, ["feedId=photos"])
        let unread = try container.mainContext.fetch(FetchDescriptor<CachedArticle>(predicate: #Predicate { !$0.isRead }))
        XCTAssertEqual(Set(unread.map(\.feedId)), ["news"])
        XCTAssertEqual(engine.totalUnreadCount, 3)
    }

    func testEditMadeWhileAPushIsInFlightIsSentAfterwards() async throws {
        let container = try TestServer.makeContainer()
        let server = TestServer(feeds: ["news": "article"])
        server.addArticles(1, feed: "news")
        let engine = SyncEngine(apiClient: TestServer.makeClient(), modelContext: container.mainContext)
        await engine.sync()
        let article = try XCTUnwrap(try container.mainContext.fetch(FetchDescriptor<CachedArticle>()).first)

        server.mutationDelay = 0.2
        engine.updateArticleState(article, isRead: true)
        try await Task.sleep(for: .milliseconds(60))
        engine.updateArticleState(article, isStarred: true)
        await engine.flushMutations()

        XCTAssertEqual(server.mutations.count, 2)
        XCTAssertNil(server.mutations.first?["isStarred"])
        XCTAssertEqual(server.mutations.last?["isStarred"] as? Bool, true)
        // The server ignores anything stamped before the row it already holds.
        let stamps = server.mutations.compactMap { ($0["clientUpdatedAt"] as? String).flatMap(FeedwiseDateDecoder.parse) }
        XCTAssertGreaterThan(stamps[1], server.firstMutationStoredAt!)
        XCTAssertFalse(engine.hasPendingMutation(for: article.id))
    }

    func testSyncFetchesEveryPageOfNewArticles() async throws {
        let container = try TestServer.makeContainer()
        let server = TestServer(feeds: ["news": "article"])
        server.addArticles(2, feed: "news")
        let engine = SyncEngine(apiClient: TestServer.makeClient(), modelContext: container.mainContext)
        await engine.sync()

        server.addArticles(450, feed: "news")
        await engine.sync()

        XCTAssertNil(engine.lastError)
        XCTAssertEqual(try container.mainContext.fetchCount(FetchDescriptor<CachedArticle>()), 452)
    }

    func testNewSubscriptionBringsItsBacklogAndUnsubscribingHidesIt() async throws {
        let container = try TestServer.makeContainer()
        let server = TestServer(feeds: ["news": "article"])
        // Ingested for another account first, so its sequence numbers are already behind our cursor.
        server.addArticles(4, feed: "shared")
        server.addArticles(2, feed: "news")
        let engine = SyncEngine(apiClient: TestServer.makeClient(), modelContext: container.mainContext)
        await engine.sync()
        let shared = FetchDescriptor<CachedArticle>(predicate: #Predicate { $0.feedId == "shared" && !$0.isHidden })
        XCTAssertEqual(try container.mainContext.fetchCount(shared), 0)

        server.feeds["shared"] = "article"
        await engine.sync()
        XCTAssertEqual(try container.mainContext.fetchCount(shared), 4)

        server.feeds["shared"] = nil
        await engine.sync()
        XCTAssertEqual(try container.mainContext.fetchCount(shared), 0)
    }
}
