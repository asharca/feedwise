import Foundation
#if os(iOS)
import BackgroundTasks
#endif

enum BackgroundHotMonitor {
    static let taskIdentifier = "top.ashark.feedwise.hot-refresh"

    #if os(iOS)
    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskIdentifier, using: nil) { task in
            guard let appRefreshTask = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            handleAppRefresh(appRefreshTask)
        }
    }

    static func scheduleNextRefresh() {
        guard AppPreferences.localHotPushEnabled else {
            BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: taskIdentifier)
            return
        }
        let request = BGAppRefreshTaskRequest(identifier: taskIdentifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    private static func handleAppRefresh(_ task: BGAppRefreshTask) {
        scheduleNextRefresh()

        let work = Task {
            let apiClient = APIClient()
            let count = await checkRadarFallback(apiClient: apiClient)
            task.setTaskCompleted(success: count >= 0)
        }

        task.expirationHandler = {
            work.cancel()
        }
    }
    #elseif os(macOS)
    private static var pollingTask: Task<Void, Never>?
    private static var activeAPIClient: APIClient?

    static func register() {}

    static func scheduleNextRefresh() {
        if let client = activeAPIClient, AppPreferences.localHotPushEnabled {
            startMacPolling(apiClient: client)
        } else {
            stopMacPolling()
        }
    }

    static func startMacPolling(apiClient: APIClient, intervalSeconds: TimeInterval = 15 * 60) {
        activeAPIClient = apiClient
        pollingTask?.cancel()
        guard AppPreferences.localHotPushEnabled else {
            pollingTask = nil
            return
        }
        let sleepNs = UInt64(max(60, intervalSeconds) * 1_000_000_000)
        pollingTask = Task {
            while !Task.isCancelled {
                _ = await checkRadarFallback(apiClient: apiClient)
                try? await Task.sleep(nanoseconds: sleepNs)
            }
        }
    }

    static func stopMacPolling() {
        pollingTask?.cancel()
        pollingTask = nil
    }
    #endif

    @MainActor private static var checking = false

    @MainActor
    static func checkRadarFallback(apiClient: APIClient) async -> Int {
        guard !checking, AppPreferences.localHotPushEnabled,
              let account = AppPreferences.currentUser?.id,
              let token = KeychainStore.loadToken(), !token.isEmpty else { return 0 }
        let server = AppPreferences.serverURL
        checking = true
        defer { checking = false }
        let manager = PushNotificationManager.shared
        await manager.refreshStatus()
        guard manager.isAuthorized else { return -1 }
        func stillEnabled() -> Bool {
            !Task.isCancelled && AppPreferences.localHotPushEnabled && AppPreferences.currentUser?.id == account
                && AppPreferences.serverURL == server && KeychainStore.loadToken() == token
        }
        do {
            guard stillEnabled(), let alert = try await apiClient.claimRadarFallback(), stillEnabled(),
                  let url = URL(string: alert.deepLink), case .radar? = FeedwiseDeepLink.parse(url) else { return 0 }
            let history = RadarDeliveryHistory(server: server, account: account)
            guard !history.contains(alert.id) else { return 0 }
            try await manager.scheduleLocalHotNotification(id: alert.id, title: alert.title, body: alert.body, deepLink: url)
            history.record(alert.id)
            return 1
        } catch {
            return -1
        }
    }
}

struct RadarDeliveryHistory {
    private let key: String
    private let defaults: UserDefaults

    init(server: String, account: String, defaults: UserDefaults = .standard) {
        key = "feedwise.radar.\(server.utf8.count).\(server).\(account)"
        self.defaults = defaults
    }

    func contains(_ id: String) -> Bool { defaults.stringArray(forKey: key)?.contains(id) == true }

    func record(_ id: String) {
        var ids = defaults.stringArray(forKey: key) ?? []
        ids.append(id)
        defaults.set(Array(ids.suffix(300)), forKey: key)
    }
}
