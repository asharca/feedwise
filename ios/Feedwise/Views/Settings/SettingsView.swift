import SwiftData
import SwiftUI

struct SettingsView: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine

    @Query(sort: \CachedFeed.consecutiveFailures, order: .reverse) private var feeds: [CachedFeed]
    @Query private var pendingMutations: [PendingMutation]

    @State private var fontSize: Double = AppPreferences.readerFontSize
    @State private var showSignOutConfirm = false

    private var failingFeeds: [CachedFeed] {
        feeds.filter { $0.consecutiveFailures > 0 }
    }

    var body: some View {
        NavigationStack {
            List {
                if let user = authManager.currentUser {
                    Section("账号") {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(user.name)
                                .font(.headline)
                            Text(user.email)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        LabeledContent("服务器", value: authManager.serverURL)
                    }
                }

                Section("同步") {
                    if let last = syncEngine.lastSyncedAt {
                        LabeledContent("上次同步", value: last.formatted(date: .abbreviated, time: .shortened))
                    }
                    LabeledContent("待提交离线操作", value: "\(pendingMutations.count)")
                    Button {
                        Task { await syncEngine.sync(fullReset: true) }
                    } label: {
                        Label("全量重新同步", systemImage: "arrow.triangle.2.circlepath")
                    }
                    .disabled(syncEngine.isSyncing)
                    Button(role: .destructive) {
                        syncEngine.clearLocalCache()
                    } label: {
                        Label("清空本地缓存", systemImage: "trash")
                    }
                }

                Section("热点推送与通知渠道") {
                    NavigationLink {
                        HotPushRulesView(apiClient: authManager.apiClient)
                    } label: {
                        Label("热点推送规则", systemImage: "flame.fill")
                    }
                    NavigationLink {
                        NotificationChannelsView(apiClient: authManager.apiClient)
                    } label: {
                        Label("通知渠道（APNs / Bark / 机器人）", systemImage: "bell.and.waves.left.and.right")
                    }
                }

                Section("阅读排版") {
                    Stepper(value: $fontSize, in: 13...28, step: 1) {
                        LabeledContent("正文字号", value: "\(Int(fontSize)) px")
                    }
                    .onChange(of: fontSize) { _, newValue in
                        AppPreferences.readerFontSize = newValue
                    }
                }

                Section("订阅源健康") {
                    if failingFeeds.isEmpty {
                        Label("全部订阅源运行正常", systemImage: "checkmark.seal.fill")
                            .foregroundStyle(.green)
                    } else {
                        ForEach(failingFeeds) { feed in
                            VStack(alignment: .leading, spacing: 2) {
                                Text(feed.title)
                                    .font(.subheadline.weight(.medium))
                                Text("连续失败 \(feed.consecutiveFailures) 次 · \(feed.lastFetchError ?? "未知错误")")
                                    .font(.caption)
                                    .foregroundStyle(.orange)
                            }
                        }
                    }
                }

                Section {
                    Button("退出登录", role: .destructive) {
                        showSignOutConfirm = true
                    }
                }
            }
            .navigationTitle("设置")
            .confirmationDialog("确定退出登录？", isPresented: $showSignOutConfirm, titleVisibility: .visible) {
                Button("退出登录", role: .destructive) {
                    Task {
                        await PushNotificationManager.shared.unregisterCurrentDevice(apiClient: authManager.apiClient)
                        syncEngine.clearLocalCache()
                        authManager.signOut()
                    }
                }
                Button("取消", role: .cancel) {}
            }
        }
    }
}
