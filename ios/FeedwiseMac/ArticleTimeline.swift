#if os(macOS)
import Foundation
import Observation
import SwiftData

/// The article list as a stable snapshot. Reading an article changes its row but never removes it,
/// so the reader keeps their place; rows only leave on a new query or an explicit refresh.
@MainActor
@Observable
final class ArticleTimeline {
    enum Source: Hashable {
        case feeds(FeedDestination)
        case picks
    }

    struct Query: Hashable {
        var source: Source
        var unreadOnly = false
        var search = ""

        /// Search results and picks are ordered by the server; everything else comes from the cache.
        fileprivate var isRemote: Bool { source == .picks || !search.isEmpty }
    }

    struct Group: Identifiable {
        let title: String
        let articles: [CachedArticle]
        /// Each day has its own title, and unlike its articles that does not change as new ones arrive.
        var id: String { title }
    }

    /// How far a query has been paged past what sync keeps cached.
    private struct Paging {
        var cursor: String?
        var oldest: Date
        /// Horizon in force when paging began. Once sync moves past it there may be a gap in between.
        let base: Date
    }

    private(set) var query: Query
    private(set) var articles: [CachedArticle] = []
    private(set) var groups: [Group] = []
    private(set) var isLoading = false
    private(set) var errorMessage: String?

    private let apiClient: APIClient
    private let syncEngine: SyncEngine
    private let modelContext: ModelContext
    @ObservationIgnored private var pagings: [Query: Paging] = [:]
    @ObservationIgnored private var remoteCursor: String?
    private var remoteIsComplete = false
    private var oldestShown = Date.distantPast
    /// Identifies the current query's requests, so late answers for another list are ignored.
    @ObservationIgnored private var generation = 0

    init(query: Query, apiClient: APIClient, syncEngine: SyncEngine, modelContext: ModelContext) {
        self.query = query
        self.apiClient = apiClient
        self.syncEngine = syncEngine
        self.modelContext = modelContext
    }

    var canLoadMore: Bool {
        query.isRemote ? !remoteIsComplete : oldestShown > .distantPast
    }

    func contains(_ id: String) -> Bool {
        articles.contains { $0.id == id }
    }

    func show(_ newQuery: Query) {
        guard newQuery != query else { return }
        query = newQuery
        restart()
    }

    /// Rebuild from scratch, dropping rows that no longer match. `retained` survives regardless.
    func restart(retaining retained: Set<String> = []) {
        generation += 1
        isLoading = false
        errorMessage = nil
        if query.isRemote {
            remoteCursor = nil
            remoteIsComplete = false
            setArticles([])
            Task { await loadMore() }
        } else {
            reload(retaining: retained)
        }
    }

    /// Pick up synced changes without disturbing the rows already on screen.
    func cacheDidUpdate() {
        if query.isRemote {
            setArticles(articles.filter { !$0.isHidden })
        } else {
            reload(retaining: Set(articles.map(\.id)))
        }
    }

    func clear() {
        generation += 1
        isLoading = false
        pagings = [:]
        remoteCursor = nil
        remoteIsComplete = true
        oldestShown = .distantPast
        setArticles([])
    }

    func loadMore() async {
        guard !isLoading, canLoadMore else { return }
        let started = generation
        isLoading = true
        errorMessage = nil
        defer { if started == generation { isLoading = false } }
        do {
            if query.isRemote {
                try await loadRemotePage(started)
            } else if case .feeds(let scope) = query.source {
                try await extendCache(scope, started)
            }
        } catch {
            if started == generation { errorMessage = error.localizedDescription }
        }
    }

    private func loadRemotePage(_ started: Int) async throws {
        let items: [SearchArticleDTO]
        let next: String?
        switch query.source {
        case .picks:
            items = try await apiClient.fetchDailyPicks().items
            next = nil
        case .feeds(let scope):
            let page = try await apiClient.fetchArticles(
                in: scope, search: query.search, unreadOnly: query.unreadOnly, cursor: remoteCursor
            )
            items = page.items
            next = page.nextCursor
        }
        guard started == generation else { return }
        remoteCursor = next
        remoteIsComplete = next == nil
        setArticles(articles + syncEngine.cacheListItems(items).filter { !contains($0.id) })
    }

