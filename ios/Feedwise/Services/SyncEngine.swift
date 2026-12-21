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

    private let apiClient: APIClient
    private let modelContext: ModelContext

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
            let cursor = AppPreferences.lastSyncCursor
            let afterSeq = AppPreferences.lastArticleSeq
            let response = try await apiClient.sync(
                cursor: cursor,
                afterSeq: afterSeq,
                limit: fullReset || afterSeq == nil ? 150 : 100
            )
            applySyncResponse(response, replaceFeeds: true)
            AppPreferences.lastSyncCursor = FeedwiseDateDecoder.format(response.serverTime)
            if response.nextSeq > (AppPreferences.lastArticleSeq ?? 0) {
                AppPreferences.lastArticleSeq = response.nextSeq
            }
            lastSyncedAt = response.serverTime
        } catch {
            lastError = error.localizedDescription
        }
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
            for feed in existingFeeds where !incomingFeedIds.contains(feed.feedId) {
                modelContext.delete(feed)
            }
        }

        // 3. Pending mutation IDs so local un-flushed edits are not overwritten.
        let pending = (try? modelContext.fetch(FetchDescriptor<PendingMutation>())) ?? []
        let pendingIds = Set(pending.map(\.articleId))

        // 4. Articles
        let existingArticles = (try? modelContext.fetch(FetchDescriptor<CachedArticle>())) ?? []
        var articlesById = Dictionary(uniqueKeysWithValues: existingArticles.map { ($0.id, $0) })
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
        let feeds = (try? modelContext.fetch(FetchDescriptor<CachedFeed>())) ?? []
        let unreadCount = feeds.reduce(0) { $0 + max(0, $1.unreadCount) }
        totalUnreadCount = unreadCount
        PushNotificationManager.shared.updateAppBadge(unreadCount: unreadCount)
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
        SharedStore.updateArticles(unreadCount: unreadCount, articles: widgetArticles)
        #if os(iOS)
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
            if let isRead { existing.isRead = isRead }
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
            updateWidgetSnapshot()
        }

        Task {
            await flushMutations()
        }
    }

    func flushMutations() async {
        let pending = (try? modelContext.fetch(FetchDescriptor<PendingMutation>())) ?? []
        guard !pending.isEmpty else { return }

        let inputs = pending.map {
            MobileMutationInput(
                articleId: $0.articleId,
                isRead: $0.isRead,
                isStarred: $0.isStarred,
                readProgress: $0.readProgress,
                clientUpdatedAt: FeedwiseDateDecoder.format($0.clientUpdatedAt)
            )
        }

        do {
            _ = try await apiClient.pushMutations(inputs)
            for item in pending {
                modelContext.delete(item)
            }
            try? modelContext.save()
        } catch {
            // Keep pending mutations in SwiftData for retry on the next sync.
        }
    }

    func clearLocalCache() {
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
