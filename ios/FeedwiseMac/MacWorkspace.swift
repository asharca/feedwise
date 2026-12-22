#if os(macOS)
import AppKit
import Observation
import SwiftData

enum MacSidebarItem: Hashable {
    case reader(FeedDestination)
    case picks
    case hot
    case ai
    case market

    /// What the article list shows, or nil for pages without one.
    var timelineSource: ArticleTimeline.Source? {
        switch self {
        case .reader(let destination): return .feeds(destination)
        case .picks: return .picks
        case .hot, .ai, .market: return nil
        }
    }

    var title: String {
        switch self {
        case .reader(let destination): return destination.title
        case .picks: return "每日精选"
        case .hot: return "热榜"
        case .ai: return "AI 助手"
        case .market: return "行情"
        }
    }
}

struct SubscribeDraft: Identifiable {
    let id = UUID()
    var url = ""
}

/// Navigation and commands of the main window. Menus, shortcuts, the toolbar, the menu bar item
/// and deep links all act through here, and it keeps syncing while the window is closed.
@MainActor
@Observable
final class MacWorkspace {
    private static let unreadOnlyKey = "feedwise.mac.unreadOnly"
    private static let syncInterval: Duration = .seconds(5 * 60)

    let apiClient: APIClient
    let syncEngine: SyncEngine
    let timeline: ArticleTimeline
    let reader: ArticleReader

    private(set) var selection: MacSidebarItem = .reader(.unread)
    private(set) var selectedArticleId: String?
    private(set) var unreadOnly = UserDefaults.standard.bool(forKey: unreadOnlyKey)

    var searchText = "" { didSet { if searchText != oldValue { scheduleSearch() } } }
    var isSearchPresented = false
    var subscribeDraft: SubscribeDraft?
    var isConfirmingMarkAllRead = false
    var errorMessage: String?

    @ObservationIgnored private var searchTask: Task<Void, Never>?
    @ObservationIgnored private var syncTask: Task<Void, Never>?

    init(apiClient: APIClient, syncEngine: SyncEngine, modelContext: ModelContext) {
        self.apiClient = apiClient
        self.syncEngine = syncEngine
        timeline = ArticleTimeline(
            query: .init(source: .feeds(.unread)),
            apiClient: apiClient,
            syncEngine: syncEngine,
            modelContext: modelContext
        )
        reader = ArticleReader(apiClient: apiClient, syncEngine: syncEngine)
        timeline.restart()

        syncEngine.onCacheEvent = { [weak self] event in
            guard let self else { return }
            switch event {
            case .updated:
                timeline.cacheDidUpdate()
            case .willClear:
                timeline.clear()
                reader.close()
                selectedArticleId = nil
            }
        }
        DeepLinkRouter.shared.linkHandler = { [weak self] link in self?.open(link) }
    }

    // MARK: - Lifecycle

    /// Runs until sign-out, independent of the window: the menu bar count must stay current.
    func start() {
        guard syncTask == nil else { return }
        PushNotificationManager.shared.bindAPIClient(apiClient)
        BackgroundHotMonitor.startMacPolling(apiClient: apiClient)
        syncTask = Task { [weak self] in
            await self?.syncEngine.sync()
            if let client = self?.apiClient {
                await PushNotificationManager.shared.syncDeviceRegistrationIfPossible(apiClient: client)
            }
            while !Task.isCancelled {
                try? await Task.sleep(for: Self.syncInterval)
                guard !Task.isCancelled else { return }
                await self?.syncEngine.sync()
            }
        }
    }

    func signOut(_ authManager: AuthManager) async {
        syncTask?.cancel()
        syncTask = nil
        BackgroundHotMonitor.stopMacPolling()
        reader.flushProgress()
        await syncEngine.flushMutations()
        await PushNotificationManager.shared.unregisterCurrentDevice(apiClient: apiClient)
        syncEngine.clearLocalCache()
        select(.reader(.unread))
        authManager.signOut()
    }

    func didBecomeActive() {
        let isFresh = syncEngine.lastSyncedAt.map { Date().timeIntervalSince($0) < 30 } ?? false
        guard syncTask != nil, !isFresh else { return }
        Task {
            await syncEngine.sync()
            await PushNotificationManager.shared.refreshStatus()
        }
    }

    // MARK: - Navigation

    var isReading: Bool { selection.timelineSource != nil }

    func select(_ item: MacSidebarItem) {
        guard item != selection else { return }
        selection = item
        searchTask?.cancel()
        searchText = ""
        isSearchPresented = false
        guard isReading else { return }
        selectedArticleId = nil
        reader.close()
        applyQuery()
    }

    func setUnreadOnly(_ value: Bool) {
        unreadOnly = value
        UserDefaults.standard.set(value, forKey: Self.unreadOnlyKey)
        applyQuery()
    }

    func focusSearch() {
        if !isReading || selection == .picks { select(.reader(.all)) }
        isSearchPresented = true
    }

    private func scheduleSearch() {
        searchTask?.cancel()
        searchTask = Task {
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled else { return }
            applyQuery()
        }
    }

    private func applyQuery() {
        guard let source = selection.timelineSource else { return }
        let search = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        if source == .picks {
            timeline.show(.init(source: .picks))
        } else {
            timeline.show(.init(source: source, unreadOnly: unreadOnly, search: search))
        }
    }

