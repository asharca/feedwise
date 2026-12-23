#if os(macOS)
import SwiftUI

struct MacArticleListView: View {
    @Bindable var workspace: ReadingWorkspace
    @Bindable var timeline: ArticleTimeline
    @AppStorage(ArticleRow.compactKey) private var isCompact = false

    /// Naming the feed on every row is noise when the list is about a single one.
    private var showsFeed: Bool {
        if case .reader(.feed) = workspace.selection { return false }
        return true
    }

    var body: some View {
        // A list that starts out empty keeps placeholder heights for the rows that arrive later.
        if timeline.articles.isEmpty {
            emptyState.frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            list
        }
    }

    private var list: some View {
        ScrollViewReader { proxy in
            List(selection: Binding(
                get: { workspace.selectedArticleId },
                // Clicking empty space clears the selection; keep the open article selected instead.
                set: { if let id = $0 { workspace.selectArticle(id: id) } }
            )) {
                ForEach(timeline.groups) { group in
                    Section(group.title) {
                        ForEach(group.articles) { row($0) }
                    }
                }
                if timeline.canLoadMore { loadMoreRow }
            }
            .listStyle(.inset)
            .onChange(of: workspace.selectedArticleId) { _, id in
                if let id { proxy.scrollTo(id) }
            }
            .onChange(of: timeline.query) {
                if let first = timeline.articles.first { proxy.scrollTo(first.id, anchor: .bottom) }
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
                Button(article.isRead ? "标为未读" : "标为已读") { workspace.toggleRead(article) }
                Button(article.isStarred ? "取消星标" : "加星标") { workspace.toggleStar(article) }
                if let raw = article.url, let url = URL(string: raw) {
                    Divider()
                    Button("在浏览器中打开") { NSWorkspace.shared.open(url) }
                    Button("拷贝链接") { PlatformClipboard.copy(raw) }
                    ShareLink("共享…", item: url)
                }
            }
    }

    private var loadMoreRow: some View {
        HStack {
            Spacer()
            if let error = timeline.errorMessage {
                Button("加载失败，点按重试") { Task { await timeline.loadMore() } }
                    .buttonStyle(.link)
                    .help(error)
            } else {
                ProgressView().controlSize(.small)
            }
            Spacer()
        }
        .padding(.vertical, 8)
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
        } else if timeline.isLoading || workspace.syncEngine.isSyncing {
            ProgressView()
        } else if !timeline.query.search.isEmpty {
            ContentUnavailableView(
                "没有找到「\(timeline.query.search)」",
                systemImage: "magnifyingglass",
                description: Text("换个关键词，或切换到「全部文章」再搜索。")
            )
        } else {
            let hidesRead = timeline.query.unreadOnly || timeline.query.source == .feeds(.unread)
            ContentUnavailableView(
                hidesRead ? "都读完了" : "还没有文章",
                systemImage: hidesRead ? "checkmark.circle" : "tray"
            )
            // Everything cached is read, but there may be older unread articles on the server.
            .onAppear { Task { await timeline.loadMore() } }
        }
    }
}
#endif
