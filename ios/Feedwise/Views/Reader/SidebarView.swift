import SwiftData
import SwiftUI

/// Every page with an article list: the home screen on iPhone, the sidebar on iPad.
struct SidebarView: View {
    let workspace: ReadingWorkspace
    let syncEngine: SyncEngine
    @Binding var selection: WorkspacePage?
    /// iPhone has tabs for these.
    var showsOtherPages = false

    @Query(sort: \CachedFolder.position) private var folders: [CachedFolder]
    @Query(sort: \CachedFeed.position) private var feeds: [CachedFeed]

    @AppStorage("feedwise.collapsedFolders") private var collapsedFolders = ""
    @State private var renaming: CachedFeed?
    @State private var newTitle = ""
    @State private var unsubscribing: CachedFeed?

    private static let mediaViews: [(id: String, icon: String)] = [
        ("picture", "photo"), ("video", "play.rectangle"), ("audio", "headphones"),
    ]

    var body: some View {
        let feedsByFolder = Dictionary(grouping: feeds) { feed in
            folders.contains { $0.id == feed.folderId } ? feed.folderId : nil
        }
        let subscribedViews = Set(feeds.map(\.view))

        List(selection: $selection) {
            Section {
                Label("未读", systemImage: "tray.full")
                    .badge(syncEngine.totalUnreadCount)
                    .tag(WorkspacePage.reader(.unread))
                Label("每日精选", systemImage: "sun.max").tag(WorkspacePage.picks)
                Label("全部文章", systemImage: "list.bullet").tag(WorkspacePage.reader(.all))
                Label("星标收藏", systemImage: "star").tag(WorkspacePage.reader(.starred))
                HighlightsButton(workspace: workspace)
                ForEach(Self.mediaViews.filter { subscribedViews.contains($0.id) }, id: \.id) { view in
                    let page = WorkspacePage.reader(.view(view.id))
                    Label(page.title, systemImage: view.icon).tag(page)
                }
            } footer: {
                SyncStatus(syncEngine: syncEngine)
            }

            if showsOtherPages {
                Section("发现") {
                    Label("热榜", systemImage: "flame").tag(WorkspacePage.hot)
                    Label("行情", systemImage: "chart.line.uptrend.xyaxis").tag(WorkspacePage.market)
                    Label("AI 助手", systemImage: "sparkles").tag(WorkspacePage.ai)
                }
            }

            if !feeds.isEmpty {
                Section("订阅源") {
                    ForEach(folders) { folder in
                        let members = feedsByFolder[folder.id] ?? []
                        let isExpanded = !collapsed.contains(folder.id)
                        folderRow(folder, unread: members.reduce(0) { $0 + $1.unreadCount }, isExpanded: isExpanded)
                        if isExpanded {
                            ForEach(members) { feedRow($0).padding(.leading, 24) }
                        }
                    }
                    ForEach(feedsByFolder[nil] ?? []) { feedRow($0) }
                }
            }
        }
        .navigationTitle("Feedwise")
        .refreshable {
            // The pull gesture's own task is cancelled as soon as the list redraws.
            await Task { await workspace.refresh() }.value
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("添加订阅", systemImage: "plus") { workspace.subscribeDraft = SubscribeDraft() }
            }
        }
        .alert("重命名订阅源", isPresented: isPresented($renaming), presenting: renaming) { feed in
            let original = feed.feedTitle ?? feed.url
            TextField(original, text: $newTitle)
            Button("取消", role: .cancel) {}
            Button("重命名") {
                let title = newTitle.trimmingCharacters(in: .whitespaces)
                workspace.rename(feed, to: title.isEmpty ? original : title)
            }
        }
        .alert(
            "取消订阅「\(unsubscribing?.title ?? "")」？",
            isPresented: isPresented($unsubscribing),
            presenting: unsubscribing
        ) { feed in
            Button("取消订阅", role: .destructive) { workspace.unsubscribe(feed) }
            Button("保留", role: .cancel) {}
        } message: { _ in
            Text("它的文章会从所有设备的列表中移除。")
        }
    }

    private func isPresented(_ feed: Binding<CachedFeed?>) -> Binding<Bool> {
        Binding(get: { feed.wrappedValue != nil }, set: { if !$0 { feed.wrappedValue = nil } })
    }

    private func folderRow(_ folder: CachedFolder, unread: Int, isExpanded: Bool) -> some View {
        HStack {
            Label(folder.name, systemImage: "folder").lineLimit(1)
            Spacer(minLength: 0)
            Button {
                withAnimation { toggle(folder.id) }
            } label: {
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .rotationEffect(.degrees(isExpanded ? 90 : 0))
                    .frame(width: 32, height: 32)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel(isExpanded ? "收起「\(folder.name)」" : "展开「\(folder.name)」")
        }
        .badge(max(0, unread))
        .tag(WorkspacePage.reader(.folder(folder.id, folder.name)))
        .contextMenu {
            Button("全部标为已读", systemImage: "checkmark.circle") {
                workspace.markAllRead(in: .folder(folder.id, folder.name))
            }
            .disabled(unread <= 0)
        }
    }

    private func feedRow(_ feed: CachedFeed) -> some View {
        Label {
            HStack(spacing: 6) {
                Text(feed.title).lineLimit(1)
                if feed.consecutiveFailures > 0 {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.caption2)
                        .foregroundStyle(Color.fwWarning)
                        .accessibilityLabel("抓取失败")
                }
            }
        } icon: {
            FeedIcon(feed: feed, size: 22)
        }
        .badge(max(0, feed.unreadCount))
        .tag(WorkspacePage.reader(.feed(feed.feedId, feed.title)))
        .contextMenu {
            FeedMenu(
                workspace: workspace,
                feed: feed,
                folders: folders,
                onRename: {
                    newTitle = feed.title
                    renaming = feed
                },
                onUnsubscribe: { unsubscribing = feed }
            )
        }
    }

    private var collapsed: Set<String> {
        Set(collapsedFolders.split(separator: ",").map(String.init))
    }

    private func toggle(_ folderId: String) {
        collapsedFolders = collapsed.symmetricDifference([folderId]).sorted().joined(separator: ",")
    }
}

private struct SyncStatus: View {
    let syncEngine: SyncEngine

    var body: some View {
        if let error = syncEngine.lastError {
            Label("同步失败：\(error)", systemImage: "wifi.exclamationmark").foregroundStyle(Color.fwWarning)
        } else if syncEngine.isSyncing {
            Text("正在同步…")
        } else if let date = syncEngine.lastSyncedAt {
            TimelineView(.everyMinute) { context in
                let minutes = Int(context.date.timeIntervalSince(date) / 60)
                Text(minutes < 1 ? "刚刚同步" : "\(minutes) 分钟前同步")
            }
        }
    }
}