    /// Page the server past the range that sync keeps complete, then reveal it from the cache.
    private func extendCache(_ scope: FeedDestination, _ started: Int) async throws {
        let shown = oldestShown
        var paging = pagings[query] ?? Paging(oldest: shown, base: shown)
        repeat {
            let page = try await apiClient.fetchArticles(
                in: scope, unreadOnly: query.unreadOnly, cursor: paging.cursor, limit: 100
            )
            guard started == generation else { return }
            syncEngine.cacheListItems(page.items)
            paging.cursor = page.nextCursor
            paging.oldest = page.nextCursor == nil ? .distantPast : page.items.last?.sortDate ?? .distantPast
        } while paging.oldest >= shown
        pagings[query] = paging
        reload(retaining: Set(articles.map(\.id)))
    }

    private func reload(retaining retained: Set<String>) {
        guard case .feeds(let scope) = query.source else { return }
        let horizon = AppPreferences.articleHorizon ?? .distantPast
        if let paging = pagings[query], horizon > paging.base { pagings[query] = nil }
        oldestShown = pagings[query]?.oldest ?? horizon

        let descriptor = FetchDescriptor(
            predicate: predicate(for: scope, since: oldestShown),
            sortBy: [SortDescriptor(\CachedArticle.sortDate, order: .reverse), SortDescriptor(\.id, order: .reverse)]
        )
        let hidesRead = query.unreadOnly || scope == .unread
        let found = (try? modelContext.fetch(descriptor)) ?? []
        setArticles(found.filter { article in
            let matches = !(hidesRead && article.isRead) && !(scope == .starred && !article.isStarred)
            return matches || retained.contains(article.id)
        })
    }

    private func predicate(for scope: FeedDestination, since: Date) -> Predicate<CachedArticle> {
        switch scope {
        case .all, .unread, .starred:
            return #Predicate { !$0.isHidden && $0.sortDate >= since }
        case .view(let view):
            return #Predicate { !$0.isHidden && $0.sortDate >= since && $0.view == view }
        case .feed(let feedId, _):
            return #Predicate { !$0.isHidden && $0.sortDate >= since && $0.feedId == feedId }
        case .folder(let folderId, _):
            let feeds = FetchDescriptor<CachedFeed>(predicate: #Predicate { $0.folderId == folderId })
            let feedIds = ((try? modelContext.fetch(feeds)) ?? []).map(\.feedId)
            return #Predicate { !$0.isHidden && $0.sortDate >= since && feedIds.contains($0.feedId) }
        }
    }

    private func setArticles(_ newArticles: [CachedArticle]) {
        let newGroups = query.source == .picks
            ? (newArticles.isEmpty ? [] : [Group(title: "今日精选", articles: newArticles)])
            : Self.group(newArticles, now: Date())
        // Periodic syncs mostly change nothing; don't rebuild the list for those.
        let unchanged = newArticles.map(\.id) == articles.map(\.id) && newGroups.map(\.title) == groups.map(\.title)
        guard !unchanged else { return }
        articles = newArticles
        groups = newGroups
    }

    static func group(_ articles: [CachedArticle], now: Date, calendar: Calendar = .current) -> [Group] {
        var groups: [Group] = []
        var day: Date?
        var members: [CachedArticle] = []
        func close() {
            if let day { groups.append(Group(title: title(for: day, now: now, calendar: calendar), articles: members)) }
        }
        for article in articles {
            let articleDay = calendar.startOfDay(for: article.sortDate)
            if articleDay != day {
                close()
                day = articleDay
                members = []
            }
            members.append(article)
        }
        close()
        return groups
    }

    private static func title(for day: Date, now: Date, calendar: Calendar) -> String {
        let age = calendar.dateComponents([.day], from: day, to: calendar.startOfDay(for: now)).day ?? 0
        switch age {
        case 0: return "今天"
        case 1: return "昨天"
        case 2..<7: return day.formatted(.dateTime.weekday(.wide).locale(chinese))
        default:
            let sameYear = calendar.isDate(day, equalTo: now, toGranularity: .year)
            return sameYear
                ? day.formatted(.dateTime.month().day().locale(chinese))
                : day.formatted(.dateTime.year().month().day().locale(chinese))
        }
    }

    private static let chinese = Locale(identifier: "zh_CN")
}
#endif
