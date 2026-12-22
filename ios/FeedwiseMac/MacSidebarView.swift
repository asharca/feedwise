#if os(macOS)
import SwiftData
import SwiftUI

struct MacSidebarView: View {
    @Bindable var workspace: MacWorkspace
    @Bindable var syncEngine: SyncEngine

    @Query(sort: \CachedFolder.position) private var folders: [CachedFolder]
    @Query(sort: \CachedFeed.position) private var feeds: [CachedFeed]

    @AppStorage("feedwise.mac.collapsedFolders") private var collapsedFolders = ""
    @State private var renaming: CachedFeed?
    @State private var unsubscribing: CachedFeed?

    private static let mediaViews: [(id: String, icon: String)] = [
        ("picture", "photo"), ("video", "play.rectangle"), ("audio", "headphones"),
    ]

    var body: some View {
        let feedsByFolder = Dictionary(grouping: feeds) { feed in
            folders.contains { $0.id == feed.folderId } ? feed.folderId : nil
        }
        let subscribedViews = Set(feeds.map(\.view))

        List(selection: Binding(
            get: { workspace.selection },
            set: { if let item = $0 { workspace.select(item) } }
        )) {
            Section {
                Label("未读", systemImage: "tray.full")
                    .badge(syncEngine.totalUnreadCount)
                    .tag(MacSidebarItem.reader(.unread))
                Label("每日精选", systemImage: "sun.max").tag(MacSidebarItem.picks)
                Label("全部文章", systemImage: "list.bullet").tag(MacSidebarItem.reader(.all))
                Label("星标收藏", systemImage: "star").tag(MacSidebarItem.reader(.starred))
                ForEach(Self.mediaViews.filter { subscribedViews.contains($0.id) }, id: \.id) { view in
                    let item = MacSidebarItem.reader(.view(view.id))
                    Label(item.title, systemImage: view.icon).tag(item)
                }
            }

            Section("订阅源") {
                ForEach(folders) { folder in
                    let members = feedsByFolder[folder.id] ?? []
                    DisclosureGroup(isExpanded: isExpanded(folder.id)) {
                        ForEach(members) { feedRow($0) }
                    } label: {
                        folderRow(folder, unread: members.reduce(0) { $0 + $1.unreadCount })
                    }
                }
                ForEach(feedsByFolder[nil] ?? []) { feedRow($0) }
            }

            Section("发现") {
                Label("热榜", systemImage: "flame").tag(MacSidebarItem.hot)
                Label("行情", systemImage: "chart.line.uptrend.xyaxis").tag(MacSidebarItem.market)
                Label("AI 助手", systemImage: "sparkles").tag(MacSidebarItem.ai)
            }
        }
        .listStyle(.sidebar)
        .safeAreaInset(edge: .bottom, spacing: 0) { footer }
        .sheet(item: $renaming) { feed in
            RenameSheet(title: feed.title, original: feed.feedTitle ?? feed.url) { workspace.rename(feed, to: $0) }
        }
        .confirmationDialog(
            "取消订阅「\(unsubscribing?.title ?? "")」？",
            isPresented: Binding(get: { unsubscribing != nil }, set: { if !$0 { unsubscribing = nil } }),
            presenting: unsubscribing
        ) { feed in
            Button("取消订阅", role: .destructive) { workspace.unsubscribe(feed) }
            Button("保留", role: .cancel) {}
        } message: { _ in
            Text("它的文章会从所有设备的列表中移除。")
        }
    }

    private func folderRow(_ folder: CachedFolder, unread: Int) -> some View {
        Label(folder.name, systemImage: "folder")
            .badge(unread)
            .tag(MacSidebarItem.reader(.folder(folder.id, folder.name)))
            .contextMenu {
                Button("全部标为已读") { workspace.markAllRead(in: .folder(folder.id, folder.name)) }
                    .disabled(unread == 0)
            }
    }

