#if os(iOS)
import SwiftData
import SwiftUI

private enum PadSidebarItem: Hashable {
    case reader(FeedDestination)
    case hot
    case hotPush
    case ai
    case market
    case search
    case settings
}

struct MainTabView: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine

    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var router = DeepLinkRouter.shared
    @State private var selectedPadItem: PadSidebarItem? = .reader(.unread)
    @State private var selectedArticleId: String?
    @State private var deepLinkArticleId: IdentifiableString?

    var body: some View {
        Group {
            if sizeClass == .regular {
                iPadSplitLayout
            } else {
                iPhoneTabLayout
            }
        }
        .onChange(of: router.pendingArticleId) { _, articleId in
            if let articleId, !articleId.isEmpty {
                router.pendingArticleId = nil
                deepLinkArticleId = IdentifiableString(value: articleId)
            }
        }
        .task {
            if let articleId = router.pendingArticleId, !articleId.isEmpty {
                router.pendingArticleId = nil
                deepLinkArticleId = IdentifiableString(value: articleId)
            }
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
        }
    }

    private var iPhoneTabLayout: some View {
        TabView(selection: $router.selectedTab) {
            FeedsListView(apiClient: authManager.apiClient, syncEngine: syncEngine)
                .tabItem {
                    Label("阅读", systemImage: "newspaper")
                }
                .tag(DeepLinkRouter.AppTab.reader)

            HotBoardsView(apiClient: authManager.apiClient)
                .tabItem {
                    Label("热榜", systemImage: "flame")
                }
                .tag(DeepLinkRouter.AppTab.hot)

            AIChatView(apiClient: authManager.apiClient, syncEngine: syncEngine)
                .tabItem {
                    Label("AI 助手", systemImage: "sparkles")
                }
                .tag(DeepLinkRouter.AppTab.ai)

            MarketView(apiClient: authManager.apiClient)
                .tabItem {
                    Label("行情", systemImage: "chart.line.uptrend.xyaxis")
                }
                .tag(DeepLinkRouter.AppTab.market)

            SettingsView(authManager: authManager, syncEngine: syncEngine)
                .tabItem {
                    Label("设置", systemImage: "gearshape")
                }
                .tag(DeepLinkRouter.AppTab.settings)
        }
    }

    private var iPadSplitLayout: some View {
        iPadSplitContent(
            authManager: authManager,
            syncEngine: syncEngine,
            selectedItem: $selectedPadItem,
            selectedArticleId: $selectedArticleId
        )
    }
}

private struct iPadSplitContent: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine
    @Binding var selectedItem: PadSidebarItem?
    @Binding var selectedArticleId: String?

    @Query(sort: \CachedFolder.position) private var folders: [CachedFolder]
    @Query(sort: \CachedFeed.position) private var feeds: [CachedFeed]
    @Query(filter: #Predicate<CachedArticle> { !$0.isHidden }) private var articles: [CachedArticle]

    private var selectedArticle: CachedArticle? {
        guard let selectedArticleId else { return nil }
        return articles.first(where: { $0.id == selectedArticleId })
    }

    private var totalUnread: Int {
        feeds.reduce(0) { $0 + max(0, $1.unreadCount) }
    }

    var body: some View {
        NavigationSplitView {
            List(selection: $selectedItem) {
                Section("阅读") {
                    NavigationLink(value: PadSidebarItem.reader(.unread)) {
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
                    NavigationLink(value: PadSidebarItem.reader(.all)) {
                        Label("全部文章", systemImage: "list.bullet")
                    }
                    NavigationLink(value: PadSidebarItem.reader(.starred)) {
                        Label("星标收藏", systemImage: "star.fill")
                    }
                    NavigationLink(value: PadSidebarItem.reader(.view("picture"))) {
                        Label("图片", systemImage: "photo")
                    }
                    NavigationLink(value: PadSidebarItem.reader(.view("video"))) {
                        Label("视频", systemImage: "play.rectangle")
                    }
                }

                Section("发现与工具") {
                    NavigationLink(value: PadSidebarItem.hot) {
                        Label("热榜", systemImage: "flame")
                    }
                    NavigationLink(value: PadSidebarItem.hotPush) {
                        Label("热点推送", systemImage: "bell.badge")
                    }
                    NavigationLink(value: PadSidebarItem.ai) {
                        Label("AI 助手", systemImage: "sparkles")
                    }
                    NavigationLink(value: PadSidebarItem.market) {
                        Label("行情", systemImage: "chart.line.uptrend.xyaxis")
                    }
                    NavigationLink(value: PadSidebarItem.search) {
                        Label("搜索", systemImage: "magnifyingglass")
                    }
                    NavigationLink(value: PadSidebarItem.settings) {
                        Label("设置", systemImage: "gearshape")
                    }
                }

                if !feeds.isEmpty {
                    Section("订阅源") {
                        ForEach(feeds) { feed in
                            NavigationLink(value: PadSidebarItem.reader(.feed(feed.feedId, feed.title))) {
                                HStack {
                                    Text(feed.title)
                                        .lineLimit(1)
                                    Spacer()
                                    if feed.unreadCount > 0 {
                                        Text("\(feed.unreadCount)")
                                            .font(.caption2.monospacedDigit())
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Feedwise")
        } content: {
            switch selectedItem ?? .reader(.unread) {
            case .reader(let dest):
                ArticleListView(
                    destination: dest,
                    apiClient: authManager.apiClient,
                    syncEngine: syncEngine,
                    selectedArticleId: $selectedArticleId
                )
                .id(dest)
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
            case .search:
                SearchView(
                    apiClient: authManager.apiClient,
                    syncEngine: syncEngine,
                    onSelectArticle: { selectedArticleId = $0.id }
                )
            case .settings:
                SettingsView(authManager: authManager, syncEngine: syncEngine)
            }
        } detail: {
            if let article = selectedArticle {
                ArticleDetailView(article: article, apiClient: authManager.apiClient, syncEngine: syncEngine)
                    .id(article.id)
            } else {
                ContentUnavailableView(
                    "选择一篇文章开始阅读",
                    systemImage: "doc.richtext",
                    description: Text("在左侧列表点击文章即可在此处阅读与收听。")
                )
            }
        }
        .navigationSplitViewStyle(.balanced)
    }
}
#endif
