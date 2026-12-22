import Foundation

// MARK: - API Envelope

struct APIEnvelope<T: Decodable>: Decodable {
    let success: Bool
    let data: T?
    let error: String?
}

struct EmptyData: Decodable {}

// MARK: - Date Decoding

enum FeedwiseDateDecoder {
    private static let withFraction: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let plain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    static func parse(_ string: String) -> Date? {
        withFraction.date(from: string) ?? plain.date(from: string)
    }

    static func format(_ date: Date) -> String {
        withFraction.string(from: date)
    }

    static var decoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let str = try container.decode(String.self)
            if let date = parse(str) {
                return date
            }
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Invalid ISO-8601 date string: \(str)"
            )
        }
        return decoder
    }
}

// MARK: - Auth

struct MobileUserDTO: Codable, Equatable {
    let id: String
    let name: String
    let email: String
    let image: String?
}

struct MobileFeaturesDTO: Codable, Equatable {
    let googleLogin: Bool
    let hot: Bool
    let market: Bool
}

struct MobileMeResponse: Codable, Equatable {
    let user: MobileUserDTO
    let serverVersion: String
    let features: MobileFeaturesDTO
}

// MARK: - Mobile Sync

struct MobileSyncResponse: Decodable {
    let serverTime: Date
    let hasMore: Bool
    let nextSeq: Int
    let folders: [MobileFolderDTO]
    let feeds: [MobileFeedDTO]
    let tags: [MobileTagDTO]
    let articles: [MobileArticleDTO]
    let stateChanges: [MobileStateChangeDTO]
}

struct MobileFolderDTO: Decodable, Identifiable {
    let id: String
    let name: String
    let parentId: String?
    let position: Int?
}

struct MobileFeedDTO: Decodable, Identifiable {
    let id: String
    let feedId: String
    let url: String
    let title: String
    let feedTitle: String?
    let siteUrl: String?
    let iconUrl: String?
    let signedIconUrl: String?
    let folderId: String?
    let position: Int?
    let view: String
    let fetchFullText: Bool?
    let unreadCount: Int
    let lastFetchedAt: Date?
    let lastFetchError: String?
    let errorCode: String?
    let consecutiveFailures: Int

    /// Servers without the blank-title fix send "" for a subscription whose name was left empty.
    var displayTitle: String {
        [title, feedTitle ?? ""].first { !$0.isEmpty } ?? url
    }
}

struct MobileTagDTO: Decodable, Identifiable {
    let id: String
    let name: String
    let color: String?
    let articleCount: Int
}

struct MobileArticleDTO: Decodable, Identifiable {
    let seq: Int
    let id: String
    let feedId: String
    let feedTitle: String?
    let url: String?
    let title: String?
    let author: String?
    let summary: String?
    let aiSummary: String?
    let importance: String?
    let imageUrl: String?
    let signedImageUrl: String?
    let view: String
    let publishedAt: Date?
    let createdAt: Date
    let fullContentStatus: String?
    let isRead: Bool
    let isStarred: Bool
    let readProgress: Double
}

extension MobileArticleDTO {
    init(listItem item: SearchArticleDTO) {
        self.init(
            seq: 0,
            id: item.id,
            feedId: item.feedId,
            feedTitle: item.feedTitle,
            url: item.url,
            title: item.title,
            author: item.author,
            summary: item.summary,
            aiSummary: nil,
            importance: nil,
            imageUrl: item.imageUrl,
            signedImageUrl: nil,
            view: item.view,
            publishedAt: item.publishedAt,
            createdAt: item.createdAt,
            fullContentStatus: nil,
            isRead: item.isRead,
            isStarred: item.isStarred,
            readProgress: item.readProgress ?? 0
        )
    }

    init(detail: ArticleDetailDTO) {
        self.init(
            seq: 0,
            id: detail.id,
            feedId: detail.feedId,
            feedTitle: detail.feedTitle,
            url: detail.url,
            title: detail.title,
            author: detail.author,
            summary: detail.summary,
            aiSummary: detail.aiSummary,
            importance: detail.importance,
            imageUrl: detail.imageUrl,
            signedImageUrl: detail.signedImageUrl,
            view: detail.view,
            publishedAt: detail.publishedAt,
            createdAt: detail.createdAt,
            fullContentStatus: detail.fullContentStatus,
            isRead: detail.isRead,
            isStarred: detail.isStarred,
            readProgress: detail.readProgress
        )
    }
}

