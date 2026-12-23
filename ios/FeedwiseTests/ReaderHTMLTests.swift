import XCTest
@testable import Feedwise

final class ReaderHTMLTests: XCTestCase {
    func testBuildsEscapedResponsiveHTMLWithFontSizeAndDarkMode() {
        let html = ReaderHTMLBuilder.build(
            title: "A < B & \"C\"",
            meta: "Feed · 2026",
            bodyHTML: "<p>Hello World</p>",
            style: ReaderStyle(fontSize: 20)
        )
        XCTAssertTrue(html.contains("A &lt; B &amp; &quot;C&quot;"))
        XCTAssertTrue(html.contains("font-size: 20px;"))
        XCTAssertTrue(html.contains("prefers-color-scheme: dark"))
        XCTAssertTrue(html.contains("<article><p>Hello World</p></article>"))
    }

    func testClampsFontSizeBounds() {
        XCTAssertTrue(ReaderHTMLBuilder.build(title: "T", meta: "M", bodyHTML: "", style: ReaderStyle(fontSize: 5)).contains("font-size: 13px;"))
        XCTAssertTrue(ReaderHTMLBuilder.build(title: "T", meta: "M", bodyHTML: "", style: ReaderStyle(fontSize: 60)).contains("font-size: 28px;"))
    }
}
