import SwiftUI

struct ArticleListView: View {
    @Bindable var workspace: ReadingWorkspace
    let timeline: ArticleTimeline
    let syncEngine: SyncEngine
    @AppStorage(ArticleRow.compactKey) private var isCompact = false

    /// Naming the feed on every row is noise when the list is about a single one.
    private var showsFeed: Bool {
        if case .reader(.feed) = workspace.readingPage { return false }
        return true
    }

    var body: some View {
        ScrollViewReader { proxy in
            List(selection: Binding(
                get: { workspace.selectedArticleId },
                set: { if let id = $0 { workspace.selectArticle(id: id) } }
            )) {
                ForEach(timeline.groups) { group in
                    Section(group.title) {
                        ForEach(group.articles) { row($0) }
                    }
                }
                if timeline.canLoadMore, !timeline.articles.isEmpty { loadMoreRow }
            }
            .listStyle(.plain)
            .onChange(of: workspace.selectedArticleId) { _, id in
                if let id { proxy.scrollTo(id) }
            }
            .onChange(of: timeline.query) {
                if let first = timeline.articles.first { proxy.scrollTo(first.id, anchor: .bottom) }
            }
        }
        .overlay { if timeline.articles.isEmpty { emptyState } }
        .navigationTitle(workspace.readingPage.title)
        .navigationBarTitleDisplayMode(.inline)
        .searchable(
            text: $workspace.searchText,
            isPresented: $workspace.isSearchPresented,
            prompt: workspace.searchPrompt
        )
        .refreshable {
            // The pull gesture's own task is cancelled as soon as the list redraws.
            await Task { await workspace.refresh() }.value
        }
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button("全部标为已读", systemImage: "checkmark.circle") { workspace.isConfirmingMarkAllRead = true }
                    .disabled(workspace.markAllReadScope == nil)
                    .confirmationDialog(
                        "将「\(workspace.readingPage.title)」全部标为已读？",
                        isPresented: $workspace.isConfirmingMarkAllRead,
                        titleVisibility: .visible
                    ) {
                        Button("全部标为已读") {
                            if let scope = workspace.markAllReadScope { workspace.markAllRead(in: scope) }
                        }
                        Button("取消", role: .cancel) {}
                    }
                Menu("列表选项", systemImage: "line.3.horizontal.decrease") {
                    Toggle("只看未读", isOn: Binding(
                        get: { workspace.hidesRead },
                        set: { workspace.setUnreadOnly($0) }
                    ))
                    .disabled(!workspace.canToggleUnreadOnly)
                    Toggle("紧凑列表", isOn: $isCompact)
                }
            }
        }
    }

    private func row(_ article: CachedArticle) -> some View {
        ArticleRow(article: article, isCompact: isCompact, showsFeed: showsFeed)
            .tag(article.id)
            .id(article.id)
            .swipeActions(edge: .leading) {
                Button { workspace.toggleRead(article) } label: {
                    Label(article.isRead ? "未读" : "已读", systemImage: article.isRead ? "circle.fill" : "circle")
                }
                .tint(.blue)
            }
            .swipeActions(edge: .trailing) {
                Button { workspace.toggleStar(article) } label: {
                    Label(article.isStarred ? "取消星标" : "星标", systemImage: article.isStarred ? "star.slash" : "star")
                }
                .tint(.orange)
            }
            .contextMenu {
                Button(article.isRead ? "标为未读" : "标为已读", systemImage: article.isRead ? "circle.fill" : "circle") {
                    workspace.toggleRead(article)
                }
                Button(article.isStarred ? "取消星标" : "加星标", systemImage: article.isStarred ? "star.slash" : "star") {
                    workspace.toggleStar(article)
                }
                if let raw = article.url, let url = URL(string: raw) {
                    Divider()
                    Button("在浏览器中打开", systemImage: "safari") { workspace.openInBrowser(article) }
                    Button("拷贝链接", systemImage: "doc.on.doc") { PlatformClipboard.copy(raw) }
                    ShareLink("共享…", item: url)
                }
            }
    }

    private var loadMoreRow: some View {
        HStack {
            Spacer()
            if timeline.errorMessage != nil {
                Button("加载失败，点按重试") { Task { await timeline.loadMore() } }
                    .buttonStyle(.borderless)
            } else {
                ProgressView()
            }
            Spacer()
        }
        .padding(.vertical, 8)
        .listRowSeparator(.hidden)
        .selectionDisabled()
        // A new identity after each page, so it fires again while still in view.
        .id("load-more-\(timeline.articles.count)")
        .onAppear { Task { await timeline.loadMore() } }
    }

    @ViewBuilder
    private var emptyState: some View {
        if let error = timeline.errorMessage {
            ContentUnavailableView {
                Label("加载失败", systemImage: "wifi.exclamationmark")
            } description: {
                Text(error)
            } actions: {
                Button("重试") { Task { await timeline.loadMore() } }
            }
        } else if timeline.isLoading || syncEngine.isSyncing {
            ProgressView()
        } else if !timeline.query.search.isEmpty {
            ContentUnavailableView(
                "没有找到「\(timeline.query.search)」",
                systemImage: "magnifyingglass",
                description: Text("换个关键词，或到「全部文章」里搜索。")
            )
        } else {
            ContentUnavailableView(
                workspace.hidesRead ? "都读完了" : "还没有文章",
                systemImage: workspace.hidesRead ? "checkmark.circle" : "tray"
            )
            // Let a pull to refresh reach the list underneath.
            .allowsHitTesting(false)
            // Everything cached is read, but there may be older unread articles on the server.
            .onAppear { Task { await timeline.loadMore() } }
        }
    }
}