struct MobileStateChangeDTO: Decodable {
    let articleId: String
    let isRead: Bool
    let isStarred: Bool
    let readProgress: Double
    let isHidden: Bool
    let readAt: Date?
    let updatedAt: Date
}

struct MobileMutationInput: Encodable {
    let articleId: String
    let isRead: Bool?
    let isStarred: Bool?
    let readProgress: Double?
    let clientUpdatedAt: String?
}

struct MobileMutationsBatchRequest: Encodable {
    let mutations: [MobileMutationInput]
}

struct MobileMutationsBatchResponse: Decodable {
    let applied: Int
    let skipped: Int
    let serverTime: Date
}

// MARK: - Article Detail & Actions

struct ArticleTagDTO: Decodable, Identifiable {
    let id: String
    let name: String
    let color: String?
}

struct ArticleDetailDTO: Decodable, Identifiable {
    let id: String
    let feedId: String
    let feedTitle: String?
    let url: String?
    let title: String?
    let author: String?
    let contentHtml: String?
    let contentText: String?
    let fullContentHtml: String?
    let fullContentStatus: String?
    let fetchFullText: Bool?
    let summary: String?
    let aiSummary: String?
    let importance: String?
    let imageUrl: String?
    let signedImageUrl: String?
    let view: String
    let publishedAt: Date?
    let createdAt: Date
    let isRead: Bool
    let isStarred: Bool
    let readProgress: Double
    let tags: [ArticleTagDTO]?
}

struct ArticleListPageDTO: Decodable {
    let items: [SearchArticleDTO]
    let nextCursor: String?
}

struct SearchArticleDTO: Decodable, Identifiable {
    let id: String
    let feedId: String
    let feedTitle: String?
    let feedIconUrl: String?
    let url: String?
    let title: String?
    let author: String?
    let summary: String?
    let imageUrl: String?
    let view: String
    let publishedAt: Date?
    let createdAt: Date
    let isRead: Bool
    let isStarred: Bool
    let readProgress: Double?

    var sortDate: Date { publishedAt ?? createdAt }
}

struct DailyPicksDTO: Decodable {
    let items: [SearchArticleDTO]
}

struct FullTextResponseDTO: Decodable {
    let status: String
    let html: String?
    let contentHtml: String?
    let fullContentHtml: String?
    let error: String?

    var resolvedHtml: String? {
        fullContentHtml ?? contentHtml ?? html
    }
}

struct SummarizeResponseDTO: Decodable {
    let summary: String?
    let importance: String?
    let skipped: String?
}

struct SubscribeFeedResponseDTO: Decodable {
    let results: [SubscribeResultDTO]
}

struct SubscribeResultDTO: Decodable {
    let url: String
    let feedId: String?
    let error: String?
}

// MARK: - Hot Lists

struct HotBoardsResponseDTO: Decodable {
    let boards: [HotBoardDTO]
}

struct HotSourceDTO: Decodable, Identifiable, Hashable {
    var id: String { key }
    let key: String
    let name: String
    let category: String
    let homeUrl: String?
}

struct HotItemDTO: Decodable, Identifiable {
    let id: String
    let title: String
    let url: String
    let rank: Int
    let heat: Double?
    let rankDelta: Int?
    let isNew: Bool
    let firstSeenAt: Date
    let cover: String?
    let desc: String?
}

struct HotBoardDTO: Decodable, Identifiable {
    var id: String { source.key }
    let source: HotSourceDTO
    let status: String
    let error: String?
    let fetchedAt: Date?
    let items: [HotItemDTO]
}

struct HotTrendingResponseDTO: Decodable {
    let rising: [HotRisingItemDTO]
    let crossPlatform: [HotClusterDTO]
}