    func open(_ link: FeedwiseDeepLink) {
        let router = DeepLinkRouter.shared
        switch link {
        case .article(let id):
            openArticle(id: id)
        case .hot(let sourceKey, let url):
            router.pendingHotSourceKey = sourceKey
            router.pendingHotURL = url
            select(.hot)
        case .hotPush:
            router.showHotPushRules = true
            select(.hot)
        case .reader:
            select(.reader(.unread))
        case .subscribe(let url):
            subscribeDraft = SubscribeDraft(url: url)
        case .ai:
            select(.ai)
        }
    }

    func openArticle(id: String) {
        Task {
            do {
                let article = try await syncEngine.article(id: id)
                if !isReading { select(.reader(.all)) }
                show(article)
            } catch {
                errorMessage = "无法打开文章：\(error.localizedDescription)"
            }
        }
    }

    // MARK: - Articles

    func selectArticle(id: String) {
        guard id != selectedArticleId, let article = timeline.articles.first(where: { $0.id == id }) else { return }
        show(article)
    }

    private func show(_ article: CachedArticle) {
        selectedArticleId = article.id
        reader.open(article)
        if let index = currentIndex, index + 1 < timeline.articles.count {
            reader.prefetch(timeline.articles[index + 1])
        }
    }

    private var currentIndex: Int? {
        guard let selectedArticleId else { return nil }
        return timeline.articles.firstIndex { $0.id == selectedArticleId }
    }

    func selectNeighbor(offset: Int) {
        let articles = timeline.articles
        guard !articles.isEmpty else { return }
        let index = currentIndex.map { min(articles.count - 1, max(0, $0 + offset)) } ?? 0
        show(articles[index])
        if index >= articles.count - 5 { Task { await timeline.loadMore() } }
    }

    /// The next unread article below the current one, paging in older ones, then wrapping to the top.
    func selectNextUnread() async {
        var start = currentIndex.map { $0 + 1 } ?? 0
        while true {
            let articles = timeline.articles
            if let next = articles.dropFirst(start).first(where: { !$0.isRead }) {
                show(next)
                return
            }
            guard timeline.canLoadMore, !timeline.isLoading else { break }
            start = articles.count
            await timeline.loadMore()
            if timeline.articles.count <= start { break }
        }
        if let first = timeline.articles.first(where: { !$0.isRead && $0.id != selectedArticleId }) {
            show(first)
        } else {
            NSSound.beep()
        }
    }

    /// Space bar: scroll the article, and once at its end move on to the next unread one.
    func pageDownOrAdvance() async {
        guard reader.article != nil else { return await selectNextUnread() }
        if await !reader.scrollPage(forward: true) { await selectNextUnread() }
    }

    func toggleRead(_ article: CachedArticle) {
        syncEngine.updateArticleState(article, isRead: !article.isRead)
    }

    func toggleStar(_ article: CachedArticle) {
        syncEngine.updateArticleState(article, isStarred: !article.isStarred)
    }

    func openInBrowser(_ article: CachedArticle) {
        if let url = article.url.flatMap(URL.init(string:)) { NSWorkspace.shared.open(url) }
    }

    func refresh() async {
        await syncEngine.sync()
        dropReadArticles()
    }

    private func dropReadArticles() {
        timeline.restart(retaining: Set([selectedArticleId].compactMap { $0 }))
    }

    // MARK: - Feeds

    /// The scope a bulk "mark read" would sweep. Search results and picks have none.
    var markAllReadScope: FeedDestination? {
        guard case .reader(let destination) = selection, destination.allowsMarkAllRead, searchText.isEmpty else { return nil }
        return destination
    }

    func markAllRead(in scope: FeedDestination) {
        perform("未能全部标为已读") {
            try await self.syncEngine.markAllRead(in: scope)
            self.dropReadArticles()
        }
    }

    func refreshFeed(_ feed: CachedFeed) {
        let id = feed.subscriptionId
        perform("刷新失败") {
            try await self.apiClient.refreshFeed(subscriptionId: id)
            await self.syncEngine.sync()
        }
    }

    func rename(_ feed: CachedFeed, to title: String) {
        let id = feed.subscriptionId
        let item = MacSidebarItem.reader(.feed(feed.feedId, feed.title))
        let renamed = MacSidebarItem.reader(.feed(feed.feedId, title))
        perform("重命名失败") {
            try await self.apiClient.renameFeed(subscriptionId: id, title: title)
            await self.syncEngine.sync()
            if self.selection == item { self.select(renamed) }
        }
    }

    func move(_ feed: CachedFeed, toFolder folderId: String?) {
        let id = feed.subscriptionId
        perform("移动失败") {
            try await self.apiClient.moveFeed(subscriptionId: id, toFolder: folderId)
            await self.syncEngine.sync()
        }
    }

    func unsubscribe(_ feed: CachedFeed) {
        let id = feed.subscriptionId
        let item = MacSidebarItem.reader(.feed(feed.feedId, feed.title))
        perform("取消订阅失败") {
            try await self.apiClient.unsubscribeFeed(subscriptionId: id)
            if self.selection == item { self.select(.reader(.unread)) }
            await self.syncEngine.sync()
        }
    }

    private func perform(_ failure: String, _ action: @escaping () async throws -> Void) {
        Task {
            do { try await action() } catch { errorMessage = "\(failure)：\(error.localizedDescription)" }
        }
    }
}
#endif
