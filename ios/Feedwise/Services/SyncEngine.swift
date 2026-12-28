import Foundation
import Observation
import SwiftData
#if os(iOS)
import WidgetKit
#endif

@MainActor
@Observable
final class SyncEngine {
    private(set) var isSyncing: Bool = false
    private(set) var lastSyncedAt: Date?
    private(set) var totalUnreadCount: Int = 0
    var lastError: String?

    /// Lets the timeline follow the cache without re-querying it on every save.
    enum CacheEvent {
        case updated
        /// Cached models are about to be deleted; drop every reference to them.
        case willClear
    }

    @ObservationIgnored var onCacheEvent: ((CacheEvent) -> Void)?

    private static let latestPageSize = 150
    private static let pageSize = 200
    private static let maxPagesPerSync = 5

    private let apiClient: APIClient
    private let modelContext: ModelContext
    @ObservationIgnored private var flushTask: Task<Void, Never>?
    /// The server drops mutations older than its own row, so they must be stamped in server time.
    @ObservationIgnored private var serverClockOffset: TimeInterval = 0

    init(apiClient: APIClient, modelContext: ModelContext) {
        self.apiClient = apiClient
        self.modelContext = modelContext
        refreshUnreadCount()
    }

    private func refreshUnreadCount() {
        let feeds = (try? modelContext.fetch(FetchDescriptor<CachedFeed>())) ?? []
        let count = feeds.reduce(0) { $0 + max(0, $1.unreadCount) }
        if totalUnreadCount != count {
            totalUnreadCount = count
        }
        PushNotificationManager.shared.updateAppBadge(unreadCount: count)
        #if os(macOS)
        MacStatusBarController.shared.updateUnreadCount(count)
        #endif
    }

    // MARK: - Pull

    func sync(fullReset: Bool = false) async {
        guard !isSyncing else { return }
        isSyncing = true
        lastError = nil
        defer { isSyncing = false }

        if fullReset {
            AppPreferences.resetSyncState()
        }

        // Push queued offline mutations before pulling remote state changes.
        await flushMutations()

        do {
            if AppPreferences.lastArticleSeq == nil || AppPreferences.articleHorizon == nil {
                try await pullLatest()
            } else {
                try await pullNew()
            }
        } catch {
            lastError = error.localizedDescription
        }
        onCacheEvent?(.updated)
    }

    /// Cache the newest articles and remember how far back that reaches.
    private func pullLatest() async throws {
        let response = try await pull(afterSeq: nil, limit: Self.latestPageSize)
        let oldest = response.articles.last.map { $0.publishedAt ?? $0.createdAt }
        AppPreferences.articleHorizon = response.hasMore ? oldest : .distantPast
    }

    private func pullNew() async throws {
        let knownFeedIds = Set(((try? modelContext.fetch(FetchDescriptor<CachedFeed>())) ?? []).map(\.feedId))
        var newFeedIds: Set<String> = []
        for page in 1... {
            let response = try await pull(afterSeq: AppPreferences.lastArticleSeq, limit: Self.pageSize)
            newFeedIds.formUnion(Set(response.feeds.map(\.feedId)).subtracting(knownFeedIds))
            guard response.hasMore else { break }
            if page == Self.maxPagesPerSync {
                // Away for too long to replay everything: start over from today.
                try await pullLatest()
                break
            }
        }
        for feedId in newFeedIds {
            try await backfill(feedId: feedId)
        }
    }

    private func pull(afterSeq: Int?, limit: Int) async throws -> MobileSyncResponse {
        let requestedAt = Date()
        let response = try await apiClient.sync(
            cursor: AppPreferences.lastSyncCursor,
            afterSeq: afterSeq,
            limit: limit
        )
        serverClockOffset = response.serverTime.timeIntervalSince(requestedAt)
        applySyncResponse(response, replaceFeeds: true)
        AppPreferences.lastSyncCursor = FeedwiseDateDecoder.format(response.serverTime)
        if response.nextSeq > (AppPreferences.lastArticleSeq ?? 0) {
            AppPreferences.lastArticleSeq = response.nextSeq
        }
        lastSyncedAt = Date()
        return response
    }