struct HotRisingItemDTO: Decodable, Identifiable {
    var id: String { "\(source.key)-\(itemId)-\(rank)" }
    let itemId: String
    let title: String
    let url: String
    let rank: Int
    let rankDelta: Int?
    let isNew: Bool
    let source: HotSourceDTO

    enum CodingKeys: String, CodingKey {
        case itemId = "id"
        case title, url, rank, rankDelta, isNew, source
    }
}

struct HotClusterSourceDTO: Decodable, Identifiable {
    var id: String { "\(source.key)-\(rank)" }
    let source: HotSourceDTO
    let title: String
    let url: String
    let rank: Int
}

struct HotClusterDTO: Decodable, Identifiable {
    var id: String { title }
    let title: String
    let sources: [HotClusterSourceDTO]
}

// MARK: - Market

struct MarketOverviewResponseDTO: Decodable {
    let assets: [MarketAssetDTO]
    let usdCny: Double?
}

struct MarketAssetDTO: Decodable, Identifiable {
    let id: String
    let slug: String
    let category: String
    let name: String
    let symbol: String?
    let cnUsSpreadPct: Double?
    let tickers: [MarketTickerDTO]
}

struct MarketTickerDTO: Decodable, Identifiable {
    let id: String
    let region: String
    let currency: String
    let provider: String
    let label: String
    let sourceUrl: String?
    let lastFetchedAt: Date?
    let lastError: String?
    let latest: MarketLatestPointDTO?
    let sparkline: [MarketSparkPointDTO]
}

struct MarketLatestPointDTO: Decodable {
    let price: Double
    let currency: String
    let priceUsd: Double
    let priceCny: Double
    let change24hPct: Double?
    let change7dPct: Double?
    let msrpPremiumPct: Double?
    let capturedAt: Date
}

struct MarketSparkPointDTO: Decodable, Identifiable {
    var id: String { t }
    let t: String
    let priceUsd: Double
    let priceCny: Double
}

struct MarketHistoryResponseDTO: Decodable {
    let asset: MarketHistoryAssetDTO
    let series: [MarketHistorySeriesDTO]
}

struct MarketHistoryAssetDTO: Decodable {
    let id: String
    let slug: String
    let name: String
    let symbol: String?
    let category: String
}

struct MarketHistorySeriesDTO: Decodable, Identifiable {
    var id: String { tickerId }
    let tickerId: String
    let region: String
    let label: String
    let currency: String
    let points: [MarketHistoryPointDTO]
}

struct MarketHistoryPointDTO: Decodable, Identifiable {
    var id: String { t }
    let t: String
    let price: Double
    let priceUsd: Double
    let priceCny: Double
}

// MARK: - Rules & Hot-Topic Push

struct RuleConditionDTO: Codable, Equatable, Hashable {
    var field: String
    var op: String
    var value: String
}

enum RuleActionDTO: Codable, Equatable, Hashable {
    case markRead
    case star
    case hide
    case fetchFullText
    case addTag(tagId: String)
    case notify(channelIds: [String])

    private enum CodingKeys: String, CodingKey {
        case type, tagId, channelIds
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(String.self, forKey: .type)
        switch type {
        case "markRead":
            self = .markRead
        case "star":
            self = .star
        case "hide":
            self = .hide
        case "fetchFullText":
            self = .fetchFullText
        case "addTag":
            let tagId = try container.decode(String.self, forKey: .tagId)
            self = .addTag(tagId: tagId)
        case "notify":
            let channelIds = try container.decode([String].self, forKey: .channelIds)
            self = .notify(channelIds: channelIds)
        default:
            throw DecodingError.dataCorruptedError(
                forKey: .type,
                in: container,
                debugDescription: "Unknown rule action type: \(type)"
            )
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case .markRead:
            try container.encode("markRead", forKey: .type)
        case .star:
            try container.encode("star", forKey: .type)
        case .hide:
            try container.encode("hide", forKey: .type)
        case .fetchFullText:
            try container.encode("fetchFullText", forKey: .type)
        case .addTag(let tagId):
            try container.encode("addTag", forKey: .type)
            try container.encode(tagId, forKey: .tagId)
        case .notify(let channelIds):
            try container.encode("notify", forKey: .type)
            try container.encode(channelIds, forKey: .channelIds)
        }
    }
}

