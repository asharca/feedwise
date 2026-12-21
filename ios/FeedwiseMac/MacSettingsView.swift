#if os(macOS)
import SwiftData
import SwiftUI

struct MacSettingsView: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine

    var body: some View {
        TabView {
            MacAccountSyncSettingsTab(authManager: authManager, syncEngine: syncEngine)
                .tabItem {
                    Label("账号与同步", systemImage: "person.crop.circle")
                }

            MacGeneralReadingSettingsTab()
                .tabItem {
                    Label("阅读与通用", systemImage: "textformat")
                }

            NavigationStack {
                NotificationChannelsView(apiClient: authManager.apiClient)
            }
            .tabItem {
                Label("通知渠道", systemImage: "bell.and.waves.left.and.right")
            }

            NavigationStack {
                HotPushRulesView(apiClient: authManager.apiClient)
            }
            .tabItem {
                Label("热点规则", systemImage: "flame")
            }
        }
        .frame(width: 580, height: 480)
    }
}

private struct MacAccountSyncSettingsTab: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine

    @Query(sort: \CachedFeed.consecutiveFailures, order: .reverse) private var feeds: [CachedFeed]
    @Query private var pendingMutations: [PendingMutation]
    @State private var showSignOutConfirm = false

    private var failingFeeds: [CachedFeed] {
        feeds.filter { $0.consecutiveFailures > 0 }
    }

    var body: some View {
        Form {
            if let user = authManager.currentUser {
                Section("账号") {
                    LabeledContent("昵称", value: user.name)
                    LabeledContent("邮箱", value: user.email)
                    LabeledContent("服务器", value: authManager.serverURL)
                }
            } else {
                Section("账号") {
                    Text("尚未登录，请在主窗口登录后管理同步设置。")
                        .foregroundStyle(.secondary)
                }
            }

            Section("同步") {
                if let last = syncEngine.lastSyncedAt {
                    LabeledContent("上次同步", value: last.formatted(date: .abbreviated, time: .shortened))
                }
                LabeledContent("待提交离线操作", value: "\(pendingMutations.count)")
                HStack {
                    Button("全量重新同步") {
                        Task { await syncEngine.sync(fullReset: true) }
                    }
                    .disabled(syncEngine.isSyncing || authManager.currentUser == nil)

                    Button("清空本地缓存", role: .destructive) {
                        syncEngine.clearLocalCache()
                    }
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

            if authManager.currentUser != nil {
                Section {
                    Button("退出登录", role: .destructive) {
                        showSignOutConfirm = true
                    }
                }
            }
        }
        .formStyle(.grouped)
        .confirmationDialog("确定退出登录？", isPresented: $showSignOutConfirm, titleVisibility: .visible) {
            Button("退出登录", role: .destructive) {
                Task {
                    await PushNotificationManager.shared.unregisterCurrentDevice(apiClient: authManager.apiClient)
                    BackgroundHotMonitor.stopMacPolling()
                    syncEngine.clearLocalCache()
                    authManager.signOut()
                }
            }
            Button("取消", role: .cancel) {}
        }
    }
}

private struct MacGeneralReadingSettingsTab: View {
    @AppStorage("feedwise.showMenuBarExtra") private var showMenuBarExtra = true
    @State private var fontSize: Double = AppPreferences.readerFontSize

    var body: some View {
        Form {
            Section("阅读排版") {
                Stepper(value: $fontSize, in: 13...28, step: 1) {
                    LabeledContent("正文字号", value: "\(Int(fontSize)) px")
                }
                .onChange(of: fontSize) { _, newValue in
                    AppPreferences.readerFontSize = newValue
                }
                LabeledContent("阅读进度策略", value: "1%–94% 自动恢复，≥ 95% 从头开始")
            }

            Section("菜单栏") {
                Toggle("在系统菜单栏显示 Feedwise 图标", isOn: $showMenuBarExtra)
                    .onChange(of: showMenuBarExtra) { _, visible in
                        MacStatusBarController.shared.setVisible(visible)
                    }
            }

            Section("键盘快捷键") {
                LabeledContent("下一篇 / 上一篇", value: "J / K（或 ⌘↓ / ⌘↑）")
                LabeledContent("标为已读 / 未读", value: "M（或 ⇧⌘M）")
                LabeledContent("星标 / 取消星标", value: "S（或 ⇧⌘S）")
                LabeledContent("打开原网页", value: "O（或 ⇧⌘O）")
                LabeledContent("切换原文 / 全文", value: "F（或 ⇧⌘F）")
                LabeledContent("同步 / 搜索 / 新建订阅", value: "⌘R / ⌘F / ⌘N")
                LabeledContent("调整字号", value: "⌘= / ⌘-")
            }
        }
        .formStyle(.grouped)
    }
}
#endif