    /// A feed the server already knew has articles from before our sequence cursor, which sync never sends.
    private func backfill(feedId: String) async throws {
        let horizon = AppPreferences.articleHorizon ?? .distantPast
        var cursor: String?
        var reached = Date.distantFuture
        for _ in 0..<Self.maxPagesPerSync {
            let page = try await apiClient.fetchArticles(in: .feed(feedId, ""), cursor: cursor, limit: 100)
            cacheListItems(page.items)
            guard let next = page.nextCursor, let oldest = page.items.last?.sortDate else { return }
            if oldest < horizon { return }
            cursor = next
            reached = oldest
        }
        // Gave up early, so nothing older than this is complete any more.
        AppPreferences.articleHorizon = reached
    }

    /// Upsert a server list page, returning the cached models in page order.
    @discardableResult
    func cacheListItems(_ items: [SearchArticleDTO]) -> [CachedArticle] {
        let existing = cachedArticles(ids: items.map(\.id))
        let pendingIds = pendingArticleIds()
        let models = items.map { item in
            if let article = existing[item.id] {
                article.updateState(from: item, hasPendingMutation: pendingIds.contains(item.id))
                return article
            }
            let article = CachedArticle(from: MobileArticleDTO(listItem: item))
            modelContext.insert(article)
            return article
        }
        try? modelContext.save()
        return models
    }

    /// The cached article, fetched from the server first when it is not cached yet.
    func article(id: String) async throws -> CachedArticle {
        if let cached = cachedArticles(ids: [id])[id] { return cached }
        let detail = try await apiClient.fetchArticleDetail(id: id)
        try Task.checkCancellation()
        if let cached = cachedArticles(ids: [id])[id] { return cached }
        let article = CachedArticle(from: MobileArticleDTO(detail: detail))
        article.apply(detail)
        modelContext.insert(article)
        try? modelContext.save()
        return article
    }

