import Foundation

enum APIError: LocalizedError {
    case invalidURL
    case unauthorized
    case server(status: Int, message: String)
    case decoding(Error)
    case network(Error)

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "服务器地址无效"
        case .unauthorized:
            return "登录已过期，请重新登录"
        case .server(_, let message):
            return message
        case .decoding(let error):
            return "数据解析失败：\(error.localizedDescription)"
        case .network(let error):
            return error.localizedDescription
        }
    }
}

final class APIClient {
    private let session: URLSession
    private let baseURLProvider: () -> String
    private let tokenProvider: () -> String?

    init(
        session: URLSession = .shared,
        baseURLProvider: @escaping () -> String = { AppPreferences.serverURL },
        tokenProvider: @escaping () -> String? = { KeychainStore.loadToken() }
    ) {
        self.session = session
        self.baseURLProvider = baseURLProvider
        self.tokenProvider = tokenProvider
    }

    private func makeURL(path: String, query: [URLQueryItem] = [], overrideBaseURL: String? = nil) throws -> URL {
        let base = AppPreferences.normalizeServerURL(overrideBaseURL ?? baseURLProvider())
        guard var components = URLComponents(string: base + path) else {
            throw APIError.invalidURL
        }
        if !query.isEmpty {
            components.queryItems = query
        }
        guard let url = components.url, let scheme = url.scheme, scheme == "http" || scheme == "https" else {
            throw APIError.invalidURL
        }
        return url
    }

    private func request<T: Decodable>(
        method: String = "GET",
        path: String,
        query: [URLQueryItem] = [],
        body: Data? = nil,
        authenticated: Bool = true,
        cachePolicy: URLRequest.CachePolicy = .useProtocolCachePolicy
    ) async throws -> T {
        let url = try makeURL(path: path, query: query)
        var req = URLRequest(url: url, cachePolicy: cachePolicy)
        req.httpMethod = method
        req.timeoutInterval = 45
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if body != nil {
            req.httpBody = body
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if authenticated, let token = tokenProvider(), !token.isEmpty {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw APIError.network(error)
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIError.server(status: 0, message: "无效的服务器响应")
        }
        if http.statusCode == 401 {
            throw APIError.unauthorized
        }

        let decoder = FeedwiseDateDecoder.decoder
        if let envelope = try? decoder.decode(APIEnvelope<T>.self, from: data) {
            if !envelope.success || http.statusCode >= 400 {
                throw APIError.server(
                    status: http.statusCode,
                    message: envelope.error ?? "请求失败（HTTP \(http.statusCode)）"
                )
            }
            if let payload = envelope.data {
                return payload
            }
            if let empty = EmptyData() as? T {
                return empty
            }
            throw APIError.server(status: http.statusCode, message: "响应缺少 data 字段")
        }

        if http.statusCode >= 400 {
            throw APIError.server(status: http.statusCode, message: "请求失败（HTTP \(http.statusCode)）")
        }

        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decoding(error)
        }
    }

    // MARK: - Auth

    struct SignInBody: Encodable {
        let email: String
        let password: String
        let rememberMe: Bool
    }

    struct AuthErrorBody: Decodable {
        let message: String?
        let error: String?
    }

    func signInWithEmail(serverURL: String, email: String, password: String) async throws -> String {
        let url = try makeURL(path: "/api/auth/sign-in/email", overrideBaseURL: serverURL)
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 30
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue(AppPreferences.normalizeServerURL(serverURL), forHTTPHeaderField: "Origin")
        req.httpBody = try JSONEncoder().encode(SignInBody(email: email, password: password, rememberMe: true))

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw APIError.network(error)
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIError.server(status: 0, message: "无效的服务器响应")
        }

        if http.statusCode >= 400 {
            let parsed = try? JSONDecoder().decode(AuthErrorBody.self, from: data)
            throw APIError.server(
                status: http.statusCode,
                message: parsed?.message ?? parsed?.error ?? "登录失败（HTTP \(http.statusCode)）"
            )
        }

        if let token = http.value(forHTTPHeaderField: "set-auth-token"), !token.isEmpty {
            return token
        }

        struct SignInResponse: Decodable {
            let token: String?
        }
        if let decoded = try? JSONDecoder().decode(SignInResponse.self, from: data),
           let token = decoded.token, !token.isEmpty {
            return token
        }

