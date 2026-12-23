import XCTest
@testable import Feedwise

final class FormattingTests: XCTestCase {
    func testPricesKeepTheirCurrency() {
        XCTAssertEqual(MarketPrice.text(1_350_000, currency: "JPY"), "JP¥1,350,000")
        XCTAssertEqual(MarketPrice.text(53000, currency: "cny"), "¥53,000")
        XCTAssertEqual(MarketPrice.text(58.234, currency: "USD"), "$58.23")
        XCTAssertEqual(MarketPrice.text(0.0421, currency: "USD"), "$0.0421")
        XCTAssertEqual(MarketPrice.text(10, currency: "GBP"), "GBP 10.00")
    }

    func testChatMarkdownDropsItsMarkup() {
        let text = ChatMarkdown.render("## 今日热点\n- **显卡**涨价\n  * `RTX` 见[原文](https://example.com/a)\n1 * 2 * 3")
        XCTAssertEqual(String(text.characters), "今日热点\n• 显卡涨价\n  • RTX 见原文\n1 * 2 * 3")
        XCTAssertEqual(text.runs.compactMap(\.link), [URL(string: "https://example.com/a")!])
    }

    func testChatMarkdownIgnoresLinksOutsideTheWeb() {
        let text = ChatMarkdown.render("[点我](feedwise://subscribe?url=x) [二](javascript:alert)")
        XCTAssertEqual(String(text.characters), "点我 二")
        XCTAssertTrue(text.runs.allSatisfy { $0.link == nil })
    }
}
