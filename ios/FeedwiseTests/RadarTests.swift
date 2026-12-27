import XCTest
@testable import Feedwise

@MainActor
final class RadarTests: XCTestCase {
    func testColdLaunchDeliversOnceAndAcceptsRepeatedTap() {
        let router = DeepLinkRouter()
        let link = FeedwiseDeepLink.radar(UUID())
        router.handleNotificationUserInfo(["feedwise": ["deepLink": link.url.absoluteString]])
        var received: [FeedwiseDeepLink] = []
        router.linkHandler = { received.append($0) }
        router.linkHandler = { received.append($0) }
        XCTAssertEqual(received, [link])
        router.handleNotificationUserInfo(["deepLink": link.url.absoluteString])
        XCTAssertEqual(received, [link, link])
        router.handle(URL(string: "feedwise://radar/not-a-batch")!)
        router.handle(link.url.appendingPathComponent("extra"))
        XCTAssertEqual(received, [link, link])
        let event = FeedwiseDeepLink.hot(sourceKey: nil, url: URL(string: "https://example.org/hot?event=a&ref=b"))
        router.handle(event.url)
        XCTAssertEqual(received.last, event)
        let asset = FeedwiseDeepLink.market(asset: "rtx-5090")
        router.handleNotificationUserInfo(["feedwise": ["deepLink": "feedwise://market?asset=rtx-5090"]])
        XCTAssertEqual(received.last, asset)
        XCTAssertEqual(FeedwiseDeepLink.parse(asset.url), asset)
        XCTAssertNil(FeedwiseDeepLink.parse(URL(string: "feedwise://market?asset=..%2Fbtc")!))
        XCTAssertNil(FeedwiseDeepLink.parse(URL(string: "feedwise://market")!))
    }

    func testBatchAndFeedback() async throws {
        let batch = UUID()
        let model = RadarModel(apiClient: TestServer.makeClient(), batch: batch)
        var keys = ["a"]
        var opened = Set<String>()
        var actions: [String] = []
        MockURLProtocol.handler = { request in
            let url = try XCTUnwrap(request.url)
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            XCTAssertEqual(url.path, "/api/radar")
            if request.httpMethod == "POST" {
                let body = try JSONDecoder().decode([String: String].self, from: request.bodyData)
                let action = try XCTUnwrap(body["action"])
                let key = try XCTUnwrap(body["key"])
                actions.append("\(action) \(key)")
                if action == "open" { opened.insert(key) }
                return (response, Data(#"{"success":true,"data":true}"#.utf8))
            }
            XCTAssertEqual(url.query, "batch=\(batch.uuidString.lowercased())")
            let cards: [[String: Any]] = keys.map { key in
                ["key": key, "title": key, "topic": "topic", "reason": "reason", "reports": [],
                 "opened": opened.contains(key), "reduced": false]
            }
            let feed: [String: Any] = ["cards": cards, "recommendations": []]
            return (response, try JSONSerialization.data(withJSONObject: ["success": true, "data": feed]))
        }
        defer { MockURLProtocol.handler = nil }
        await model.refresh()
        XCTAssertEqual(model.expanded, "a")
        XCTAssertEqual(model.feed?.cards.first?.opened, true)
        await model.refresh()
        XCTAssertEqual(actions, ["open a"])
        keys.append("b")
        let digest = RadarModel(apiClient: TestServer.makeClient(), batch: batch)
        await digest.refresh()
        XCTAssertNil(digest.expanded)
        XCTAssertEqual(digest.feed?.cards.last?.opened, false)
        opened.insert("b")
        await digest.refresh()
        XCTAssertEqual(digest.feed?.cards.last?.opened, true)
        let card = try XCTUnwrap(digest.feed?.cards.last)
        await digest.toggle(card)
        await digest.send(.reduce, for: card)
        XCTAssertEqual(digest.feed?.cards.map(\.reduced), [true, true])
        await digest.send(.restore, for: card)
        XCTAssertEqual(digest.feed?.cards.map(\.reduced), [false, false])
        await digest.send(.dismiss, for: card)
        XCTAssertEqual(digest.feed?.cards.map(\.key), ["a"])
        XCTAssertEqual(actions, ["open a", "reduce b", "restore b", "dismiss b"])
    }

    func testExpiredBatch() async throws {
        MockURLProtocol.handler = { request in
            let url = try XCTUnwrap(request.url)
            let response = HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!
            return (response, Data(#"{"success":false,"error":"已过期"}"#.utf8))
        }
        defer { MockURLProtocol.handler = nil }
        let client = TestServer.makeClient()
        let model = RadarModel(apiClient: client, batch: UUID())
        await model.refresh()
        XCTAssertTrue(model.expired)
        XCTAssertNil(model.feed)
    }
}