        throw APIError.server(status: http.statusCode, message: "服务器未返回 Bearer Token，请确认后端已启用 bearer 插件")
    }

    func fetchMe() async throws -> MobileMeResponse {
        try await request(path: "/api/mobile/auth/me")
    }

    // MARK: - Sync & Mutations

    func sync(cursor: String? = nil, afterSeq: Int? = nil, limit: Int = 100) async throws -> MobileSyncResponse {
        var query = [URLQueryItem(name: "limit", value: String(limit))]
        if let cursor {
            query.append(URLQueryItem(name: "cursor", value: cursor))
        }
        if let afterSeq {
            query.append(URLQueryItem(name: "afterSeq", value: String(afterSeq)))
        }
        return try await request(path: "/api/mobile/sync", query: query)
    }

    func pushMutations(_ mutations: [MobileMutationInput]) async throws -> MobileMutationsBatchResponse {
        let body = try JSONEncoder().encode(MobileMutationsBatchRequest(mutations: mutations))
        return try await request(method: "POST", path: "/api/mobile/mutations", body: body)
    }

    // MARK: - Articles

    func fetchArticleDetail(id: String) async throws -> ArticleDetailDTO {
        try await request(
            path: "/api/articles/\(id)",
            query: [URLQueryItem(name: "signImages", value: "1")]
        )
    }

    func fetchFullText(id: String) async throws -> FullTextResponseDTO {
        try await request(method: "POST", path: "/api/articles/\(id)/full-content")
    }

    func summarizeArticle(id: String) async throws -> SummarizeResponseDTO {
        try await request(method: "POST", path: "/api/articles/\(id)/summarize")
    }

    func markAllRead(feedId: String? = nil, folderId: String? = nil) async throws {
        var query: [URLQueryItem] = []
        if let feedId { query.append(URLQueryItem(name: "feedId", value: feedId)) }
        if let folderId { query.append(URLQueryItem(name: "folderId", value: folderId)) }
        let _: EmptyData = try await request(method: "POST", path: "/api/articles/mark-all-read", query: query)
    }

    /// One newest-first page of the server's articles for a scope.
    func fetchArticles(
        in scope: FeedDestination,
        search: String? = nil,
        unreadOnly: Bool = false,
        cursor: String? = nil,
        limit: Int = 50
    ) async throws -> ArticleListPageDTO {
        var items = [URLQueryItem(name: "limit", value: String(limit))]
        var unread = unreadOnly
        switch scope {
        case .all: break
        case .unread: unread = true
        case .starred: items.append(URLQueryItem(name: "starred", value: "true"))
        case .view(let view): items.append(URLQueryItem(name: "view", value: view))
        case .folder(let id, _): items.append(URLQueryItem(name: "folderId", value: id))
        case .feed(let id, _): items.append(URLQueryItem(name: "feedId", value: id))
        }
        if unread { items.append(URLQueryItem(name: "unread", value: "true")) }
        if let search { items.append(URLQueryItem(name: "search", value: search)) }
        if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await request(path: "/api/articles", query: items)
    }

    func fetchDailyPicks() async throws -> DailyPicksDTO {
        try await request(path: "/api/picks")
    }

    // MARK: - Highlights

    func fetchHighlights(articleId: String? = nil, cursor: String? = nil) async throws -> HighlightPageDTO {
        var query: [URLQueryItem] = []
        if let articleId { query.append(URLQueryItem(name: "articleId", value: articleId)) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await request(path: "/api/highlights", query: query, cachePolicy: .reloadIgnoringLocalCacheData)
    }

    func saveHighlight(_ draft: HighlightDraft) async throws -> HighlightDTO {
        let body = try JSONEncoder().encode(draft)
        return try await request(method: "POST", path: "/api/highlights", body: body)
    }

    func deleteHighlight(id: String) async throws {
        let _: Bool = try await request(method: "DELETE", path: "/api/highlights/\(id)")
    }

    // MARK: - Feeds

    func subscribeFeed(url: String, folderId: String? = nil) async throws -> SubscribeFeedResponseDTO {
        var dict: [String: String] = ["url": url]
        if let folderId { dict["folderId"] = folderId }
        let body = try JSONSerialization.data(withJSONObject: dict)
        return try await request(method: "POST", path: "/api/feeds", body: body)
    }

    func refreshFeed(subscriptionId: String) async throws {
        let _: EmptyData = try await request(method: "POST", path: "/api/feeds/\(subscriptionId)/refresh")
    }

    func renameFeed(subscriptionId: String, title: String) async throws {
        try await patchFeed(subscriptionId: subscriptionId, ["customTitle": title])
    }

    func moveFeed(subscriptionId: String, toFolder folderId: String?) async throws {
        try await patchFeed(subscriptionId: subscriptionId, ["folderId": folderId.map { $0 as Any } ?? NSNull()])
    }

    func unsubscribeFeed(subscriptionId: String) async throws {
        let _: EmptyData = try await request(method: "DELETE", path: "/api/feeds/\(subscriptionId)")
    }

    private func patchFeed(subscriptionId: String, _ fields: [String: Any]) async throws {
        let body = try JSONSerialization.data(withJSONObject: fields)
        let _: EmptyData = try await request(method: "PATCH", path: "/api/feeds/\(subscriptionId)", body: body)
    }

    func fetchRadar(batch: UUID?) async throws -> RadarFeedDTO {
        let query = batch.map { [URLQueryItem(name: "batch", value: $0.uuidString.lowercased())] } ?? []
        return try await request(path: "/api/radar", query: query)
    }

    func sendRadarFeedback(key: String, action: RadarAction) async throws {
        let body = try JSONEncoder().encode(["key": key, "action": action.rawValue])
        let _: Bool = try await request(method: "POST", path: "/api/radar", body: body)
    }

    #if os(macOS)
    private static let platform = "mac"
    #else
    private static let platform = "ios"
    #endif

    func fetchInstantStatus() async throws -> InstantStatusDTO {
        try await request(path: "/api/instant", query: [URLQueryItem(name: "platform", value: Self.platform)])
    }

    func updateInstantStatus(_ action: InstantAction) async throws -> InstantStatusDTO {
        let body = try JSONEncoder().encode(["action": action.rawValue, "platform": Self.platform])
        return try await request(method: "POST", path: "/api/instant", body: body)
    }

    // MARK: - Hot Lists

    func fetchHotBoards(category: String = "all") async throws -> HotBoardsResponseDTO {
        try await request(path: "/api/hot", query: [URLQueryItem(name: "category", value: category)])
    }

    func fetchHotEvents() async throws -> HotEventsDTO {
        try await request(path: "/api/hot/events")
    }

    func fetchHotEvent(id: String) async throws -> HotEventDetailDTO {
        try await request(path: "/api/hot/events/\(id)")
    }

    func fetchHotTrending() async throws -> HotTrendingResponseDTO {
        try await request(path: "/api/hot/trending")
    }

    func setHotEventFollowed(_ followed: Bool, id: String) async throws {
        let _: EmptyData = try await request(
            method: followed ? "PUT" : "DELETE",
            path: "/api/hot/events/\(id)/follow"
        )
    }

    // MARK: - Market

    func fetchMarketOverview(category: String = "all", region: String = "all") async throws -> MarketOverviewResponseDTO {
        try await request(
            path: "/api/market/overview",
            query: [
                URLQueryItem(name: "category", value: category),
                URLQueryItem(name: "region", value: region),
            ]
        )
    }

    func fetchMarketHistory(slug: String, range: String = "30d") async throws -> MarketHistoryResponseDTO {
        try await request(
            path: "/api/market/assets/\(slug)/history",
            query: [URLQueryItem(name: "range", value: range)]
        )
    }

    func fetchMarketInterest(slug: String) async throws -> MarketInterestDTO {
        try await request(path: "/api/market/assets/\(slug)/interest")
    }

    func updateMarketInterest(slug: String, action: MarketInterestAction) async throws -> MarketInterestDTO {
        let body = try JSONEncoder().encode(["action": action.rawValue])
        return try await request(method: "POST", path: "/api/market/assets/\(slug)/interest", body: body)
    }

    // MARK: - Notification Channels

    func fetchNotificationChannels() async throws -> [NotificationChannelDTO] {
        try await request(path: "/api/notification-channels")
    }

    func createNotificationChannel(_ payload: ChannelCreateRequest) async throws -> NotificationChannelDTO {
        let body = try JSONEncoder().encode(payload)
        return try await request(method: "POST", path: "/api/notification-channels", body: body)
    }

    func updateNotificationChannel(id: String, patch: ChannelPatchRequest) async throws -> NotificationChannelDTO {
        let body = try JSONEncoder().encode(patch)
        return try await request(method: "PATCH", path: "/api/notification-channels/\(id)", body: body)
    }

    func deleteNotificationChannel(id: String) async throws {
        let _: EmptyData = try await request(method: "DELETE", path: "/api/notification-channels/\(id)")
    }

    func testNotificationChannel(id: String) async throws {
        let _: EmptyData = try await request(method: "POST", path: "/api/notification-channels/\(id)/test")
    }

    // MARK: - Mobile APNs Devices

    func fetchMobileDevices() async throws -> MobileDevicesResponseDTO {
        try await request(path: "/api/mobile/devices")
    }

    func registerMobileDevice(_ payload: RegisterDeviceRequest) async throws -> RegisterDeviceResponseDTO {
        let body = try JSONEncoder().encode(payload)
        return try await request(method: "POST", path: "/api/mobile/devices", body: body)
    }

    func unregisterMobileDevice(token: String) async throws {
        let body = try JSONSerialization.data(withJSONObject: ["deviceToken": token])
        let _: EmptyData = try await request(method: "DELETE", path: "/api/mobile/devices", body: body)
    }

    // MARK: - AI Chat

    func sendAiChat(messages: [AiChatTurnDTO]) async throws -> AiChatResponseDTO {
        let body = try JSONEncoder().encode(["messages": messages])
        return try await request(method: "POST", path: "/api/ai/chat", body: body)
    }
}
