#if os(macOS)
import SwiftUI

struct MacArticleListView: View {
    static let compactKey = "feedwise.mac.compactList"

    @Bindable var workspace: MacWorkspace
    @Bindable var timeline: ArticleTimeline
    @AppStorage(compactKey) private var isCompact = false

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
        MacArticleRow(article: article, isCompact: isCompact, showsFeed: showsFeed)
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

struct MacArticleRow: View {
    let article: CachedArticle
    let isCompact: Bool
    let showsFeed: Bool

    private var snippet: String? {
        let text = article.aiSummary ?? article.summary
        return text?.isEmpty == false ? text : nil
    }

    private var time: String {
        article.sortDate.formatted(.dateTime.hour().minute())
    }

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Circle()
                .fill(article.isRead ? Color.clear : Color.accentColor)
                .frame(width: 7, height: 7)
                .padding(.top, 5)
                .accessibilityLabel(article.isRead ? "" : "未读")

            VStack(alignment: .leading, spacing: isCompact ? 1 : 3) {
                Text(article.title)
                    // One weight for both states: a title that rewraps on being read leaves its row misshapen.
                    .font(.body.weight(.medium))
                    .foregroundStyle(article.isRead ? .secondary : .primary)
                    .lineLimit(isCompact ? 1 : 2)
                if !isCompact, let snippet {
                    Text(snippet)
                        .font(.callout)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
                metadata
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            if !isCompact, let url = (article.signedImageUrl ?? article.imageUrl).flatMap(URL.init(string:)) {
                RemoteImage(url: url, pixels: 128) { Rectangle().fill(.quaternary) }
                    .frame(width: 60, height: 60)
                    .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                    .accessibilityHidden(true)
            }
        }
        .padding(.vertical, isCompact ? 2 : 5)
    }

    private var metadata: some View {
        HStack(spacing: 5) {
            if article.importance == "high" {
                Text("重要").foregroundStyle(.red)
            }
            if showsFeed, let feed = article.feedTitle {
                Text(feed).lineLimit(1)
            }
            Text(time).monospacedDigit().layoutPriority(1)
            if let percent = ReadProgressPolicy.inProgressPercent(from: article.readProgress) {
                Text("读到 \(percent)%").monospacedDigit().layoutPriority(1)
            }
            if article.isStarred {
                Image(systemName: "star.fill").foregroundStyle(.orange).accessibilityLabel("已加星标")
            }
        }
        .font(.caption)
        .foregroundStyle(.secondary)
    }
}
#endif