    private func cachedArticles(ids: [String]) -> [String: CachedArticle] {
        let descriptor = FetchDescriptor<CachedArticle>(predicate: #Predicate { ids.contains($0.id) })
        let articles = (try? modelContext.fetch(descriptor)) ?? []
        return Dictionary(uniqueKeysWithValues: articles.map { ($0.id, $0) })
    }

    private func pendingArticleIds() -> Set<String> {
        Set(((try? modelContext.fetch(FetchDescriptor<PendingMutation>())) ?? []).map(\.articleId))
    }

    func applySyncResponse(_ response: MobileSyncResponse, replaceFeeds: Bool = false) {
        // 1. Folders
        let existingFolders = (try? modelContext.fetch(FetchDescriptor<CachedFolder>())) ?? []
        var foldersById = Dictionary(uniqueKeysWithValues: existingFolders.map { ($0.id, $0) })
        let incomingFolderIds = Set(response.folders.map(\.id))
        for dto in response.folders {
            if let existing = foldersById[dto.id] {
                existing.name = dto.name
                existing.parentId = dto.parentId
                existing.position = dto.position ?? 0
            } else {
                let model = CachedFolder(
                    id: dto.id,
                    name: dto.name,
                    parentId: dto.parentId,
                    position: dto.position ?? 0
                )
                modelContext.insert(model)
                foldersById[dto.id] = model
            }
        }
        if replaceFeeds {
            for folder in existingFolders where !incomingFolderIds.contains(folder.id) {
                modelContext.delete(folder)
            }
        }

        // 2. Feeds
        let existingFeeds = (try? modelContext.fetch(FetchDescriptor<CachedFeed>())) ?? []
        var feedsById = Dictionary(uniqueKeysWithValues: existingFeeds.map { ($0.feedId, $0) })
        let incomingFeedIds = Set(response.feeds.map(\.feedId))
        for dto in response.feeds {
            if let existing = feedsById[dto.feedId] {
                existing.update(from: dto)
            } else {
                let model = CachedFeed(from: dto)
                modelContext.insert(model)
                feedsById[dto.feedId] = model
            }
        }
        if replaceFeeds {
            let removed = existingFeeds.filter { !incomingFeedIds.contains($0.feedId) }
            if !removed.isEmpty {
                // Hide rather than delete: a reader may still be showing one of these articles.
                let removedIds = removed.map(\.feedId)
                let orphans = FetchDescriptor<CachedArticle>(predicate: #Predicate { removedIds.contains($0.feedId) })
                for article in (try? modelContext.fetch(orphans)) ?? [] { article.isHidden = true }
                for feed in removed { modelContext.delete(feed) }
            }
        }

        // 3. Pending mutation IDs so local un-flushed edits are not overwritten.
        let pendingIds = pendingArticleIds()

        // 4. Articles
        var articlesById = cachedArticles(ids: response.articles.map(\.id) + response.stateChanges.map(\.articleId))
        for dto in response.articles {
            if let existing = articlesById[dto.id] {
                existing.updateMetadata(from: dto, hasPendingMutation: pendingIds.contains(dto.id))
            } else {
                let model = CachedArticle(from: dto)
                modelContext.insert(model)
                articlesById[dto.id] = model
            }
        }

        // 5. Delta state changes
        for change in response.stateChanges where !pendingIds.contains(change.articleId) {
            if let article = articlesById[change.articleId] {
                article.isRead = change.isRead
                article.isStarred = change.isStarred
                article.readProgress = change.readProgress
                article.isHidden = change.isHidden
            }
        }

        try? modelContext.save()
        updateWidgetSnapshot()
    }

    func updateWidgetSnapshot() {
        refreshUnreadCount()
        #if os(iOS)
        var descriptor = FetchDescriptor<CachedArticle>(
            predicate: #Predicate<CachedArticle> { !$0.isHidden },
            sortBy: [SortDescriptor(\.sortDate, order: .reverse)]
        )
        descriptor.fetchLimit = 6
        let articles = (try? modelContext.fetch(descriptor)) ?? []
        let widgetArticles = articles.map {
            WidgetArticleItem(
                id: $0.id,
                title: $0.title,
                feedTitle: $0.feedTitle ?? "Feedwise",
                publishedAt: $0.sortDate,
                isRead: $0.isRead
            )
        }
        SharedStore.updateArticles(unreadCount: totalUnreadCount, articles: widgetArticles)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
    }

    func hasPendingMutation(for articleId: String) -> Bool {
        let descriptor = FetchDescriptor<PendingMutation>(predicate: #Predicate { $0.articleId == articleId })
        return ((try? modelContext.fetchCount(descriptor)) ?? 0) > 0
    }

    func updateArticleState(
        _ article: CachedArticle,
        isRead: Bool? = nil,
        isStarred: Bool? = nil,
        readProgress: Double? = nil
    ) {
        let now = Date()
        var unreadDelta = 0

        if let isRead, article.isRead != isRead {
            unreadDelta = isRead ? -1 : 1
            article.isRead = isRead
        }
        if let isStarred {
            article.isStarred = isStarred
        }
        if let readProgress {
            article.readProgress = readProgress
        }

        if unreadDelta != 0 {
            let feedId = article.feedId
            let descriptor = FetchDescriptor<CachedFeed>(predicate: #Predicate { $0.feedId == feedId })
            if let feed = try? modelContext.fetch(descriptor).first {
                feed.unreadCount = max(0, feed.unreadCount + unreadDelta)
            }
        }

        let articleId = article.id
        let pendingDescriptor = FetchDescriptor<PendingMutation>(predicate: #Predicate { $0.articleId == articleId })
        if let existing = try? modelContext.fetch(pendingDescriptor).first {
            if let isRead {
                // Coalescing an automatic open into an unfinished mutation would lose the
                // isRead=false + progress pair that unlocks a previously finished article.
                existing.markReadAfterReset = isRead && readProgress == nil && existing.isRead == false && existing.readProgress != nil
                if !existing.markReadAfterReset { existing.isRead = isRead }
            }
            if let isStarred { existing.isStarred = isStarred }
            if let readProgress { existing.readProgress = readProgress }
            existing.clientUpdatedAt = now
        } else {
            modelContext.insert(
                PendingMutation(
                    articleId: articleId,
                    isRead: isRead,
                    isStarred: isStarred,
                    readProgress: readProgress,
                    clientUpdatedAt: now
                )
            )
        }
        try? modelContext.save()
        if unreadDelta != 0 {
            refreshUnreadCount()
        }

        Task {
            await flushMutations()
        }
    }

    /// Mark a whole scope read on the server, then mirror it locally.
    func markAllRead(in scope: FeedDestination) async throws {
        await flushMutations()
        let feeds = (try? modelContext.fetch(FetchDescriptor<CachedFeed>())) ?? []
        let affected: [CachedFeed]
        switch scope {
        case .starred:
            return
        case .all, .unread:
            affected = feeds
            try await apiClient.markAllRead()
        case .folder(let id, _):
            affected = feeds.filter { $0.folderId == id }
            try await apiClient.markAllRead(folderId: id)
        case .feed(let id, _):
            affected = feeds.filter { $0.feedId == id }
            try await apiClient.markAllRead(feedId: id)
        case .view(let view):
            // The endpoint cannot filter by view, and without a filter it sweeps the whole account.
            affected = feeds.filter { $0.view == view && $0.unreadCount > 0 }
            for feed in affected {
                try await apiClient.markAllRead(feedId: feed.feedId)
            }
        }

        let feedIds = affected.map(\.feedId)
        let unread = FetchDescriptor<CachedArticle>(
            predicate: #Predicate { !$0.isRead && feedIds.contains($0.feedId) }
        )
        for article in (try? modelContext.fetch(unread)) ?? [] { article.isRead = true }
        for feed in affected { feed.unreadCount = 0 }
        try? modelContext.save()
        updateWidgetSnapshot()
        onCacheEvent?(.updated)
    }

    // MARK: - Push

    func flushMutations() async {
        while let running = flushTask { await running.value }
        let task = Task {
            defer { flushTask = nil }
            await pushPendingMutations()
        }
        flushTask = task
        await task.value
    }

    private func pushPendingMutations() async {
        while true {
            // The server accepts at most 200 per request.
            var descriptor = FetchDescriptor<PendingMutation>(sortBy: [SortDescriptor(\.clientUpdatedAt)])
            descriptor.fetchLimit = 200
            let batch = (try? modelContext.fetch(descriptor)) ?? []
            guard !batch.isEmpty else { return }

            let sent = Dictionary(uniqueKeysWithValues: batch.map { ($0.articleId, $0.clientUpdatedAt) })
            let inputs = batch.map {
                MobileMutationInput(
                    articleId: $0.articleId,
                    isRead: $0.isRead,
                    isStarred: $0.isStarred,
                    readProgress: $0.readProgress,
                    clientUpdatedAt: FeedwiseDateDecoder.format($0.clientUpdatedAt.addingTimeInterval(serverClockOffset))
                )
            }
            do {
                _ = try await apiClient.pushMutations(inputs)
            } catch {
                return // Still queued; the next sync retries.
            }

            // Re-read the queue: it may have changed, or been cleared, while the request was in flight.
            for item in (try? modelContext.fetch(FetchDescriptor<PendingMutation>())) ?? [] {
                guard let sentAt = sent[item.articleId] else { continue }
                if item.clientUpdatedAt == sentAt {
                    guard item.markReadAfterReset else {
                        modelContext.delete(item)
                        continue
                    }
                    item.markReadAfterReset = false
                    item.isRead = true
                    item.isStarred = nil
                    item.readProgress = nil
                }
                // A follow-up open or an edit made during the push must be newer than the stored row.
                item.clientUpdatedAt = Date()
            }
            try? modelContext.save()
        }
    }

    /// Downloads everything again. Edits not sent yet live in the cache too, so they go out first.
    func rebuildCache() async {
        await flushMutations()
        clearLocalCache()
        await sync()
    }

    func clearLocalCache() {
        onCacheEvent?(.willClear)
        try? modelContext.delete(model: CachedArticle.self)
        try? modelContext.delete(model: CachedFeed.self)
        try? modelContext.delete(model: CachedFolder.self)
        try? modelContext.delete(model: PendingMutation.self)
        try? modelContext.save()
        AppPreferences.resetSyncState()
        lastSyncedAt = nil
        refreshUnreadCount()
    }
}
