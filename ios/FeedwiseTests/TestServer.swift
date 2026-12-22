import Foundation
import SwiftData
@testable import Feedwise

final class MockURLProtocol: URLProtocol {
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

/// A tiny in-memory Feedwise server behind `MockURLProtocol`, faithful in paging and ordering.
final class TestServer {
    struct Article {
        let seq: Int
        let feed: String
        let date: Date
        var isRead = false
        var id: String { "a\(seq)" }
    }

    /// Subscribed feed ids and their content view.
    var feeds: [String: String]
    private(set) var articles: [Article] = []
    private(set) var markAllReadQueries: [String] = []
    private(set) var mutations: [[String: Any]] = []
    private(set) var firstMutationStoredAt: Date?
    private(set) var articlePageRequests = 0
    var mutationDelay: TimeInterval = 0

    private let start = Date(timeIntervalSince1970: 1_790_000_000)

    init(feeds: [String: String]) {
        self.feeds = feeds
        AppPreferences.resetSyncState()
        MockURLProtocol.handler = { [unowned self] request in try respond(to: request) }
    }

    /// Later articles are newer, one minute apart.
    func addArticles(_ count: Int, feed: String) {
        for _ in 0..<count {
            let seq = articles.count + 1
            articles.append(Article(seq: seq, feed: feed, date: start.addingTimeInterval(Double(seq) * 60)))
        }
    }

    static func makeContainer() throws -> ModelContainer {
        let schema = Schema([CachedFolder.self, CachedFeed.self, CachedArticle.self, PendingMutation.self])
        return try ModelContainer(for: schema, configurations: [ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)])
    }

    static func makeClient() -> APIClient {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        return APIClient(
            session: URLSession(configuration: config),
            baseURLProvider: { "https://feedwise.test" },
            tokenProvider: { "test-token" }
        )
    }

    private var visible: [Article] { articles.filter { feeds[$0.feed] != nil } }

    private func json(_ article: Article) -> [String: Any] {
        [
            "seq": article.seq, "id": article.id, "feedId": article.feed, "feedTitle": article.feed,
            "title": "Article \(article.seq)", "view": feeds[article.feed] ?? "article",
            "publishedAt": FeedwiseDateDecoder.format(article.date), "createdAt": FeedwiseDateDecoder.format(article.date),
            "isRead": article.isRead, "isStarred": false, "readProgress": 0,
        ]
    }

    private func respond(to request: URLRequest) throws -> (HTTPURLResponse, Data) {
        let url = request.url!
        let query = Dictionary(
            uniqueKeysWithValues: (URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []).map { ($0.name, $0.value ?? "") }
        )
        let limit = Int(query["limit"] ?? "") ?? 50
        var data: Any = [String: Any]()
        switch url.path {
        case "/api/mobile/sync":
            let afterSeq = query["afterSeq"].flatMap(Int.init)
            let rows = afterSeq.map { seq in visible.filter { $0.seq > seq } } ?? visible.reversed()
            let page = rows.prefix(limit)
            data = [
                "serverTime": FeedwiseDateDecoder.format(Date()),
                "hasMore": rows.count > limit,
                "nextSeq": page.map(\.seq).max() ?? afterSeq ?? 0,
                "folders": [], "tags": [], "stateChanges": [],
                "feeds": feeds.map { id, view in
                    [
                        "id": "sub-\(id)", "feedId": id, "url": "https://example.com/\(id)", "title": id, "view": view,
                        "unreadCount": articles.filter { $0.feed == id && !$0.isRead }.count, "consecutiveFailures": 0,
                    ] as [String: Any]
                },
                "articles": page.map(json),
            ] as [String: Any]
        case "/api/articles":
            articlePageRequests += 1
            var rows = Array(visible.reversed())
            if let feed = query["feedId"] { rows = rows.filter { $0.feed == feed } }
            if query["unread"] == "true" { rows = rows.filter { !$0.isRead } }
            if let cursor = query["cursor"].flatMap(Int.init) { rows = rows.filter { $0.seq < cursor } }
            let page = rows.prefix(limit)
            data = [
                "items": page.map(json),
                "nextCursor": rows.count > limit ? String(page.last!.seq) : NSNull(),
            ] as [String: Any]
        case "/api/articles/mark-all-read":
            markAllReadQueries.append(url.query ?? "")
            for index in articles.indices where query["feedId"].map({ $0 == articles[index].feed }) ?? true {
                articles[index].isRead = true
            }
        case "/api/mobile/mutations":
            Thread.sleep(forTimeInterval: mutationDelay)
            let body = try JSONSerialization.jsonObject(with: request.bodyData) as? [String: Any]
            let batch = body?["mutations"] as? [[String: Any]] ?? []
            mutations += batch
            for mutation in batch where mutation["isRead"] as? Bool == true {
                if let index = articles.firstIndex(where: { $0.id == mutation["articleId"] as? String }) { articles[index].isRead = true }
            }
            if firstMutationStoredAt == nil { firstMutationStoredAt = Date() }
            data = ["applied": batch.count, "skipped": 0, "serverTime": FeedwiseDateDecoder.format(Date())] as [String: Any]
        default:
            let id = url.lastPathComponent
            guard let article = articles.first(where: { $0.id == id }) else {
                return (HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!, Data())
            }
            data = json(article).merging(["contentHtml": "<p>Body</p>"]) { $1 }
        }
        let payload = try JSONSerialization.data(withJSONObject: ["success": true, "data": data])
        return (HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!, payload)
    }
}

private extension URLRequest {
    /// URLSession hands protocols the body as a stream.
    var bodyData: Data {
        if let httpBody { return httpBody }
        guard let stream = httpBodyStream else { return Data() }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while case let count = stream.read(&buffer, maxLength: buffer.count), count > 0 { data.append(buffer, count: count) }
        return data
    }
}
