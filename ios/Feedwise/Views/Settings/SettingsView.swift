import SwiftData
import SwiftUI

struct SettingsView: View {
    @Bindable var authManager: AuthManager
    let workspace: ReadingWorkspace
    let syncEngine: SyncEngine
    var isSheet = false

    @Query(sort: \CachedFeed.consecutiveFailures, order: .reverse) private var feeds: [CachedFeed]
    @Query private var pendingMutations: [PendingMutation]

    @AppStorage(ArticleRow.compactKey) private var isCompact = false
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
                        Task { await syncEngine.sync() }
                    } label: {
                        Label("清空本地缓存", systemImage: "trash")
                    }
                    .disabled(syncEngine.isSyncing)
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

                Section("正文排版") {
                    ReaderStyleControls(reader: workspace.reader)
                }

                Section("文章列表") {
                    Toggle("紧凑列表（不显示摘要和图片）", isOn: $isCompact)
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
            .toolbar {
                if isSheet {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("完成") { workspace.isShowingSettings = false }
                    }
                }
            }
            .confirmationDialog("确定退出登录？", isPresented: $showSignOutConfirm, titleVisibility: .visible) {
                Button("退出登录", role: .destructive) {
                    Task { await workspace.signOut(authManager) }
                }
                Button("取消", role: .cancel) {}
            }
        }
    }
}
