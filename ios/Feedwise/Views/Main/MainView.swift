import SwiftUI

/// Tabs on iPhone, columns on iPad. Both draw the same workspace, so resizing an iPad window
/// from one to the other keeps the page, the list and the open article.
struct MainView: View {
    let authManager: AuthManager
    @Bindable var workspace: ReadingWorkspace
    @Environment(\.horizontalSizeClass) private var sizeClass

    var body: some View {
        Group {
            if sizeClass == .regular {
                PadLayout(authManager: authManager, workspace: workspace)
            } else {
                PhoneLayout(authManager: authManager, workspace: workspace)
            }
        }
        .sheet(item: $workspace.subscribeDraft) { draft in
            SubscribeSheet(workspace: workspace, url: draft.url)
        }
        .alert(
            "操作未完成",
            isPresented: Binding(
                get: { workspace.errorMessage != nil },
                set: { if !$0 { workspace.errorMessage = nil } }
            )
        ) {
            Button("好") {}
        } message: {
            Text(workspace.errorMessage ?? "")
        }
    }
}

private struct PhoneLayout: View {
    private enum Tab: Hashable {
        case reading, hot, ai, market, settings
    }

    private enum Route: Hashable {
        case list, article
    }

    let authManager: AuthManager
    @Bindable var workspace: ReadingWorkspace
    @State private var isListOpen = false

    var body: some View {
        TabView(selection: tab) {
            readingStack
                .tabItem { Label("阅读", systemImage: "newspaper") }
                .tag(Tab.reading)
            HotBoardsView(apiClient: workspace.apiClient)
                .tabItem { Label("热榜", systemImage: "flame") }
                .tag(Tab.hot)
            AIChatView(
                apiClient: workspace.apiClient,
                syncEngine: workspace.syncEngine,
                onOpenArticle: { workspace.openArticle(id: $0) }
            )
            .tabItem { Label("AI 助手", systemImage: "sparkles") }
            .tag(Tab.ai)
            MarketView(apiClient: workspace.apiClient)
                .tabItem { Label("行情", systemImage: "chart.line.uptrend.xyaxis") }
                .tag(Tab.market)
            SettingsView(authManager: authManager, workspace: workspace, syncEngine: workspace.syncEngine)
                .tabItem { Label("设置", systemImage: "gearshape") }
                .tag(Tab.settings)
        }
    }

    private var readingStack: some View {
        NavigationStack(path: path) {
            SidebarView(workspace: workspace, syncEngine: workspace.syncEngine, selection: Binding(
                get: { isListOpen ? workspace.readingPage : nil },
                set: { if let page = $0 { open(page) } }
            ))
            .listStyle(.insetGrouped)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("搜索", systemImage: "magnifyingglass") {
                        open(.reader(.all))
                        workspace.isSearchPresented = true
                    }
                }
            }
            .navigationDestination(for: Route.self) { route in
                switch route {
                case .list:
                    ArticleListView(workspace: workspace, timeline: workspace.timeline, syncEngine: workspace.syncEngine)
                case .article:
                    ArticlePage(workspace: workspace, reader: workspace.reader, isCompact: true)
                        .toolbar(.hidden, for: .tabBar)
                }
            }
        }
    }

    private func open(_ page: WorkspacePage) {
        workspace.enter(page)
        isListOpen = true
    }

    /// The stack follows the workspace, which also opens articles from links and citations.
    private var path: Binding<[Route]> {
        Binding(
            get: { (isListOpen ? [.list] : []) + (workspace.selectedArticleId != nil ? [.article] : []) },
            set: { routes in
                if !routes.contains(.article), workspace.selectedArticleId != nil { workspace.closeArticle() }
                isListOpen = routes.contains(.list)
            }
        )
    }

    private var tab: Binding<Tab> {
        Binding(
            get: {
                if workspace.isShowingSettings { return .settings }
                switch workspace.selection {
                case .reader, .picks: return .reading
                case .hot: return .hot
                case .ai: return .ai
                case .market: return .market
                }
            },
            set: { tab in
                workspace.isShowingSettings = tab == .settings
                switch tab {
                case .reading: workspace.select(workspace.readingPage)
                case .hot: workspace.select(.hot)
                case .ai: workspace.select(.ai)
                case .market: workspace.select(.market)
                case .settings: break
                }
            }
        )
    }
}

private struct PadLayout: View {
    let authManager: AuthManager
    @Bindable var workspace: ReadingWorkspace

    var body: some View {
        Group {
            // A split view cannot drop its middle column, so pages without a list get their own.
            if workspace.isReading {
                NavigationSplitView {
                    sidebar
                } content: {
                    ArticleListView(workspace: workspace, timeline: workspace.timeline, syncEngine: workspace.syncEngine)
                        .navigationSplitViewColumnWidth(min: 300, ideal: 350, max: 440)
                } detail: {
                    ArticlePage(workspace: workspace, reader: workspace.reader, isCompact: false)
                }
            } else {
                NavigationSplitView {
                    sidebar
                } detail: {
                    page
                }
            }
        }
        .navigationSplitViewStyle(.balanced)
        .sheet(isPresented: $workspace.isShowingSettings) {
            SettingsView(authManager: authManager, workspace: workspace, syncEngine: workspace.syncEngine, isSheet: true)
        }
    }

    private var sidebar: some View {
        SidebarView(
            workspace: workspace,
            syncEngine: workspace.syncEngine,
            selection: Binding(get: { workspace.selection }, set: { if let page = $0 { workspace.select(page) } }),
            showsOtherPages: true
        )
        .listStyle(.sidebar)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("设置", systemImage: "gearshape") { workspace.isShowingSettings = true }
            }
        }
    }

    @ViewBuilder
    private var page: some View {
        switch workspace.selection {
        case .reader, .picks:
            EmptyView()
        case .hot:
            HotBoardsView(apiClient: workspace.apiClient)
        case .ai:
            AIChatView(
                apiClient: workspace.apiClient,
                syncEngine: workspace.syncEngine,
                onOpenArticle: { workspace.openArticle(id: $0) }
            )
        case .market:
            MarketView(apiClient: workspace.apiClient)
        }
    }
}
