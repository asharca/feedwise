#if os(macOS)
import AppKit
import SwiftData
import SwiftUI

enum MacSidebarItem: Hashable {
    case reader(FeedDestination)
    case hot
    case hotPush
    case ai
    case market
    case search
}

struct MacMainView: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine
    @Bindable var commandsState: ReaderCommandsState

    @Query(sort: \CachedFolder.position) private var folders: [CachedFolder]
    @Query(sort: \CachedFeed.position) private var feeds: [CachedFeed]
    @Query(filter: #Predicate<CachedArticle> { !$0.isHidden }) private var articles: [CachedArticle]

    @State private var selectedSidebar: MacSidebarItem? = .reader(.unread)
    @State private var selectedArticleId: String?
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    @State private var showSubscribeSheet = false
    @State private var newFeedURL = ""
    @State private var subscribeError: String?
    @State private var isSubscribing = false
    @State private var deepLinkArticleId: IdentifiableString?
    @State private var shortcutMonitor = MacKeyShortcutMonitor()

    private var router: DeepLinkRouter { .shared }

    private var totalUnread: Int {
        feeds.reduce(0) { $0 + max(0, $1.unreadCount) }
    }

    private var totalStarred: Int {
        articles.filter(\.isStarred).count
    }

    private var activeArticle: CachedArticle? {
        guard let selectedArticleId else { return nil }
        return articles.first(where: { $0.id == selectedArticleId })
    }

    private var usesThreeColumns: Bool {
        switch selectedSidebar ?? .reader(.unread) {
        case .reader, .search:
            return true
        case .hot, .hotPush, .ai, .market:
            return false
        }
    }

    private let viewOptions: [(id: String, label: String, icon: String)] = [
        ("article", "文章", "doc.text"),
        ("picture", "图片", "photo"),
        ("video", "视频", "play.rectangle"),
        ("audio", "音频", "headphones"),
    ]

    var body: some View {
        splitBody
            .navigationSplitViewStyle(.balanced)
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    Button {
                        Task { await syncEngine.sync() }
                    } label: {
                        if syncEngine.isSyncing {
                            ProgressView()
                                .controlSize(.small)
                        } else {
                            Image(systemName: "arrow.clockwise")
                        }
                    }
                    .help("立即同步 (⌘R)")
                    .disabled(syncEngine.isSyncing)

                    Button {
                        subscribeError = nil
                        newFeedURL = ""
                        showSubscribeSheet = true
                    } label: {
                        Image(systemName: "plus")
                    }
                    .help("添加订阅 (⌘N)")
                }
            }
            .sheet(isPresented: $showSubscribeSheet) {
                addFeedSheet
            }
            .sheet(item: $deepLinkArticleId) { item in
                NavigationStack {
                    RemoteArticleDetailView(
                        articleId: item.value,
                        apiClient: authManager.apiClient,
                        syncEngine: syncEngine
                    )
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("关闭") { deepLinkArticleId = nil }
                        }
                    }
                }
                .frame(minWidth: 720, minHeight: 560)
            }
            .onAppear {
                shortcutMonitor.start(commandsState: commandsState)
                consumeDeepLinks()
            }
            .onDisappear {
                shortcutMonitor.stop()
            }
            .onChange(of: commandsState.navigationRequest) { _, target in
                guard let target else { return }
                commandsState.navigationRequest = nil
                switch target {
                case .unread: selectedSidebar = .reader(.unread)
                case .all: selectedSidebar = .reader(.all)
                case .starred: selectedSidebar = .reader(.starred)
                case .hot: selectedSidebar = .hot
                case .ai: selectedSidebar = .ai
                case .market: selectedSidebar = .market
                case .search: selectedSidebar = .search
                }
            }
            .onChange(of: commandsState.syncToken) { _, _ in
                Task { await syncEngine.sync() }
            }
            .onChange(of: commandsState.addFeedToken) { _, _ in
                subscribeError = nil
                newFeedURL = ""
                showSubscribeSheet = true
            }
            .onChange(of: commandsState.focusSearchToken) { _, _ in
                selectedSidebar = .search
            }
            .onChange(of: router.pendingArticleId) { _, _ in
                consumeDeepLinks()
            }
            .onChange(of: router.pendingHotSourceKey) { _, _ in
                consumeDeepLinks()
            }
            .onChange(of: router.pendingHotURL) { _, _ in
                consumeDeepLinks()
            }
            .onChange(of: router.pendingSubscribeURL) { _, _ in
                consumeDeepLinks()
            }
            .onChange(of: router.showHotPushRules) { _, _ in
                consumeDeepLinks()
            }
            .onChange(of: router.selectedTab) { _, tab in
                switch tab {
                case .reader:
                    if case .reader = selectedSidebar {} else {
                        selectedSidebar = .reader(.unread)
                    }
                case .hot:
                    selectedSidebar = .hot
                case .ai:
                    selectedSidebar = .ai
                case .market:
                    selectedSidebar = .market
                case .settings:
                    break
                }
            }
    }

    @ViewBuilder
    private var splitBody: some View {
        if usesThreeColumns {
            NavigationSplitView(columnVisibility: $columnVisibility) {
                sidebar
                    .navigationSplitViewColumnWidth(min: 210, ideal: 240, max: 300)
            } content: {
                switch selectedSidebar ?? .reader(.unread) {
                case .reader(let dest):
                    ArticleListView(
                        destination: dest,
                        apiClient: authManager.apiClient,
                        syncEngine: syncEngine,
                        selectedArticleId: $selectedArticleId,
                        commands: commandsState
                    )
                    .navigationSplitViewColumnWidth(min: 280, ideal: 340, max: 460)
                case .search:
                    SearchView(
                        apiClient: authManager.apiClient,
                        syncEngine: syncEngine,
                        onSelectArticle: { article in
                            selectedArticleId = article.id
                        }
                    )
                    .navigationSplitViewColumnWidth(min: 280, ideal: 340, max: 460)
                default:
                    EmptyView()
                }
            } detail: {
                if let article = activeArticle {
                    ArticleDetailView(
                        article: article,
                        apiClient: authManager.apiClient,
                        syncEngine: syncEngine,
                        commands: commandsState
                    )
                    .id(article.id)
                } else {
                    ContentUnavailableView(
                        "选择一篇文章开始阅读",
                        systemImage: "doc.richtext",
                        description: Text("在左侧列表点击文章，或按 J / K 键快速切换。")
                    )
                }
            }
        } else {
            NavigationSplitView(columnVisibility: $columnVisibility) {
                sidebar
                    .navigationSplitViewColumnWidth(min: 210, ideal: 240, max: 300)
            } detail: {
                switch selectedSidebar ?? .hot {
                case .hot:
                    HotBoardsView(apiClient: authManager.apiClient)
                case .hotPush:
                    NavigationStack {
                        HotPushRulesView(apiClient: authManager.apiClient)
                    }
                case .ai:
                    AIChatView(apiClient: authManager.apiClient, syncEngine: syncEngine)
                case .market:
                    MarketView(apiClient: authManager.apiClient)
                default:
                    EmptyView()
                }
            }
        }
    }

    private var sidebar: some View {
        List(selection: $selectedSidebar) {
            if let err = syncEngine.lastError {
                Section {
                    HStack(spacing: 6) {
                        Image(systemName: "wifi.exclamationmark")
                            .foregroundStyle(.orange)
                        Text(err)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(2)
                    }
                }
            }

            Section("阅读") {
                NavigationLink(value: MacSidebarItem.reader(.unread)) {
                    HStack {
                        Label("未读", systemImage: "tray.full")
                        Spacer()
                        if totalUnread > 0 {
                            Text("\(totalUnread)")
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                NavigationLink(value: MacSidebarItem.reader(.all)) {
                    HStack {
                        Label("全部文章", systemImage: "list.bullet")
                        Spacer()
                        if !articles.isEmpty {
                            Text("\(articles.count)")
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                NavigationLink(value: MacSidebarItem.reader(.starred)) {
                    HStack {
                        Label("星标收藏", systemImage: "star.fill")
                        Spacer()
                        if totalStarred > 0 {
                            Text("\(totalStarred)")
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }

            Section("视图") {
                ForEach(viewOptions, id: \.id) { opt in
                    NavigationLink(value: MacSidebarItem.reader(.view(opt.id))) {
                        Label(opt.label, systemImage: opt.icon)
                    }
                }
            }

            Section("发现与工具") {
                NavigationLink(value: MacSidebarItem.hot) {
                    Label("热榜", systemImage: "flame")
                }
                NavigationLink(value: MacSidebarItem.hotPush) {
                    Label("热点推送", systemImage: "bell.badge")
                }
                NavigationLink(value: MacSidebarItem.ai) {
                    Label("AI 助手", systemImage: "sparkles")
                }
                NavigationLink(value: MacSidebarItem.market) {
                    Label("行情", systemImage: "chart.line.uptrend.xyaxis")
                }
                NavigationLink(value: MacSidebarItem.search) {
                    Label("搜索", systemImage: "magnifyingglass")
                }
            }

            ForEach(folders) { folder in
                let folderFeeds = feeds.filter { $0.folderId == folder.id }
                if !folderFeeds.isEmpty {
                    Section(folder.name) {
                        NavigationLink(value: MacSidebarItem.reader(.folder(folder.id, folder.name))) {
                            let folderUnread = folderFeeds.reduce(0) { $0 + max(0, $1.unreadCount) }
                            HStack {
                                Label("全部 · \(folder.name)", systemImage: "folder")
                                Spacer()
                                if folderUnread > 0 {
                                    Text("\(folderUnread)")
                                        .font(.caption2.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                        ForEach(folderFeeds) { feed in
                            feedSidebarLink(feed)
                        }
                    }
                }
            }

            let uncategorized = feeds.filter { feed in
                guard let folderId = feed.folderId else { return true }
                return !folders.contains(where: { $0.id == folderId })
            }
            if !uncategorized.isEmpty {
                Section(folders.isEmpty ? "订阅源" : "未分组") {
                    ForEach(uncategorized) { feed in
                        feedSidebarLink(feed)
                    }
                }
            }
        }
        .listStyle(.sidebar)
        .navigationTitle("Feedwise")
    }

    @ViewBuilder
    private func feedSidebarLink(_ feed: CachedFeed) -> some View {
        NavigationLink(value: MacSidebarItem.reader(.feed(feed.feedId, feed.title))) {
            HStack(spacing: 7) {
                feedIcon(feed)
                Text(feed.title)
                    .lineLimit(1)
                if feed.consecutiveFailures > 0 {
                    Image(systemName: "exclamationmark.circle.fill")
                        .font(.caption2)
                        .foregroundStyle(.orange)
                        .help(feed.lastFetchError ?? "抓取失败")
                }
                Spacer(minLength: 4)
                if feed.unreadCount > 0 {
                    Text("\(feed.unreadCount)")
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(.secondary)
                }
            }
        }
        .contextMenu {
            Button {
                Task {
                    try? await authManager.apiClient.refreshFeed(id: feed.feedId)
                    await syncEngine.sync()
                }
            } label: {
                Label("刷新此订阅源", systemImage: "arrow.clockwise")
            }
            if let raw = feed.siteUrl, let url = URL(string: raw) {
                Button {
                    NSWorkspace.shared.open(url)
                } label: {
                    Label("打开网站", systemImage: "safari")
                }
            }
        }
    }

    @ViewBuilder
    private func feedIcon(_ feed: CachedFeed) -> some View {
        if let raw = feed.signedIconUrl ?? feed.iconUrl, let url = URL(string: raw) {
            AsyncImage(url: url) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFill()
                } else {
                    Image(systemName: "dot.radiowaves.left.and.right")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
            .frame(width: 16, height: 16)
            .clipShape(RoundedRectangle(cornerRadius: 4))
        } else {
            Image(systemName: "dot.radiowaves.left.and.right")
                .font(.caption2)
                .foregroundStyle(.secondary)
                .frame(width: 16, height: 16)
        }
    }

    private var addFeedSheet: some View {
        NavigationStack {
            Form {
                Section("订阅 RSS / Atom / RSSHub 链接") {
                    TextField("https://example.com/feed.xml", text: $newFeedURL)
                        .autocorrectionDisabled()
                }
                if let subscribeError {
                    Section {
                        Text(subscribeError)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }
            }
            .formStyle(.grouped)
            .navigationTitle("添加订阅")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { showSubscribeSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSubscribing ? "添加中…" : "订阅") {
                        Task { await submitSubscribe() }
                    }
                    .disabled(isSubscribing || newFeedURL.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .frame(minWidth: 440, minHeight: 220)
    }

    private func consumeDeepLinks() {
        if let articleId = router.pendingArticleId, !articleId.isEmpty {
            router.pendingArticleId = nil
            if articles.contains(where: { $0.id == articleId }) {
                selectedSidebar = .reader(.all)
                selectedArticleId = articleId
            } else {
                deepLinkArticleId = IdentifiableString(value: articleId)
            }
        }
        if let pending = router.pendingSubscribeURL, !pending.isEmpty {
            router.pendingSubscribeURL = nil
            subscribeError = nil
            newFeedURL = pending
            showSubscribeSheet = true
        }
        if router.pendingHotSourceKey != nil || router.pendingHotURL != nil {
            selectedSidebar = .hot
        }
        if router.showHotPushRules {
            router.showHotPushRules = false
            selectedSidebar = .hotPush
        }
    }

    private func submitSubscribe() async {
        let trimmed = newFeedURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        isSubscribing = true
        subscribeError = nil
        defer { isSubscribing = false }
        do {
            let res = try await authManager.apiClient.subscribeFeed(url: trimmed)
            if let err = res.results.first?.error {
                subscribeError = err
                return
            }
            showSubscribeSheet = false
            await syncEngine.sync()
        } catch {
            subscribeError = error.localizedDescription
        }
    }
}
#endif