struct RuleDTO: Decodable, Identifiable, Equatable {
    let id: String
    let name: String
    let enabled: Bool
    let scope: String
    let matchMode: String
    let conditions: [RuleConditionDTO]
    let actions: [RuleActionDTO]
    let position: Int
    let createdAt: Date?
    let updatedAt: Date?

    var notifyChannelIds: [String] {
        actions.flatMap { action in
            if case .notify(let ids) = action { return ids }
            return []
        }
    }
}

struct RuleCreateRequest: Encodable {
    let name: String
    let enabled: Bool
    let scope: String
    let matchMode: String
    let conditions: [RuleConditionDTO]
    let actions: [RuleActionDTO]
}

struct RulePatchRequest: Encodable {
    let name: String?
    let enabled: Bool?
    let matchMode: String?
    let conditions: [RuleConditionDTO]?
    let actions: [RuleActionDTO]?

    init(
        name: String? = nil,
        enabled: Bool? = nil,
        matchMode: String? = nil,
        conditions: [RuleConditionDTO]? = nil,
        actions: [RuleActionDTO]? = nil
    ) {
        self.name = name
        self.enabled = enabled
        self.matchMode = matchMode
        self.conditions = conditions
        self.actions = actions
    }
}

// MARK: - Notification Channels

struct NotificationChannelDTO: Decodable, Identifiable, Equatable {
    let id: String
    let type: String
    let name: String
    let enabled: Bool
    let config: [String: String]
    let configuredSecrets: [String]
    let lastError: String?
    let lastSentAt: Date?
    let createdAt: Date?

    var typeDisplayName: String {
        switch type {
        case "apns": return "iOS 推送 (APNs)"
        case "bark": return "Bark"
        case "telegram": return "Telegram"
        case "feishu": return "飞书"
        case "dingtalk": return "钉钉"
        case "wecom": return "企业微信"
        case "ntfy": return "ntfy"
        case "webhook": return "Webhook"
        case "webpush": return "浏览器推送"
        default: return type
        }
    }
}

struct ChannelCreateRequest: Encodable {
    let type: String
    let name: String
    let config: [String: String]
}

struct ChannelPatchRequest: Encodable {
    let name: String?
    let enabled: Bool?
    let config: [String: String]?

    init(name: String? = nil, enabled: Bool? = nil, config: [String: String]? = nil) {
        self.name = name
        self.enabled = enabled
        self.config = config
    }
}

// MARK: - Mobile APNs Devices

struct MobileDeviceDTO: Decodable, Identifiable, Equatable {
    let id: String
    let deviceToken: String
    let environment: String
    let bundleId: String
    let deviceName: String?
    let createdAt: Date?
    let updatedAt: Date?
}

struct MobileDevicesResponseDTO: Decodable {
    let devices: [MobileDeviceDTO]
    let apnsConfigured: Bool
}

struct RegisterDeviceRequest: Encodable {
    let deviceToken: String
    let environment: String
    let bundleId: String
    let deviceName: String?
    let ensureChannel: Bool
}

struct RegisterDeviceResponseDTO: Decodable {
    let device: MobileDeviceDTO
    let channel: NotificationChannelDTO?
    let apnsConfigured: Bool
}

// MARK: - AI Chat

struct AiChatTurnDTO: Codable, Equatable {
    let role: String
    let content: String
}

struct AiChatCitedArticleDTO: Decodable, Identifiable, Equatable {
    let id: String
    let title: String
    let feedTitle: String
    let url: String?
    let summary: String
}

struct AiChatToolActivityDTO: Decodable, Identifiable, Equatable {
    var id: String { "\(name)-\(label)-\(status)-\(detail ?? "")" }
    let name: String
    let label: String
    let status: String
    let detail: String?
}

struct AiChatResponseDTO: Decodable {
    let reply: String
    let articles: [AiChatCitedArticleDTO]
    let activities: [AiChatToolActivityDTO]
    let mutatedDomains: [String]
}
