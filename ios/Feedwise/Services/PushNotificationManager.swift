import Foundation
import Observation
import UserNotifications
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
import Security
#endif

@MainActor
struct ApplePush {
    let environment: String?
    let status: () async -> UNAuthorizationStatus
    let requestAuthorization: () async throws -> Bool
    let register: () -> Void

    static let system = ApplePush(
        environment: environmentForBuild,
        status: { await UNUserNotificationCenter.current().notificationSettings().authorizationStatus },
        requestAuthorization: {
            try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
        },
        register: {
            #if os(iOS)
            UIApplication.shared.registerForRemoteNotifications()
            #elseif os(macOS)
            NSApplication.shared.registerForRemoteNotifications()
            #endif
        }
    )

    private static var environmentForBuild: String? {
        #if os(macOS)
        guard let task = SecTaskCreateFromSelf(nil),
              let value = SecTaskCopyValueForEntitlement(task, "com.apple.developer.aps-environment" as CFString, nil) as? String
        else { return nil }
        return value == "development" ? "sandbox" : "production"
        #elseif DEBUG
        return "sandbox"
        #else
        return "production"
        #endif
    }
}

@MainActor
@Observable
final class PushNotificationManager {
    static let shared = PushNotificationManager(apple: .system)
    private let apple: ApplePush

    init(apple: ApplePush) {
        self.apple = apple
    }

    private(set) var authorizationStatus: UNAuthorizationStatus = .notDetermined
    private(set) var instant: InstantStatusDTO?
    private(set) var errorMessage: String?
    private(set) var isWorking = false
    private(set) var apnsServerConfigured: Bool?
    private var lastBadgeCount: Int?
    private var apiClient: APIClient?
    private var revision = 0
    private var refreshing = false
    private var pendingToken: CheckedContinuation<String, Error>?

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

    private var isAuthorized: Bool {
        authorizationStatus == .authorized || authorizationStatus == .provisional
    }

    var unavailableReason: String? {
        if apnsServerConfigured == false { return "服务器尚未配置 Apple 推送，仍可在应用内查看热点和行情。" }
        if apple.environment == nil { return "此版本未签署 Apple 推送权限，仍可在应用内查看热点和行情。" }
        if authorizationStatus == .denied { return "请先在系统设置中允许 Feedwise 发送通知。" }
        if apnsServerConfigured == nil { return "尚未确认服务器的 Apple 推送配置。" }
        return nil
    }

    @discardableResult
    func start(apiClient: APIClient) -> Task<Void, Never> {
        self.apiClient = apiClient
        let request = revision
        return Task {
            guard request == revision else { return }
            await refresh()
            // Renew a previously registered device without changing the user's instant preference.
            guard request == revision, isAuthorized, unavailableReason == nil,
                  AppPreferences.savedApnsTokenHex != nil else { return }
            apple.register()
        }
    }

    func stop() {
        revision += 1
        apiClient = nil
        instant = nil
        errorMessage = nil
        apnsServerConfigured = nil
        refreshing = false
        isWorking = false
        finishRegistration(.failure(CancellationError()))
    }

    func refresh() async {
        guard let apiClient, !isWorking, !refreshing else { return }
        refreshing = true
        let request = revision
        defer { if request == revision { refreshing = false } }
        async let devices = apiClient.fetchMobileDevices()
        async let status = apiClient.fetchInstantStatus()
        let permission = await apple.status()
        guard request == revision else { return }
        authorizationStatus = permission
        do {
            let result = try await status
            guard request == revision else { return }
            instant = result
            errorMessage = nil
        } catch {
            guard request == revision else { return }
            errorMessage = "无法获取即时提醒状态：\(error.localizedDescription)"
        }
        do {
            let result = try await devices
            guard request == revision else { return }
            apnsServerConfigured = result.apnsConfigured
        } catch {
            guard request == revision else { return }
            apnsServerConfigured = nil
            errorMessage = "无法获取 Apple 推送配置：\(error.localizedDescription)"
        }
    }

