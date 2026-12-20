import XCTest
@testable import Feedwise

final class M2M3Tests: XCTestCase {
    func testDeepLinkParsing() {
        XCTAssertEqual(
            FeedwiseDeepLink.parse(URL(string: "feedwise://article/abc-123")!),
            .article(id: "abc-123")
        )
        XCTAssertEqual(
            FeedwiseDeepLink.parse(URL(string: "feedwise://hot/zhihu?url=https%3A%2F%2Fexample.com%2Fq")!),
            .hot(sourceKey: "zhihu", url: URL(string: "https://example.com/q")!)
        )
        XCTAssertEqual(
            FeedwiseDeepLink.parse(URL(string: "feedwise://hot")!),
            .hot(sourceKey: nil, url: nil)
        )
        XCTAssertEqual(
            FeedwiseDeepLink.parse(URL(string: "feedwise://reader")!),
            .reader
        )
        XCTAssertEqual(
            FeedwiseDeepLink.parse(URL(string: "feedwise://subscribe?url=https%3A%2F%2Fexample.com%2Frss.xml")!),
            .subscribe(url: "https://example.com/rss.xml")
        )
        XCTAssertEqual(
            FeedwiseDeepLink.parse(URL(string: "feedwise://ai")!),
            .ai
        )
        XCTAssertEqual(
            FeedwiseDeepLink.parse(URL(string: "feedwise://hot-push")!),
            .hotPush
        )
        XCTAssertNil(FeedwiseDeepLink.parse(URL(string: "https://example.com/article/1")!))
        XCTAssertNil(FeedwiseDeepLink.parse(URL(string: "feedwise://unknown")!))
    }

    func testWidgetSnapshotRoundTrip() throws {
        let original = WidgetSnapshot(
            unreadCount: 5,
            articles: [
                WidgetArticleItem(
                    id: "a1",
                    title: "测试文章",
                    feedTitle: "测试源",
                    publishedAt: Date(timeIntervalSince1970: 1_760_000_000),
                    isRead: false
                )
            ],
            hotItems: [
                WidgetHotItem(
                    id: "h1",
                    title: "热门话题",
                    sourceKey: "zhihu",
                    sourceName: "知乎",
                    url: "https://example.com/h1"
                )
            ],
            updatedAt: Date(timeIntervalSince1970: 1_760_000_000)
        )
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        let data = try encoder.encode(original)
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let decoded = try decoder.decode(WidgetSnapshot.self, from: data)
        XCTAssertEqual(decoded, original)
    }

    func testRuleAndChannelAndAiChatDecoding() throws {
        let ruleJSON = """
        {
          "id": "r1",
          "name": "AI 热点",
          "enabled": true,
          "scope": "hot",
          "matchMode": "any",
          "conditions": [{"field": "title", "op": "contains", "value": "AI"}],
          "actions": [{"type": "notify", "channelIds": ["c1"]}],
          "position": 0,
          "createdAt": "2026-12-20T10:00:00.000Z",
          "updatedAt": "2026-12-20T10:00:00.000Z"
        }
        """.data(using: .utf8)!
        let rule = try FeedwiseDateDecoder.decoder.decode(RuleDTO.self, from: ruleJSON)
        XCTAssertEqual(rule.scope, "hot")
        XCTAssertEqual(rule.notifyChannelIds, ["c1"])

        let actionData = try JSONEncoder().encode(RuleActionDTO.notify(channelIds: ["c1", "c2"]))
        let decodedAction = try JSONDecoder().decode(RuleActionDTO.self, from: actionData)
        XCTAssertEqual(decodedAction, .notify(channelIds: ["c1", "c2"]))

        let channelJSON = """
        {
          "id": "c1",
          "type": "apns",
          "name": "iOS 推送",
          "enabled": true,
          "config": {},
          "configuredSecrets": [],
          "lastError": null,
          "lastSentAt": null,
          "createdAt": "2026-12-20T10:00:00.000Z"
        }
        """.data(using: .utf8)!
        let channel = try FeedwiseDateDecoder.decoder.decode(NotificationChannelDTO.self, from: channelJSON)
        XCTAssertEqual(channel.type, "apns")
        XCTAssertEqual(channel.typeDisplayName, "iOS 推送 (APNs)")

        let chatJSON = """
        {
          "reply": "已为你总结",
          "articles": [{"id": "a1", "title": "标题", "feedTitle": "源", "url": "https://example.com", "summary": "摘要"}],
          "activities": [{"name": "search_articles", "label": "检索文章", "status": "ok", "detail": "1 条"}],
          "mutatedDomains": ["feeds"]
        }
        """.data(using: .utf8)!
        let chat = try JSONDecoder().decode(AiChatResponseDTO.self, from: chatJSON)
        XCTAssertEqual(chat.articles.count, 1)
        XCTAssertEqual(chat.activities.first?.status, "ok")
        XCTAssertEqual(chat.mutatedDomains, ["feeds"])
    }
}
