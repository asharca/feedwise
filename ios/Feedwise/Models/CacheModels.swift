import Foundation
import SwiftData

@Model
final class CachedFolder {
    @Attribute(.unique) var id: String
    var name: String
    var parentId: String?
    var position: Int

    init(id: String, name: String, parentId: String? = nil, position: Int = 0) {
        self.id = id
        self.name = name
        self.parentId = parentId
        self.position = position
    }
}

@Model
final class CachedFeed {
    @Attribute(.unique) var feedId: String
    var subscriptionId: String
    var url: String
    var title: String
    var feedTitle: String?
    var siteUrl: String?
    var iconUrl: String?
    var signedIconUrl: String?
    var folderId: String?
    var position: Int
    var view: String
    var fetchFullText: Bool
    var unreadCount: Int
    var lastFetchedAt: Date?
    var lastFetchError: String?
    var errorCode: String?
    var consecutiveFailures: Int

    init(from dto: MobileFeedDTO) {
        self.feedId = dto.feedId
        self.subscriptionId = dto.id
        self.url = dto.url
        self.title = dto.displayTitle
        self.feedTitle = dto.feedTitle
        self.siteUrl = dto.siteUrl
        self.iconUrl = dto.iconUrl
        self.signedIconUrl = dto.signedIconUrl
        self.folderId = dto.folderId
        self.position = dto.position ?? 0
        self.view = dto.view
        self.fetchFullText = dto.fetchFullText ?? false
        self.unreadCount = dto.unreadCount
        self.lastFetchedAt = dto.lastFetchedAt
        self.lastFetchError = dto.lastFetchError
        self.errorCode = dto.errorCode
        self.consecutiveFailures = dto.consecutiveFailures
    }

    func update(from dto: MobileFeedDTO) {
        subscriptionId = dto.id
        url = dto.url
        title = dto.displayTitle
        feedTitle = dto.feedTitle
        siteUrl = dto.siteUrl
        iconUrl = dto.iconUrl
        signedIconUrl = dto.signedIconUrl
        folderId = dto.folderId
        position = dto.position ?? 0
        view = dto.view
        fetchFullText = dto.fetchFullText ?? false
        unreadCount = dto.unreadCount
        lastFetchedAt = dto.lastFetchedAt
        lastFetchError = dto.lastFetchError
        errorCode = dto.errorCode
        consecutiveFailures = dto.consecutiveFailures
    }
}

@Model
final class CachedArticle {
    @Attribute(.unique) var id: String
    var seq: Int
    var feedId: String
    var feedTitle: String?
    var url: String?
    var title: String
    var author: String?
    var summary: String?
    var aiSummary: String?
    var importance: String?
    var imageUrl: String?
    var signedImageUrl: String?
    var view: String
    var publishedAt: Date?
    var createdAt: Date
    var sortDate: Date
    var isRead: Bool
    var isStarred: Bool
    var readProgress: Double
    var isHidden: Bool
    var contentHtml: String?
    var fullContentHtml: String?
    var fullContentStatus: String?
    var contentCachedAt: Date?

    var isFinished: Bool {
        ReadProgressPolicy.normalize(readProgress) >= ReadProgressPolicy.completeThreshold
    }

    init(from dto: MobileArticleDTO) {
        self.id = dto.id
        self.seq = dto.seq
        self.feedId = dto.feedId
        self.feedTitle = dto.feedTitle
        self.url = dto.url
        self.title = (dto.title?.isEmpty == false ? dto.title! : "无标题")
        self.author = dto.author
        self.summary = dto.summary
        self.aiSummary = dto.aiSummary
        self.importance = dto.importance
        self.imageUrl = dto.imageUrl
        self.signedImageUrl = dto.signedImageUrl
        self.view = dto.view
        self.publishedAt = dto.publishedAt
        self.createdAt = dto.createdAt
        self.sortDate = dto.publishedAt ?? dto.createdAt
        self.isRead = dto.isRead
        self.isStarred = dto.isStarred
        self.readProgress = dto.readProgress
        self.isHidden = false
        self.fullContentStatus = dto.fullContentStatus
    }

    func updateMetadata(from dto: MobileArticleDTO, hasPendingMutation: Bool) {
        seq = dto.seq
        feedId = dto.feedId
        feedTitle = dto.feedTitle
        url = dto.url
        title = (dto.title?.isEmpty == false ? dto.title! : "无标题")
        author = dto.author
        summary = dto.summary
        if let ai = dto.aiSummary { aiSummary = ai }
        if let imp = dto.importance { importance = imp }
        imageUrl = dto.imageUrl
        signedImageUrl = dto.signedImageUrl
        view = dto.view
        publishedAt = dto.publishedAt
        createdAt = dto.createdAt
        sortDate = dto.publishedAt ?? dto.createdAt
        fullContentStatus = dto.fullContentStatus
        // The server only ever lists visible articles, e.g. after subscribing to a feed again.
        isHidden = false
        if !hasPendingMutation {
            isRead = dto.isRead
            isStarred = dto.isStarred
            readProgress = dto.readProgress
        }
    }

    /// List pages carry fewer fields than sync, so leave the richer ones alone.
    func updateState(from item: SearchArticleDTO, hasPendingMutation: Bool) {
        isHidden = false
        guard !hasPendingMutation else { return }
        isRead = item.isRead
        isStarred = item.isStarred
        readProgress = item.readProgress ?? readProgress
    }

    func apply(_ detail: ArticleDetailDTO) {
        contentHtml = detail.contentHtml
        if let full = detail.fullContentHtml { fullContentHtml = full }
        if let ai = detail.aiSummary { aiSummary = ai }
        if let level = detail.importance { importance = level }
        fullContentStatus = detail.fullContentStatus
        contentCachedAt = Date()
    }
}

@Model
final class PendingMutation {
    @Attribute(.unique) var id: String
    var articleId: String
    var isRead: Bool?
    var isStarred: Bool?
    var readProgress: Double?
    var clientUpdatedAt: Date
    /// An offline reopen must wait for the server to accept the explicit unfinished state.
    var markReadAfterReset = false

    init(
        articleId: String,
        isRead: Bool? = nil,
        isStarred: Bool? = nil,
        readProgress: Double? = nil,
        clientUpdatedAt: Date = Date()
    ) {
        self.id = articleId
        self.articleId = articleId
        self.isRead = isRead
        self.isStarred = isStarred
        self.readProgress = readProgress
        self.clientUpdatedAt = clientUpdatedAt
    }
}
