import Foundation

struct WidgetArticleItem: Codable, Identifiable, Equatable {
    let id: String
    let title: String
    let feedTitle: String
    let publishedAt: Date
    let isRead: Bool
}

struct WidgetHotItem: Codable, Identifiable, Equatable {
    let id: String
    let title: String
    let sourceKey: String
    let sourceName: String
    let url: String
}

struct WidgetSnapshot: Codable, Equatable {
    var unreadCount: Int
    var articles: [WidgetArticleItem]
    var hotItems: [WidgetHotItem]
    var updatedAt: Date

    static let empty = WidgetSnapshot(
        unreadCount: 0,
        articles: [],
        hotItems: [],
        updatedAt: Date()
    )
}

struct SharedCredentials: Codable, Equatable {
    let serverURL: String
    let token: String
}

enum SharedStore {
    static let appGroupID = "group.top.ashark.feedwise"
    private static let snapshotFileName = "widget-snapshot.json"
    private static let credentialsFileName = "shared-credentials.json"
    private static let snapshotDefaultsKey = "feedwise.widgetSnapshot"
    private static let serverURLDefaultsKey = "feedwise.sharedServerURL"

    private static var containerURL: URL? {
        #if os(iOS)
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID)
        #else
        nil
        #endif
    }

    private static var defaults: UserDefaults? {
        #if os(iOS)
        UserDefaults(suiteName: appGroupID)
        #else
        nil
        #endif
    }

    private static var encoder: JSONEncoder {
        let e = JSONEncoder()
        e.dateEncodingStrategy = .iso8601
        return e
    }

    private static var decoder: JSONDecoder {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        return d
    }

    // MARK: - Widget Snapshot

    static func saveSnapshot(_ snapshot: WidgetSnapshot) {
        guard let data = try? encoder.encode(snapshot) else { return }
        if let dir = containerURL {
            let fileURL = dir.appendingPathComponent(snapshotFileName)
            try? data.write(to: fileURL, options: [.atomic])
        }
        defaults?.set(data, forKey: snapshotDefaultsKey)
    }

    static func loadSnapshot() -> WidgetSnapshot {
        if let dir = containerURL {
            let fileURL = dir.appendingPathComponent(snapshotFileName)
            if let data = try? Data(contentsOf: fileURL),
               let snapshot = try? decoder.decode(WidgetSnapshot.self, from: data) {
                return snapshot
            }
        }
        if let data = defaults?.data(forKey: snapshotDefaultsKey),
           let snapshot = try? decoder.decode(WidgetSnapshot.self, from: data) {
            return snapshot
        }
        return .empty
    }

    static func updateArticles(unreadCount: Int, articles: [WidgetArticleItem]) {
        var snapshot = loadSnapshot()
        snapshot.unreadCount = max(0, unreadCount)
        snapshot.articles = Array(articles.prefix(6))
        snapshot.updatedAt = Date()
        saveSnapshot(snapshot)
    }

    static func updateHotItems(_ hotItems: [WidgetHotItem]) {
        var snapshot = loadSnapshot()
        snapshot.hotItems = Array(hotItems.prefix(6))
        snapshot.updatedAt = Date()
        saveSnapshot(snapshot)
    }

    // MARK: - Shared Credentials for Share Extension

    static func saveSharedCredentials(serverURL: String, token: String) {
        let creds = SharedCredentials(serverURL: serverURL, token: token)
        guard let data = try? encoder.encode(creds) else { return }
        if let dir = containerURL {
            let fileURL = dir.appendingPathComponent(credentialsFileName)
            #if os(iOS)
            try? data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            #else
            try? data.write(to: fileURL, options: [.atomic])
            #endif
        }
        defaults?.set(serverURL, forKey: serverURLDefaultsKey)
    }

    static func loadSharedCredentials() -> SharedCredentials? {
        if let dir = containerURL {
            let fileURL = dir.appendingPathComponent(credentialsFileName)
            if let data = try? Data(contentsOf: fileURL),
               let creds = try? decoder.decode(SharedCredentials.self, from: data),
               !creds.token.isEmpty {
                return creds
            }
        }
        return nil
    }

    static func clearSharedCredentials() {
        if let dir = containerURL {
            let fileURL = dir.appendingPathComponent(credentialsFileName)
            try? FileManager.default.removeItem(at: fileURL)
        }
        defaults?.removeObject(forKey: serverURLDefaultsKey)
    }
}
