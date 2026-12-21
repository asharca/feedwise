import XCTest
@testable import Feedwise

final class ReadProgressTests: XCTestCase {
    func testNormalizeClampsAndAbsorbsFloat32Noise() {
        XCTAssertEqual(ReadProgressPolicy.normalize(nil), 0)
        XCTAssertEqual(ReadProgressPolicy.normalize(.nan), 0)
        XCTAssertEqual(ReadProgressPolicy.normalize(.infinity), 0)
        XCTAssertEqual(ReadProgressPolicy.normalize(-0.3), 0)
        XCTAssertEqual(ReadProgressPolicy.normalize(1.8), 1)
        XCTAssertEqual(ReadProgressPolicy.normalize(Double(Float(0.95))), 0.95)
        XCTAssertEqual(ReadProgressPolicy.normalize(Double(Float(0.01))), 0.01)
        XCTAssertEqual(ReadProgressPolicy.normalize(0.3456), 0.346)
    }

    func testResumeProgressRestartsAtOrAbove95Percent() {
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: 0), 0)
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: 0.009), 0)
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: Double(Float(0.01))), 0.01)
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: 0.42), 0.42)
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: 0.949), 0.949)
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: 0.95), 0)
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: Double(Float(0.95))), 0)
        XCTAssertEqual(ReadProgressPolicy.resumeProgress(from: 1.0), 0)
    }

    func testInProgressPercentReturnsNilOutsideOneTo94() {
        XCTAssertNil(ReadProgressPolicy.inProgressPercent(from: 0))
        XCTAssertNil(ReadProgressPolicy.inProgressPercent(from: 0.005))
        XCTAssertEqual(ReadProgressPolicy.inProgressPercent(from: 0.01), 1)
        XCTAssertEqual(ReadProgressPolicy.inProgressPercent(from: 0.423), 42)
        XCTAssertEqual(ReadProgressPolicy.inProgressPercent(from: 0.949), 94)
        XCTAssertNil(ReadProgressPolicy.inProgressPercent(from: 0.95))
        XCTAssertNil(ReadProgressPolicy.inProgressPercent(from: Double(Float(0.95))))
        XCTAssertNil(ReadProgressPolicy.inProgressPercent(from: 1.0))
    }

    func testScrollProgressHandlesShortContentAndOverscroll() {
        XCTAssertEqual(ReadProgressPolicy.scrollProgress(offsetY: 0, contentHeight: 500, viewportHeight: 800), 0)
        XCTAssertEqual(ReadProgressPolicy.scrollProgress(offsetY: 20, contentHeight: 800, viewportHeight: 800), 0)
        XCTAssertEqual(ReadProgressPolicy.scrollProgress(offsetY: -50, contentHeight: 2000, viewportHeight: 1000), 0)
        XCTAssertEqual(ReadProgressPolicy.scrollProgress(offsetY: 500, contentHeight: 2000, viewportHeight: 1000), 0.5)
        XCTAssertEqual(ReadProgressPolicy.scrollProgress(offsetY: 1300, contentHeight: 2000, viewportHeight: 1000), 1.0)
    }
}
