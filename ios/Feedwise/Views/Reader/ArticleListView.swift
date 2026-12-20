import SwiftData
import SwiftUI

struct ArticleListView: View {
    let destination: FeedDestination
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine

    @Query(
        filter: #Predicate<CachedArticle> { !$0.isHidden },
        sort: \CachedArticle.sortDate,
        order: .reverse
    )
    private var allArticles: [CachedArticle]

    @State private var unreadOnly: Bool = false
    @State private var showMarkAllConfirm = false

    init(destination: FeedDestination, apiClient: APIClient, syncEngine: SyncEngine) {
        self.destination = destination
        self.apiClient = apiClient
        self.syncEngine = syncEngine
        if case .unread = destination {
            self._unreadOnly = State(initialValue: true)
        }
    }

    private var title: String {
        switch destination {
        case .all: return "全部文章"
        case .unread: return "未读"
        case .starred: return "星标收藏"
        case .view(let v):
            switch v {
            case "social": return "社交"
            case "picture": return "图片"
            case "video": return "视频"
            case "audio": return "音频"
            default: return "文章"
            }
        case .folder(_, let name): return name
        case .feed(_, let name): return name
        }
    }

    private var filtered: [CachedArticle] {
        allArticles.filter { article in
            if unreadOnly && article.isRead { return false }
            switch destination {
            case .all, .unread: return true
            case .starred: return article.isStarred
            case .view(let v): return article.view == v
            case .folder: return true
            case .feed(let feedId, _): return article.feedId == feedId
            }
        }
    }

    private var markAllFeedId: String? {
        if case .feed(let feedId, _) = destination { return feedId }
        return nil
    }

    var body: some View {
        List {
            if filtered.isEmpty {
                ContentUnavailableView(
                    unreadOnly ? "没有未读文章" : "暂无文章",
                    systemImage: unreadOnly ? "checkmark.circle" : "tray",
                    description: Text("下拉刷新同步最新内容")
                )
                .listRowBackground(Color.clear)
            } else {
                ForEach(filtered) { article in
                    NavigationLink {
                        ArticleDetailView(
                            article: article,
                            apiClient: apiClient,
                            syncEngine: syncEngine
                        )
                    } label: {
                        ArticleRowView(article: article)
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
        .listStyle(.plain)
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable {
            await syncEngine.sync()
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Toggle("仅看未读", isOn: $unreadOnly)
                    if case .starred = destination {} else {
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
                Task {
                    try? await apiClient.markAllRead(feedId: markAllFeedId)
                    for item in filtered where !item.isRead {
                        item.isRead = true
                    }
                    await syncEngine.sync()
                }
            }
            Button("取消", role: .cancel) {}
        }
    }
}
