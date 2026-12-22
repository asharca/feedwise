import SwiftData
import SwiftUI

struct ArticleListView: View {
    let destination: FeedDestination
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine
    var selectedArticleId: Binding<String?>? = nil

    @Query(
        filter: #Predicate<CachedArticle> { !$0.isHidden },
        sort: \CachedArticle.sortDate,
        order: .reverse
    )
    private var allArticles: [CachedArticle]

    @Query(sort: \CachedFeed.position) private var feeds: [CachedFeed]

    @State private var unreadOnly: Bool = false
    @State private var showMarkAllConfirm = false
    @State private var markAllError: String?

    init(
        destination: FeedDestination,
        apiClient: APIClient,
        syncEngine: SyncEngine,
        selectedArticleId: Binding<String?>? = nil
    ) {
        self.destination = destination
        self.apiClient = apiClient
        self.syncEngine = syncEngine
        self.selectedArticleId = selectedArticleId
        if case .unread = destination {
            self._unreadOnly = State(initialValue: true)
        }
    }

    private var folderFeedIds: Set<String> {
        if case .folder(let folderId, _) = destination {
            return Set(feeds.filter { $0.folderId == folderId }.map(\.feedId))
        }
        return []
    }

    private var filtered: [CachedArticle] {
        let targetFolderFeeds = folderFeedIds
        return allArticles.filter { article in
            if unreadOnly && article.isRead { return false }
            switch destination {
            case .all, .unread: return true
            case .starred: return article.isStarred
            case .view(let v): return article.view == v
            case .folder: return targetFolderFeeds.contains(article.feedId)
            case .feed(let feedId, _): return article.feedId == feedId
            }
        }
    }

    var body: some View {
        listContent
            .listStyle(.plain)
            .navigationTitle(destination.title)
            .fwInlineNavigationTitle()
            .refreshable {
                await syncEngine.sync()
            }
            .toolbar {
                ToolbarItem(placement: .fwTrailing) {
                    Menu {
                        Toggle("仅看未读", isOn: $unreadOnly)
                        if destination.allowsMarkAllRead {
                            Button(role: .destructive) {
                                showMarkAllConfirm = true
                            } label: {
                                Label("全部标为已读", systemImage: "checkmark.circle")
                            }
                        }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                }
            }
            .confirmationDialog("确定将当前范围全部标为已读？", isPresented: $showMarkAllConfirm, titleVisibility: .visible) {
                Button("全部标为已读", role: .destructive) {
                    Task { await markAllInScope() }
                }
                Button("取消", role: .cancel) {}
            }
            .alert("未能全部标为已读", isPresented: Binding(get: { markAllError != nil }, set: { if !$0 { markAllError = nil } })) {
                Button("好") {}
            } message: {
                Text(markAllError ?? "")
            }
    }

    @ViewBuilder
    private var listContent: some View {
        if let selectedArticleId {
            List(selection: selectedArticleId) {
                if filtered.isEmpty {
                    emptyView
                } else {
                    ForEach(filtered) { article in
                        articleRow(article)
                            .tag(article.id)
                    }
                }
            }
        } else {
            List {
                if filtered.isEmpty {
                    emptyView
                } else {
                    ForEach(filtered) { article in
                        NavigationLink {
                            ArticleDetailView(
                                article: article,
                                apiClient: apiClient,
                                syncEngine: syncEngine
                            )
                        } label: {
                            articleRow(article)
                        }
                        .swipeActions(edge: .leading, allowsFullSwipe: true) {
                            Button {
                                syncEngine.updateArticleState(article, isRead: !article.isRead)
                            } label: {
                                Label(article.isRead ? "标未读" : "标已读", systemImage: article.isRead ? "envelope.badge" : "envelope.open")
                            }
                            .tint(.blue)
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                            Button {
                                syncEngine.updateArticleState(article, isStarred: !article.isStarred)
                            } label: {
                                Label(article.isStarred ? "取消星标" : "星标", systemImage: article.isStarred ? "star.slash" : "star.fill")
                            }
                            .tint(.orange)
                        }
                    }
                }
            }
        }
    }

    private var emptyView: some View {
        ContentUnavailableView(
            unreadOnly ? "没有未读文章" : "暂无文章",
            systemImage: unreadOnly ? "checkmark.circle" : "tray",
            description: Text("下拉刷新同步最新内容")
        )
        .listRowBackground(Color.clear)
    }

    @ViewBuilder
    private func articleRow(_ article: CachedArticle) -> some View {
        ArticleRowView(article: article)
            .id(article.id)
            .contextMenu {
                Button {
                    syncEngine.updateArticleState(article, isRead: !article.isRead)
                } label: {
                    Label(article.isRead ? "标为未读" : "标为已读", systemImage: article.isRead ? "envelope.badge" : "envelope.open")
                }
                Button {
                    syncEngine.updateArticleState(article, isStarred: !article.isStarred)
                } label: {
                    Label(article.isStarred ? "取消星标" : "星标收藏", systemImage: article.isStarred ? "star.slash" : "star.fill")
                }
                if let raw = article.url, let url = URL(string: raw) {
                    Divider()
                    Button {
                        PlatformURLOpener.open(url)
                    } label: {
                        Label("在浏览器中打开", systemImage: "safari")
                    }
                    Button {
                        PlatformClipboard.copy(raw)
                    } label: {
                        Label("复制链接", systemImage: "doc.on.doc")
                    }
                }
            }
    }

    private func markAllInScope() async {
        do {
            try await syncEngine.markAllRead(in: destination)
        } catch {
            markAllError = error.localizedDescription
        }
    }
}
