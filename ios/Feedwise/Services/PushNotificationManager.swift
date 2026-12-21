import Foundation
import Observation
import UserNotifications
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

@MainActor
@Observable
final class PushNotificationManager {
    static let shared = PushNotificationManager()

    var authorizationStatus: UNAuthorizationStatus = .notDetermined
    var apnsTokenHex: String? = AppPreferences.savedApnsTokenHex
    var apnsRegistrationError: String?
    var apnsServerConfigured: Bool = false
    var registeredDevices: [MobileDeviceDTO] = []
    var isWorking: Bool = false

    private weak var activeAPIClient: APIClient?
    private var lastBadgeCount: Int?

    var statusLabel: String {
        switch authorizationStatus {
        case .authorized: return "已允许"
        case .provisional: return "临时允许"
        case .ephemeral: return "临时授权"
        case .denied: return "已拒绝"
        case .notDetermined: return "未申请"
        @unknown default: return "未知"
        }
    }

    var isAuthorized: Bool {
        authorizationStatus == .authorized || authorizationStatus == .provisional
    }

    func bindAPIClient(_ apiClient: APIClient) {
        self.activeAPIClient = apiClient
    }

    func refreshStatus() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        authorizationStatus = settings.authorizationStatus
    }

    func refreshServerDevices(apiClient: APIClient) async {
        activeAPIClient = apiClient
        do {
            let res = try await apiClient.fetchMobileDevices()
            registeredDevices = res.devices
            apnsServerConfigured = res.apnsConfigured
        } catch {
            // Keep prior state when offline.
        }
    }

    func requestAuthorizationAndRegister(apiClient: APIClient) async {
        activeAPIClient = apiClient
        isWorking = true
        apnsRegistrationError = nil
        defer { isWorking = false }

        do {
            let granted = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
            await refreshStatus()
            if !granted {
                apnsRegistrationError = "未授予通知权限，请在系统设置中开启 Feedwise 通知。"
                return
            }
            registerForRemoteNotificationsIfSupported()
            await syncDeviceRegistrationIfPossible(apiClient: apiClient)
        } catch {
            apnsRegistrationError = error.localizedDescription
        }
    }

    func didRegisterForRemoteNotifications(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        apnsTokenHex = hex
        apnsRegistrationError = nil
        AppPreferences.savedApnsTokenHex = hex

        if let apiClient = activeAPIClient {
            Task {
                await registerToken(hex, apiClient: apiClient)
            }
        }
    }

    func didFailToRegisterForRemoteNotifications(error: Error) {
        #if targetEnvironment(simulator)
        apnsRegistrationError = "模拟器或未签名构建暂无法获取 APNs Token；可使用「Bark」或「本地后台热点提醒」。"
        #else
        apnsRegistrationError = "APNs 注册失败：\(error.localizedDescription)"
        #endif
    }

    func syncDeviceRegistrationIfPossible(apiClient: APIClient) async {
        activeAPIClient = apiClient
        await refreshStatus()
        await refreshServerDevices(apiClient: apiClient)
        if let token = apnsTokenHex, !token.isEmpty {
            await registerToken(token, apiClient: apiClient)
        } else if isAuthorized {
            registerForRemoteNotificationsIfSupported()
        }
    }

    private func registerForRemoteNotificationsIfSupported() {
        #if os(iOS)
        UIApplication.shared.registerForRemoteNotifications()
        #elseif os(macOS)
        NSApplication.shared.registerForRemoteNotifications()
        #endif
    }

    func updateAppBadge(unreadCount: Int) {
        let clamped = max(0, unreadCount)
        #if os(macOS)
        guard let app = NSApp else { return }
        #endif
        guard lastBadgeCount != clamped else { return }
        lastBadgeCount = clamped
        #if os(macOS)
        app.dockTile.badgeLabel = clamped > 0 ? "\(clamped)" : nil
        #endif
        guard ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil,
              Bundle.main.bundleURL.pathExtension == "app"
        else { return }
        Task {
            try? await UNUserNotificationCenter.current().setBadgeCount(clamped)
        }
    }

    private func registerToken(_ token: String, apiClient: APIClient) async {
        #if DEBUG
        let env = "sandbox"
        #else
        let env = "production"
        #endif
        let bundleId = Bundle.main.bundleIdentifier ?? "top.ashark.feedwise"
        #if os(iOS)
        let deviceName = UIDevice.current.name
        #elseif os(macOS)
        let deviceName = Host.current().localizedName ?? "Mac"
        #else
        let deviceName = "Apple Device"
        #endif
        do {
            let res = try await apiClient.registerMobileDevice(
                RegisterDeviceRequest(
                    deviceToken: token,
                    environment: env,
                    bundleId: bundleId,
                    deviceName: deviceName,
                    ensureChannel: true
                )
            )
            apnsServerConfigured = res.apnsConfigured
            await refreshServerDevices(apiClient: apiClient)
        } catch {
            apnsRegistrationError = "设备 Token 上报失败：\(error.localizedDescription)"
        }
    }

    func unregisterCurrentDevice(apiClient: APIClient) async {
        guard let token = apnsTokenHex, !token.isEmpty else { return }
        try? await apiClient.unregisterMobileDevice(token: token)
    }

    func scheduleLocalHotNotification(id: String, title: String, body: String, deepLink: URL) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.userInfo = ["deepLink": deepLink.absoluteString]

        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
        let request = UNNotificationRequest(identifier: "feedwise-hot-\(id)", content: content, trigger: trigger)
        UNUserNotificationCenter.current().add(request)
    }
}