    private func feedRow(_ feed: CachedFeed) -> some View {
        Label {
            HStack(spacing: 4) {
                Text(feed.title).lineLimit(1)
                if feed.consecutiveFailures > 0 {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.caption2)
                        .foregroundStyle(.orange)
                        .help("连续 \(feed.consecutiveFailures) 次抓取失败：\(feed.lastFetchError ?? "未知错误")")
                        .accessibilityLabel("抓取失败")
                }
            }
        } icon: {
            FeedIcon(feed: feed)
        }
        .badge(max(0, feed.unreadCount))
        .tag(MacSidebarItem.reader(.feed(feed.feedId, feed.title)))
        .contextMenu { feedMenu(feed) }
    }

    @ViewBuilder
    private func feedMenu(_ feed: CachedFeed) -> some View {
        Button("全部标为已读") { workspace.markAllRead(in: .feed(feed.feedId, feed.title)) }
            .disabled(feed.unreadCount <= 0)
        Button("立即抓取") { workspace.refreshFeed(feed) }
        Divider()
        if let url = feed.siteUrl.flatMap(URL.init(string:)) {
            Button("打开网站") { NSWorkspace.shared.open(url) }
        }
        Button("拷贝订阅地址") { PlatformClipboard.copy(feed.url) }
        Divider()
        Button("重命名…") { renaming = feed }
        Menu("移动到") {
            ForEach(folders) { folder in
                Button(folder.name) { workspace.move(feed, toFolder: folder.id) }
                    .disabled(folder.id == feed.folderId)
            }
            Divider()
            Button("不分组") { workspace.move(feed, toFolder: nil) }
                .disabled(feed.folderId == nil)
        }
        Button("取消订阅…", role: .destructive) { unsubscribing = feed }
    }

    private var footer: some View {
        HStack(spacing: 6) {
            Button {
                workspace.subscribeDraft = SubscribeDraft()
            } label: {
                Image(systemName: "plus").frame(width: 22, height: 22).contentShape(Rectangle())
            }
            .help("添加订阅（⌘N）")
            .accessibilityLabel("添加订阅")

            Spacer(minLength: 0)
            syncStatus
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            Spacer(minLength: 0)

            Button {
                Task { await workspace.refresh() }
            } label: {
                ZStack {
                    if syncEngine.isSyncing {
                        ProgressView().controlSize(.small)
                    } else {
                        Image(systemName: "arrow.clockwise")
                    }
                }
                .frame(width: 22, height: 22)
                .contentShape(Rectangle())
            }
            .disabled(syncEngine.isSyncing)
            .help("立即同步（⌘R）")
            .accessibilityLabel("立即同步")
        }
        .buttonStyle(.borderless)
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(.bar)
    }

    @ViewBuilder
    private var syncStatus: some View {
        if let error = syncEngine.lastError {
            Label("同步失败", systemImage: "wifi.exclamationmark")
                .foregroundStyle(.orange)
                .help(error)
        } else if let date = syncEngine.lastSyncedAt {
            TimelineView(.everyMinute) { context in
                let minutes = Int(context.date.timeIntervalSince(date) / 60)
                Text(minutes < 1 ? "刚刚同步" : "\(minutes) 分钟前同步")
            }
        }
    }

    private func isExpanded(_ folderId: String) -> Binding<Bool> {
        let collapsed = Set(collapsedFolders.split(separator: ",").map(String.init))
        return Binding(
            get: { !collapsed.contains(folderId) },
            set: { expanded in
                collapsedFolders = (expanded ? collapsed.subtracting([folderId]) : collapsed.union([folderId]))
                    .sorted().joined(separator: ",")
            }
        )
    }
}

private struct RenameSheet: View {
    @State var title: String
    /// The feed's own name, used again when the field is left empty.
    let original: String
    let onSubmit: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("重命名订阅源").font(.headline)
            TextField(original, text: $title)
                .textFieldStyle(.roundedBorder)
                .onSubmit { submit() }
            HStack {
                Spacer()
                Button("取消", role: .cancel) { dismiss() }.keyboardShortcut(.cancelAction)
                Button("重命名") { submit() }.keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(width: 360)
    }

    private func submit() {
        let trimmed = title.trimmingCharacters(in: .whitespaces)
        onSubmit(trimmed.isEmpty ? original : trimmed)
        dismiss()
    }
}
#endif
