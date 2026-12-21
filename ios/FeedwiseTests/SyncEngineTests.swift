import SwiftData
import XCTest
@testable import Feedwise

private final class MockURLProtocol: URLProtocol {
    static var handler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let handler = Self.handler else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

@MainActor
final class SyncEngineTests: XCTestCase {
    private func makeContainer() throws -> ModelContainer {
        let schema = Schema([CachedFolder.self, CachedFeed.self, CachedArticle.self, PendingMutation.self])
        let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
        return try ModelContainer(for: schema, configurations: [config])
    }

    private func makeSession() -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        return URLSession(configuration: config)
    }

    func testDeltaSyncAndOfflineMutationQueue() async throws {
        AppPreferences.resetSyncState()
        defer {
            MockURLProtocol.handler = nil
            AppPreferences.resetSyncState()
        }

        let container = try makeContainer()
        let context = container.mainContext
        let api = APIClient(
            session: makeSession(),
            baseURLProvider: { "https://feedwise.test" },
            tokenProvider: { "test-token" }
        )
        let engine = SyncEngine(apiClient: api, modelContext: context)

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
}
