import Foundation
import Observation
import SwiftData
#if os(macOS)
import AppKit
#else
import UIKit
#endif

enum WorkspacePage: Hashable {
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

/// Navigation and commands of the app, whatever screens a platform draws around them. Menus,
/// shortcuts, toolbars and deep links all act through here. On the Mac it outlives the window.
@MainActor
@Observable
final class ReadingWorkspace {
    private static let unreadOnlyKey = "feedwise.mac.unreadOnly"
    private static let syncInterval: Duration = .seconds(5 * 60)

    let apiClient: APIClient
    let syncEngine: SyncEngine
    let timeline: ArticleTimeline
    let reader: ArticleReader

    private(set) var selection: WorkspacePage = .reader(.unread)
    /// The latest page with an article list. It stays as it was while another page is showing.
    private(set) var readingPage: WorkspacePage = .reader(.unread)
    private(set) var selectedArticleId: String?
    private(set) var unreadOnly = UserDefaults.standard.bool(forKey: unreadOnlyKey)

    var searchText = "" { didSet { if searchText != oldValue { scheduleSearch() } } }
    var isSearchPresented = false
    var subscribeDraft: SubscribeDraft?
    var isConfirmingMarkAllRead = false
    /// iPhone and iPad only; the Mac has a settings window.
    var isShowingSettings = false
    var errorMessage: String?

    /// Where the open article was linked from, to go back there when it closes.
    @ObservationIgnored private var articleOrigin: WorkspacePage?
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
    }

    // MARK: - Lifecycle

    /// Runs until sign-out, independent of any window: the Mac menu bar count must stay current.
    func start() {
        guard syncTask == nil else { return }
        DeepLinkRouter.shared.linkHandler = { [weak self] link in self?.open(link) }
        PushNotificationManager.shared.start(apiClient: apiClient)
        syncTask = Task { [weak self] in
            await self?.syncEngine.sync()
            while !Task.isCancelled {
                try? await Task.sleep(for: Self.syncInterval)
                guard !Task.isCancelled else { return }
                await self?.syncEngine.sync()
            }
        }
    }

    func stop() {
        DeepLinkRouter.shared.linkHandler = nil
        DeepLinkRouter.shared.hotDestination = .boards(source: nil, url: nil, notifications: false)
        DeepLinkRouter.shared.marketAsset = nil
        PushNotificationManager.shared.stop()
        syncTask?.cancel()
        syncTask = nil
        reader.endSession()
        selectedArticleId = nil
        articleOrigin = nil
    }

    func signOut(_ authManager: AuthManager) async {
        stop()
        await syncEngine.flushMutations()
        await PushNotificationManager.shared.unregisterCurrentDevice(apiClient: apiClient)
        syncEngine.clearLocalCache()
        select(.reader(.unread))
        isShowingSettings = false
        authManager.signOut()
    }

    func didBecomeActive() {
        let isFresh = syncEngine.lastSyncedAt.map { Date().timeIntervalSince($0) < 30 } ?? false
        guard syncTask != nil else { return }
        Task { await PushNotificationManager.shared.refresh() }
        if !isFresh { Task { await syncEngine.sync() } }
    }

    #if os(iOS)
    /// The app may be suspended any moment now, so send what was read and refresh the widgets first.
    func didEnterBackground() {
        reader.flushProgress()
        syncEngine.updateWidgetSnapshot()

        let app = UIApplication.shared
        var assertion = UIBackgroundTaskIdentifier.invalid
        func end() {
            app.endBackgroundTask(assertion)
            assertion = .invalid
        }
        assertion = app.beginBackgroundTask { end() }
        Task {
            await syncEngine.flushMutations()
            end()
        }
    }
    #endif

    // MARK: - Navigation

    var isReading: Bool { selection.timelineSource != nil }

    func select(_ item: WorkspacePage) {
        guard item != selection else { return }
        selection = item
        if isReading, item != readingPage { showReadingPage(item) }
    }

    /// Select a page anew, clearing out what has been read since if it is the one already open.
    func enter(_ page: WorkspacePage) {
        guard page == readingPage else { return select(page) }
        select(page)
        searchText = ""
        isSearchPresented = false
        applyQuery()
        dropReadArticles()
    }

