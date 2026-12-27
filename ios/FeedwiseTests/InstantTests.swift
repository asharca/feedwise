import UserNotifications
import XCTest
@testable import Feedwise

@MainActor
final class InstantTests: XCTestCase {
    #if os(macOS)
    private static let platform = "mac"
    #else
    private static let platform = "ios"
    #endif

    func testIgnoreWithoutAPNsSurvivesRefresh() async {
        let manager = PushNotificationManager(apple: ApplePush(
            environment: nil,
            status: { .notDetermined },
            requestAuthorization: { XCTFail("Ignoring must not prompt for permission"); return false },
            register: { XCTFail("Ignoring must not register a device") }
        ))
        let platform = Self.platform
        var ignored = false
        MockURLProtocol.handler = { request in
            let url = try XCTUnwrap(request.url)
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            if url.path == "/api/mobile/devices" {
                XCTAssertEqual(request.httpMethod, "GET")
                return (response, Data(#"{"success":true,"data":{"devices":[],"apnsConfigured":false}}"#.utf8))
            }
            XCTAssertEqual(url.path, "/api/instant")
            if request.httpMethod == "POST" {
                let body = try JSONDecoder().decode([String: String].self, from: request.bodyData)
                XCTAssertEqual(body, ["platform": platform, "action": "ignore"])
                ignored = true
            } else {
                XCTAssertEqual(url.query, "platform=\(platform)")
            }
            return (response, Data(#"{"success":true,"data":{"enabled":false,"ignored":\#(ignored),"available":false}}"#.utf8))
        }
        defer { MockURLProtocol.handler = nil }
        await manager.start(apiClient: TestServer.makeClient()).value
        XCTAssertEqual(manager.instant?.shouldPrompt, true)
        XCTAssertNotNil(manager.unavailableReason)
        await manager.updateInstant(.ignore)
        XCTAssertEqual(manager.instant?.shouldPrompt, false)
        manager.stop()
        XCTAssertNil(manager.instant)
        await manager.start(apiClient: TestServer.makeClient()).value
        XCTAssertEqual(manager.instant?.shouldPrompt, false)
    }

    func testOnlyConfirmedRegistrationCanEnableInstant() async {
        let previousToken = AppPreferences.savedApnsTokenHex
        AppPreferences.savedApnsTokenHex = String(repeating: "aa", count: 32)
        defer {
            AppPreferences.savedApnsTokenHex = previousToken
            MockURLProtocol.handler = nil
        }
        var permission = UNAuthorizationStatus.notDetermined
        var grant = false
        var failAPNs = true
        weak var delegate: PushNotificationManager?
        let manager = PushNotificationManager(apple: ApplePush(
            environment: "sandbox",
            status: { permission },
            requestAuthorization: {
                permission = grant ? .authorized : .denied
                return grant
            },
            register: {
                if failAPNs {
                    delegate?.didFailToRegisterForRemoteNotifications(error: URLError(.notConnectedToInternet))
                } else {
                    delegate?.didRegisterForRemoteNotifications(deviceToken: Data(repeating: 0xbb, count: 32))
                }
            }
        ))
        delegate = manager
        let platform = Self.platform
        var actions: [String] = []
        var rejectDevice = true
        MockURLProtocol.handler = { request in
            let url = try XCTUnwrap(request.url)
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            if request.httpMethod == "GET" {
                let payload = url.path == "/api/mobile/devices"
                    ? #"{"devices":[],"apnsConfigured":true}"#
                    : #"{"enabled":false,"ignored":true,"available":false}"#
                return (response, Data(#"{"success":true,"data":\#(payload)}"#.utf8))
            }
            if url.path == "/api/mobile/devices" {
                let body = try XCTUnwrap(JSONSerialization.jsonObject(with: request.bodyData) as? [String: Any])
                let token = try XCTUnwrap(body["deviceToken"] as? String)
                XCTAssertEqual(token, String(repeating: "bb", count: 32))
                actions.append("register")
                if rejectDevice {
                    return (response, Data(#"{"success":false,"error":"注册失败"}"#.utf8))
                }
                let device = #"{"id":"d","deviceToken":"\#(token)","bundleId":"feedwise","environment":"sandbox"}"#
                return (response, Data(#"{"success":true,"data":{"device":\#(device),"apnsConfigured":true}}"#.utf8))
            }
            XCTAssertEqual(url.path, "/api/instant")
            let body = try JSONDecoder().decode([String: String].self, from: request.bodyData)
            XCTAssertEqual(body["platform"], platform)
            let action = try XCTUnwrap(body["action"])
            actions.append(action)
            let enabled = action == "enable"
            return (response, Data(#"{"success":true,"data":{"enabled":\#(enabled),"ignored":\#(!enabled),"available":true}}"#.utf8))
        }
        await manager.start(apiClient: TestServer.makeClient()).value
        await manager.updateInstant(.enable)
        XCTAssertEqual(manager.authorizationStatus, .denied)
        XCTAssertEqual(manager.instant?.enabled, false)
        XCTAssertTrue(actions.isEmpty)
        permission = .authorized
        grant = true
        await manager.refresh()
        await manager.updateInstant(.enable)
        XCTAssertNotNil(manager.errorMessage)
        XCTAssertTrue(actions.isEmpty)
        failAPNs = false
        await manager.updateInstant(.enable)
        XCTAssertEqual(actions, ["register"])
        XCTAssertEqual(manager.instant?.enabled, false)
        rejectDevice = false
        await manager.updateInstant(.enable)
        XCTAssertEqual(actions, ["register", "register", "enable"])
        XCTAssertEqual(manager.instant?.enabled, true)
        XCTAssertEqual(manager.instant?.shouldPrompt, false)
        await manager.updateInstant(.disable)
        XCTAssertEqual(actions.last, "disable")
        XCTAssertEqual(manager.instant?.enabled, false)
        XCTAssertEqual(manager.instant?.shouldPrompt, false)
    }
}
