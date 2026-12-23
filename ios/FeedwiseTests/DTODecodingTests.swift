import XCTest
@testable import Feedwise

final class DTODecodingTests: XCTestCase {
    func testDecodeMobileSyncResponse() throws {
        let json = """
        {
          "success": true,
          "data": {
            "serverTime": "2026-12-21T00:10:00.123Z",
            "hasMore": false,
            "nextSeq": 42,
            "folders": [{ "id": "f1", "name": "科技", "parentId": null, "position": 0 }],
            "feeds": [{
              "id": "sub1",
              "feedId": "feed1",
              "url": "https://example.com/rss",
              "title": "Example",
              "feedTitle": "Example Feed",
              "siteUrl": "https://example.com",
              "iconUrl": null,
              "signedIconUrl": null,
              "folderId": "f1",
              "position": 0,
              "view": "article",
              "fetchFullText": true,
              "unreadCount": 3,
              "lastFetchedAt": "2026-12-21T00:00:00Z",
              "lastFetchError": null,
              "errorCode": null,
              "consecutiveFailures": 0
            }],
            "tags": [{ "id": "t1", "name": "AI", "color": "#006cdd", "articleCount": 2 }],
            "articles": [{
              "seq": 42,
              "id": "a1",
              "feedId": "feed1",
              "feedTitle": "Example Feed",
              "url": "https://example.com/1",
              "title": "Hello iOS",
              "author": "Alice",
              "summary": "Summary",
              "aiSummary": "AI Summary",
              "importance": "high",
              "imageUrl": "https://cdn.example.com/1.png",
              "signedImageUrl": "https://feedwise.example.com/api/image-proxy?url=x&exp=9&sig=y",
              "view": "article",
              "publishedAt": "2026-12-20T12:00:00.000Z",
              "createdAt": "2026-12-20T12:05:00.000Z",
              "fullContentStatus": "ok",
              "isRead": false,
              "isStarred": true,
              "readProgress": 0.4
            }],
            "stateChanges": [{
              "articleId": "a1",
              "isRead": true,
              "isStarred": true,
              "readProgress": 1.0,
              "isHidden": false,
              "readAt": "2026-12-21T00:09:00.000Z",
              "updatedAt": "2026-12-21T00:09:00.000Z"
            }]
          }
        }
        """.data(using: .utf8)!

        let envelope = try FeedwiseDateDecoder.decoder.decode(APIEnvelope<MobileSyncResponse>.self, from: json)
        XCTAssertTrue(envelope.success)
        let data = try XCTUnwrap(envelope.data)
        XCTAssertEqual(data.nextSeq, 42)
        XCTAssertEqual(data.feeds.first?.unreadCount, 3)
        XCTAssertEqual(data.articles.first?.importance, "high")
        XCTAssertEqual(data.stateChanges.first?.isRead, true)
    }

    func testDecodeHotAndMarketResponses() throws {
        let hotJSON = """
        {
          "success": true,
          "data": {
            "boards": [{
              "source": { "key": "zhihu", "name": "知乎热榜", "category": "community", "homeUrl": "https://zhihu.com" },
              "status": "ok",
              "error": null,
              "fetchedAt": "2026-12-21T00:00:00.000Z",
              "items": [{
                "id": "i1",
                "title": "热点话题",
                "url": "https://zhihu.com/question/1",
                "rank": 1,
                "heat": 1000,
                "rankDelta": 2,
                "isNew": false,
                "firstSeenAt": "2026-12-20T23:00:00.000Z",
                "cover": null,
                "desc": "热度"
              }]
            }]
          }
        }
        """.data(using: .utf8)!

        let hot = try FeedwiseDateDecoder.decoder.decode(APIEnvelope<HotBoardsResponseDTO>.self, from: hotJSON)
        XCTAssertEqual(hot.data?.boards.first?.items.first?.rankDelta, 2)

        let marketJSON = """
        {
          "success": true,
          "data": {
            "usdCny": 7.25,
            "assets": [{
              "id": "btc-id",
              "slug": "btc",
              "category": "crypto",
              "name": "Bitcoin",
              "symbol": "BTC",
              "cnUsSpreadPct": null,
              "tickers": [{
                "id": "tk1",
                "region": "global",
                "currency": "USD",
                "provider": "coingecko",
                "label": "BTC/USD",
                "sourceUrl": null,
                "lastFetchedAt": "2026-12-21T00:00:00.000Z",
                "lastError": null,
                "latest": {
                  "price": 95000,
                  "currency": "USD",
                  "priceUsd": 95000,
                  "priceCny": 688750,
                  "change24hPct": 2.34,
                  "change7dPct": 5.12,
                  "msrpPremiumPct": null,
                  "capturedAt": "2026-12-21T00:00:00.000Z"
                },
                "sparkline": [{ "t": "2026-12-20T00:00:00.000Z", "priceUsd": 93000, "priceCny": 674250 }]
              }]
            }]
          }
        }
        """.data(using: .utf8)!

        let market = try FeedwiseDateDecoder.decoder.decode(APIEnvelope<MarketOverviewResponseDTO>.self, from: marketJSON)
        XCTAssertEqual(market.data?.assets.first?.slug, "btc")
        XCTAssertEqual(market.data?.assets.first?.tickers.first?.latest?.price, 95000)

        let historyJSON = """
        {
          "success": true,
          "data": {
            "asset": { "id": "btc-id", "slug": "btc", "category": "crypto", "name": "Bitcoin", "symbol": "BTC" },
            "series": [{
              "tickerId": "tk1",
              "region": "global",
              "currency": "USD",
              "label": "BTC/USD",
              "points": [{ "t": "2026-12-20T00:00:00.000Z", "price": 95000, "priceUsd": 95000, "priceCny": 688750 }]
            }]
          }
        }
        """.data(using: .utf8)!
        let history = try FeedwiseDateDecoder.decoder.decode(APIEnvelope<MarketHistoryResponseDTO>.self, from: historyJSON)
        XCTAssertEqual(history.data?.series.first?.points.first?.t, FeedwiseDateDecoder.parse("2026-12-20T00:00:00Z"))
    }
}