    private func showReadingPage(_ page: WorkspacePage) {
        readingPage = page
        searchTask?.cancel()
        searchText = ""
        isSearchPresented = false
        selectedArticleId = nil
        articleOrigin = nil
        reader.close()
        applyQuery()
    }

    func setUnreadOnly(_ value: Bool) {
        unreadOnly = value
        UserDefaults.standard.set(value, forKey: Self.unreadOnlyKey)
        applyQuery()
    }

    /// Whether read articles are left out of the list, by choice or because it is the unread list.
    var hidesRead: Bool { readingPage == .reader(.unread) || (unreadOnly && canToggleUnreadOnly) }
    var canToggleUnreadOnly: Bool { readingPage != .reader(.unread) && readingPage != .picks }

    var searchPrompt: String {
        readingPage == .picks ? "搜索全部文章" : "搜索「\(readingPage.title)」"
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
        guard let source = readingPage.timelineSource else { return }
        let search = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        if source == .picks {
            timeline.show(.init(source: .picks))
        } else {
            timeline.show(.init(source: source, unreadOnly: unreadOnly, search: search))
        }
    }

    func open(_ link: FeedwiseDeepLink) {
        let router = DeepLinkRouter.shared
        isShowingSettings = false
        switch link {
        case .article(let id):
            openArticle(id: id)
        case .radar(let batch):
            subscribeDraft = nil
            router.hotDestination = .radar(batch)
            select(.hot)
        case .market(let asset):
            subscribeDraft = nil
            router.marketAsset = asset
            select(.market)
        case .hot(let sourceKey, let url):
            subscribeDraft = nil
            router.hotDestination = .boards(source: sourceKey, url: url, notifications: false)
            select(.hot)
        case .hotPush:
            router.hotDestination = .boards(source: nil, url: nil, notifications: true)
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
                isShowingSettings = false
                let origin = isReading ? nil : selection
                select(readingPage)
                show(article)
                articleOrigin = origin
            } catch {
                errorMessage = "无法打开文章：\(error.localizedDescription)"
            }
        }
    }

    func openHighlight(_ item: HighlightDTO) async throws {
        let article = try await syncEngine.article(id: item.articleId)
        try Task.checkCancellation()
        select(readingPage)
        show(article)
        reader.revealHighlight(item)
    }

    // MARK: - Articles

    func selectArticle(id: String) {
        guard id != selectedArticleId, let article = timeline.articles.first(where: { $0.id == id }) else { return }
        show(article)
    }

    /// Leave the article for the list, or for the page that linked to it. The reader keeps its
    /// contents: it is still on screen while the page slides away, and reopening is instant.
    func closeArticle() {
        reader.flushProgress()
        selectedArticleId = nil
        if let articleOrigin { select(articleOrigin) }
        articleOrigin = nil
    }

    private func show(_ article: CachedArticle) {
        articleOrigin = nil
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
            #if os(macOS)
            NSSound.beep()
            #else
            reader.announce("没有更多未读文章")
            #endif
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
        if let url = article.url.flatMap(URL.init(string:)) { PlatformURLOpener.open(url) }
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
        guard isReading, case .reader(let destination) = readingPage, destination.allowsMarkAllRead, searchText.isEmpty else { return nil }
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
        let item = WorkspacePage.reader(.feed(feed.feedId, feed.title))
        let renamed = WorkspacePage.reader(.feed(feed.feedId, title))
        perform("重命名失败") {
            try await self.apiClient.renameFeed(subscriptionId: id, title: title)
            await self.syncEngine.sync()
            if self.readingPage == item {
                if self.selection == item { self.selection = renamed }
                self.showReadingPage(renamed)
            }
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
        let item = WorkspacePage.reader(.feed(feed.feedId, feed.title))
        perform("取消订阅失败") {
            try await self.apiClient.unsubscribeFeed(subscriptionId: id)
            if self.readingPage == item {
                if self.selection == item { self.selection = .reader(.unread) }
                self.showReadingPage(.reader(.unread))
            }
            await self.syncEngine.sync()
        }
    }

    private func perform(_ failure: String, _ action: @escaping () async throws -> Void) {
        Task {
            do { try await action() } catch { errorMessage = "\(failure)：\(error.localizedDescription)" }
        }
    }
}