    func updateInstant(_ action: InstantAction) async {
        await perform(action)
    }

    func registerDevice() async {
        await perform(nil)
    }

    // Standalone APNs registration is also available for other notification channels.
    private func perform(_ action: InstantAction?) async {
        guard let apiClient, !isWorking else { return }
        revision += 1
        let request = revision
        refreshing = false
        isWorking = true
        errorMessage = nil
        defer { if request == revision { isWorking = false } }
        do {
            if action == nil || action == .enable {
                guard let environment = apple.environment, unavailableReason == nil else {
                    errorMessage = unavailableReason
                    return
                }
                let granted = try await apple.requestAuthorization()
                let permission = await apple.status()
                guard request == revision else { return }
                authorizationStatus = permission
                guard granted, isAuthorized else {
                    errorMessage = "未获得通知权限，请在系统设置中允许 Feedwise 发送通知。"
                    return
                }
                let token = try await requestDeviceToken()
                guard request == revision else { return }
                let registration = try await apiClient.registerMobileDevice(deviceRequest(token, environment))
                guard request == revision else { return }
                apnsServerConfigured = registration.apnsConfigured
                guard registration.apnsConfigured else { return }
                AppPreferences.savedApnsTokenHex = token
            }
            if let action {
                let result = try await apiClient.updateInstantStatus(action)
                guard request == revision else { return }
                instant = result
                if action == .enable && !result.enabled { errorMessage = "服务器未能启用即时提醒，请重试。" }
            }
        } catch {
            guard request == revision else { return }
            errorMessage = "通知设置未完成：\(error.localizedDescription)"
        }
    }

    private func requestDeviceToken() async throws -> String {
        // Apple can leave registration pending when the device cannot reach APNs.
        let timeout = Task {
            try await Task.sleep(for: .seconds(20))
            finishRegistration(.failure(URLError(.timedOut)))
        }
        defer { timeout.cancel() }
        return try await withCheckedThrowingContinuation { continuation in
            pendingToken = continuation
            apple.register()
        }
    }

    private func finishRegistration(_ result: Result<String, Error>) {
        let continuation = pendingToken
        pendingToken = nil
        continuation?.resume(with: result)
    }

    func didRegisterForRemoteNotifications(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        if pendingToken != nil {
            finishRegistration(.success(hex))
            return
        }
        guard let apiClient, let environment = apple.environment, isAuthorized,
              AppPreferences.savedApnsTokenHex != nil else { return }
        let request = revision
        Task {
            guard request == revision else { return }
            do {
                let result = try await apiClient.registerMobileDevice(deviceRequest(hex, environment))
                guard request == revision else { return }
                apnsServerConfigured = result.apnsConfigured
                AppPreferences.savedApnsTokenHex = hex
            } catch {
                if request == revision { errorMessage = "设备注册失败：\(error.localizedDescription)" }
            }
        }
    }

    func didFailToRegisterForRemoteNotifications(error: Error) {
        if pendingToken != nil {
            finishRegistration(.failure(error))
        } else if apiClient != nil {
            errorMessage = "Apple 推送注册失败：\(error.localizedDescription)"
        }
    }

    private func deviceRequest(_ token: String, _ environment: String) -> RegisterDeviceRequest {
        #if os(iOS)
        let deviceName = "iOS · " + UIDevice.current.name
        #elseif os(macOS)
        let deviceName = "Mac · " + (Host.current().localizedName ?? "Mac")
        #endif
        return RegisterDeviceRequest(
            deviceToken: token,
            environment: environment,
            bundleId: Bundle.main.bundleIdentifier ?? "top.ashark.feedwise",
            deviceName: deviceName,
            ensureChannel: true
        )
    }

    func unregisterCurrentDevice(apiClient: APIClient) async {
        guard let token = AppPreferences.savedApnsTokenHex else { return }
        AppPreferences.savedApnsTokenHex = nil
        try? await apiClient.unregisterMobileDevice(token: token)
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
}
