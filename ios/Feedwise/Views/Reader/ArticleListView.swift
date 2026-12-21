import SwiftData
import SwiftUI

struct ArticleListView: View {
    let destination: FeedDestination
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine
    var selectedArticleId: Binding<String?>? = nil
    var commands: ReaderCommandsState? = nil

    @Query(
        filter: #Predicate<CachedArticle> { !$0.isHidden },
        sort: \CachedArticle.sortDate,
        order: .reverse
    )
    private var allArticles: [CachedArticle]

    @Query(sort: \CachedFeed.position) private var feeds: [CachedFeed]

    @State private var unreadOnly: Bool = false
    @State private var showMarkAllConfirm = false

    init(
        destination: FeedDestination,
        apiClient: APIClient,
        syncEngine: SyncEngine,
        selectedArticleId: Binding<String?>? = nil,
        commands: ReaderCommandsState? = nil
    ) {
        self.destination = destination
        self.apiClient = apiClient
        self.syncEngine = syncEngine
        self.selectedArticleId = selectedArticleId
        self.commands = commands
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
            case "picture": return "图片"
            case "video": return "视频"
            case "audio": return "音频"
            default: return "文章"
            }
        case .folder(_, let name): return name
        case .feed(_, let name): return name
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

    private var markAllFeedId: String? {
        if case .feed(let feedId, _) = destination { return feedId }
        return nil
    }

    private var markAllFolderId: String? {
        if case .folder(let folderId, _) = destination { return folderId }
        return nil
    }

    var body: some View {
        ScrollViewReader { proxy in
            listContent
                .listStyle(.plain)
                .navigationTitle(title)
                .fwInlineNavigationTitle()
                .refreshable {
                    await syncEngine.sync()
                }
                .toolbar {
                    ToolbarItem(placement: .fwTrailing) {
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
                        Task { await markAllInScope() }
                    }
                    Button("取消", role: .cancel) {}
                }
                .onAppear {
                    wireCommands(proxy: proxy)
                }
                .onChange(of: destination) { _, _ in
                    wireCommands(proxy: proxy)
                }
                .onChange(of: filtered.map(\.id)) { _, _ in
                    wireCommands(proxy: proxy)
                }
                .onDisappear {
                    commands?.clearListCallbacks()
                }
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

    private func wireCommands(proxy: ScrollViewProxy) {
        guard let commands, let selectedArticleId else { return }
        commands.onSelectNext = {
            selectRelative(offset: 1, binding: selectedArticleId, proxy: proxy)
        }
        commands.onSelectPrevious = {
            selectRelative(offset: -1, binding: selectedArticleId, proxy: proxy)
        }
        commands.onMarkAllRead = {
            if case .starred = destination { return }
            showMarkAllConfirm = true
        }
    }

    private func selectRelative(offset: Int, binding: Binding<String?>, proxy: ScrollViewProxy) {
        let items = filtered
        guard !items.isEmpty else { return }
        let nextIndex: Int
        if let currentId = binding.wrappedValue,
           let idx = items.firstIndex(where: { $0.id == currentId }) {
            nextIndex = max(0, min(items.count - 1, idx + offset))
        } else {
            nextIndex = offset > 0 ? 0 : items.count - 1
        }
        let targetId = items[nextIndex].id
        binding.wrappedValue = targetId
        withAnimation(.easeOut(duration: 0.15)) {
            proxy.scrollTo(targetId, anchor: .center)
        }
    }

    private func markAllInScope() async {
        try? await apiClient.markAllRead(feedId: markAllFeedId, folderId: markAllFolderId)
        for item in filtered where !item.isRead {
            item.isRead = true
        }
        await syncEngine.sync()
    }
}
