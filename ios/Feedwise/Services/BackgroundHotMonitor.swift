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
        guard AppPreferences.localHotPushEnabled else { return }
        let request = BGAppRefreshTaskRequest(identifier: taskIdentifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    private static func handleAppRefresh(_ task: BGAppRefreshTask) {
        scheduleNextRefresh()

        let work = Task {
            let apiClient = APIClient()
            let count = await checkForMatchingHotItems(apiClient: apiClient)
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
                _ = await checkForMatchingHotItems(apiClient: apiClient)
                try? await Task.sleep(nanoseconds: sleepNs)
            }
        }
    }

    static func stopMacPolling() {
        pollingTask?.cancel()
        pollingTask = nil
    }
    #endif

    @discardableResult
    static func checkForMatchingHotItems(apiClient: APIClient) async -> Int {
        guard AppPreferences.localHotPushEnabled || !AppPreferences.localHotKeywords.isEmpty else {
            return 0
        }
        guard KeychainStore.loadToken() != nil else { return 0 }

        var keywords = Set(AppPreferences.localHotKeywords.map { $0.lowercased() })
        if let rules = try? await apiClient.fetchRules() {
            for rule in rules where rule.enabled && rule.scope == "hot" {
                for cond in rule.conditions where cond.field == "title" && cond.op == "contains" {
                    let kw = cond.value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                    if !kw.isEmpty { keywords.insert(kw) }
                }
            }
        }
        guard !keywords.isEmpty else { return 0 }

        guard let boardsResponse = try? await apiClient.fetchHotBoards(category: "all") else {
            return -1
        }

        var seen = Set(AppPreferences.seenLocalHotIds)
        var newMatches: [(board: HotSourceDTO, item: HotItemDTO)] = []

        for board in boardsResponse.boards {
            for item in board.items {
                if seen.contains(item.id) { continue }
                let hay = "\(item.title) \(item.desc ?? "")".lowercased()
                if keywords.contains(where: { hay.contains($0) }) {
                    newMatches.append((board: board.source, item: item))
                    seen.insert(item.id)
                }
            }
        }

        guard !newMatches.isEmpty else { return 0 }

        let updatedSeen = AppPreferences.seenLocalHotIds + newMatches.map(\.item.id)
        AppPreferences.seenLocalHotIds = updatedSeen

        await MainActor.run {
            let manager = PushNotificationManager.shared
            if newMatches.count <= 3 {
                for match in newMatches {
                    let deepLink = FeedwiseDeepLink.hot(
                        sourceKey: match.board.key,
                        url: URL(string: match.item.url)
                    ).url
                    manager.scheduleLocalHotNotification(
                        id: match.item.id,
                        title: "热点提醒 · \(match.board.name)",
                        body: match.item.title,
                        deepLink: deepLink
                    )
                }
            } else {
                let preview = newMatches.prefix(3).map(\.item.title).joined(separator: "\n")
                manager.scheduleLocalHotNotification(
                    id: UUID().uuidString,
                    title: "命中 \(newMatches.count) 条热点",
                    body: preview,
                    deepLink: FeedwiseDeepLink.hot(sourceKey: nil, url: nil).url
                )
            }
        }
        return newMatches.count
    }
}
