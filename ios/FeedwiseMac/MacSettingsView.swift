#if os(macOS)
import SwiftData
import SwiftUI

struct MacSettingsView: View {
    @Bindable var authManager: AuthManager
    let workspace: ReadingWorkspace

    var body: some View {
        TabView {
            MacAccountSyncSettingsTab(authManager: authManager, workspace: workspace, syncEngine: workspace.syncEngine)
                .tabItem { Label("账号与同步", systemImage: "person.crop.circle") }

            MacReadingSettingsTab()
                .tabItem { Label("阅读", systemImage: "book") }

            NavigationStack {
                if authManager.currentUser != nil {
                    NotificationChannelsView(apiClient: workspace.apiClient)
                } else {
                    Text("请先在主窗口登录。")
                }
            }
            .tabItem { Label("即时提醒与渠道", systemImage: "bell.and.waves.left.and.right") }

            MacUpdateSettingsTab()
                .tabItem { Label("更新", systemImage: "arrow.down.circle") }

            MacShortcutsTab()
                .tabItem { Label("快捷键", systemImage: "keyboard") }
        }
        .frame(width: 580, height: 480)
    }
}

private struct MacAccountSyncSettingsTab: View {
    @Bindable var authManager: AuthManager
    let workspace: ReadingWorkspace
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
                if !pendingMutations.isEmpty {
                    LabeledContent("等待同步", value: "\(pendingMutations.count) 项")
                }
                ClearCacheButton(syncEngine: syncEngine, pendingCount: pendingMutations.count)
                    .labelStyle(.titleOnly)
                    .disabled(syncEngine.isSyncing || authManager.currentUser == nil)
            }

            if !failingFeeds.isEmpty {
                Section("暂时无法更新的订阅源") {
                    ForEach(failingFeeds) { feed in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(feed.title)
                                .font(.subheadline.weight(.medium))
                            Text("连续失败 \(feed.consecutiveFailures) 次")
                                .font(.caption)
                                .foregroundStyle(Color.fwWarning)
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
                Task { await workspace.signOut(authManager) }
            }
            Button("取消", role: .cancel) {}
        }
    }
}

private struct MacReadingSettingsTab: View {
    @AppStorage(ArticleRow.compactKey) private var isCompact = false
    @AppStorage(MacStatusBarController.showMenuBarExtraKey) private var showMenuBarExtra = true

    var body: some View {
        Form {
            Section("文章列表") {
                Toggle("紧凑列表（不显示摘要和图片）", isOn: $isCompact)
            }
            Section("菜单栏") {
                Toggle("在系统菜单栏显示未读数", isOn: $showMenuBarExtra)
                    .onChange(of: showMenuBarExtra) { _, visible in
                        MacStatusBarController.shared.setVisible(visible)
                    }
            }
        }
        .formStyle(.grouped)
    }
}

private struct MacUpdateSettingsTab: View {
    @State private var checks = MacUpdater.shared.checksAutomatically
    @State private var downloads = MacUpdater.shared.downloadsAutomatically

    var body: some View {
        Form {
            Section("更新") {
                LabeledContent("当前版本", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")
                Toggle("自动检查更新", isOn: $checks)
                    .onChange(of: checks) { _, value in MacUpdater.shared.checksAutomatically = value }
                Toggle("自动下载，并在退出应用时安装", isOn: $downloads)
                    .onChange(of: downloads) { _, value in MacUpdater.shared.downloadsAutomatically = value }
                    .disabled(!checks)
                Button("立即检查") { MacUpdater.shared.checkForUpdates() }
            }
        }
        .formStyle(.grouped)
    }
}

private struct MacShortcutsTab: View {
    var body: some View {
        Form {
            Section("阅读") {
                LabeledContent("向下翻页，读完后跳到下一篇未读", value: "空格")
                LabeledContent("向上翻页", value: "⇧ 空格")
                LabeledContent("下一篇 / 上一篇", value: "J / K（或 ⌘↓ / ⌘↑）")
                LabeledContent("下一篇未读", value: "N（或 ⌥⌘↓）")
                LabeledContent("标为读完 / 未读完", value: "M（或 ⇧⌘M）")
                LabeledContent("保留进度并标为未读完", value: "⇧M（或 ⌥⇧⌘M）")
                LabeledContent("加星标 / 取消星标", value: "S（或 ⇧⌘S）")
                LabeledContent("显示 / 隐藏全文", value: "F（或 ⇧⌘F）")
                LabeledContent("在浏览器中打开", value: "O（或 ⇧⌘O）")
                LabeledContent("放大 / 缩小字号", value: "⌘= / ⌘-")
            }
            Section("通用") {
                LabeledContent("搜索当前列表", value: "⌘F")
                LabeledContent("添加订阅 / 立即同步", value: "⌘N / ⌘R")
                LabeledContent("全部标为已读", value: "⇧⌘A")
                LabeledContent("前往各个页面", value: "⌘1 – ⌘7")
            }
        }
        .formStyle(.grouped)
    }
}
#endif
