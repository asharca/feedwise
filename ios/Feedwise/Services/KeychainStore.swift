import Foundation
import Security

enum KeychainStore {
    private static let service = "top.ashark.feedwise"
    private static let tokenAccount = "bearer-token"

    #if os(macOS)
    private static let lock = NSLock()
    private static var hasLoadedCache = false
    private static var cachedToken: String?

    private static var fallbackFileURL: URL? {
        guard let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            return nil
        }
        return base
            .appendingPathComponent(service, isDirectory: true)
            .appendingPathComponent("session.token")
    }

    private static func baseQuery(includeAccessible: Bool = false) -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: tokenAccount,
            kSecUseDataProtectionKeychain as String: true,
        ]
        if includeAccessible {
            query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        }
        return query
    }

    private static func writeFallbackToken(_ data: Data) {
        guard let url = fallbackFileURL else { return }
        let dir = url.deletingLastPathComponent()
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? data.write(to: url, options: [.atomic])
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
    }

    private static func readFallbackToken() -> String? {
        guard let url = fallbackFileURL,
              let data = try? Data(contentsOf: url),
              let token = String(data: data, encoding: .utf8),
              !token.isEmpty
        else { return nil }
        return token
    }

    private static func removeFallbackToken() {
        guard let url = fallbackFileURL else { return }
        try? FileManager.default.removeItem(at: url)
    }

    static func saveToken(_ token: String) {
        guard let data = token.data(using: .utf8) else { return }
        lock.lock()
        cachedToken = token
        hasLoadedCache = true
        lock.unlock()

        let deleteQuery = baseQuery()
        SecItemDelete(deleteQuery as CFDictionary)
        var attributes = baseQuery(includeAccessible: true)
        attributes[kSecValueData as String] = data
        let status = SecItemAdd(attributes as CFDictionary, nil)
        if status == errSecSuccess {
            removeFallbackToken()
        } else {
            writeFallbackToken(data)
        }
    }

    static func loadToken() -> String? {
        lock.lock()
        if hasLoadedCache {
            let value = cachedToken
            lock.unlock()
            return value
        }
        lock.unlock()

        var query = baseQuery()
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        let loaded: String?
        if status == errSecSuccess, let data = result as? Data, let token = String(data: data, encoding: .utf8), !token.isEmpty {
            loaded = token
        } else {
            loaded = readFallbackToken()
        }

        lock.lock()
        cachedToken = loaded
        hasLoadedCache = true
        lock.unlock()
        return loaded
    }

    static func clearToken() {
        lock.lock()
        cachedToken = nil
        hasLoadedCache = true
        lock.unlock()

        SecItemDelete(baseQuery() as CFDictionary)
        removeFallbackToken()
    }
    #else
    static func saveToken(_ token: String) {
        guard let data = token.data(using: .utf8) else { return }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: tokenAccount,
        ]
        SecItemDelete(query as CFDictionary)
        var attributes = query
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(attributes as CFDictionary, nil)
    }

    static func loadToken() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: tokenAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func clearToken() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: tokenAccount,
        ]
        SecItemDelete(query as CFDictionary)
    }
    #endif
}

enum AppPreferences {
    static let defaultServerURL = "https://feedwise.ashark.top"

    private static let serverURLKey = "feedwise.serverURL"
    private static let syncCursorKey = "feedwise.lastSyncCursor"
    private static let lastSeqKey = "feedwise.lastArticleSeq"
    private static let articleHorizonKey = "feedwise.articleHorizon"
    private static let userKey = "feedwise.currentUser"
    private static let fontSizeKey = "feedwise.readerFontSize"
    private static let localHotPushEnabledKey = "feedwise.localHotPushEnabled"
    private static let localHotKeywordsKey = "feedwise.localHotKeywords"
    private static let seenLocalHotIdsKey = "feedwise.seenLocalHotIds"
    private static let apnsTokenKey = "feedwise.apnsTokenHex"

    static func normalizeServerURL(_ raw: String) -> String {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while trimmed.hasSuffix("/") {
            trimmed.removeLast()
        }
        if !trimmed.isEmpty && !trimmed.contains("://") {
            trimmed = "https://\(trimmed)"
        }
        return trimmed
    }

    static var serverURL: String {
        get {
            let stored = UserDefaults.standard.string(forKey: serverURLKey) ?? defaultServerURL
            return normalizeServerURL(stored.isEmpty ? defaultServerURL : stored)
        }
        set {
            UserDefaults.standard.set(normalizeServerURL(newValue), forKey: serverURLKey)
        }
    }

    /// Who the saved token belongs to, so the app can open without asking the server first.
    static var currentUser: MobileUserDTO? {
        get { UserDefaults.standard.data(forKey: userKey).flatMap { try? JSONDecoder().decode(MobileUserDTO.self, from: $0) } }
        set { UserDefaults.standard.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: userKey) }
    }

    static var lastSyncCursor: String? {
        get { UserDefaults.standard.string(forKey: syncCursorKey) }
        set { UserDefaults.standard.set(newValue, forKey: syncCursorKey) }
    }

    static var lastArticleSeq: Int? {
        get {
            guard UserDefaults.standard.object(forKey: lastSeqKey) != nil else { return nil }
            return UserDefaults.standard.integer(forKey: lastSeqKey)
        }
        set {
            if let value = newValue {
                UserDefaults.standard.set(value, forKey: lastSeqKey)
            } else {
                UserDefaults.standard.removeObject(forKey: lastSeqKey)
            }
        }
    }

    /// Every visible article newer than this is cached. Older ones are only cached piecemeal, so a
    /// list that shows them must first page through the server. Nil until the first complete sync.
    static var articleHorizon: Date? {
        get { UserDefaults.standard.object(forKey: articleHorizonKey) as? Date }
        set { UserDefaults.standard.set(newValue, forKey: articleHorizonKey) }
    }

    private static var readerFontSize: Double {
        get {
            let val = UserDefaults.standard.double(forKey: fontSizeKey)
            return val >= 13 && val <= 28 ? val : 17
        }
        set {
            let clamped = min(28, max(13, newValue))
            UserDefaults.standard.set(clamped, forKey: fontSizeKey)
        }
    }

    static var readerStyle: ReaderStyle {
        get {
            let defaults = UserDefaults.standard
            var style = ReaderStyle(fontSize: readerFontSize)
            style.usesSerif = defaults.bool(forKey: "feedwise.readerUsesSerif")
            style.lineHeight = defaults.object(forKey: "feedwise.readerLineHeight") as? Double ?? style.lineHeight
            style.contentWidth = defaults.object(forKey: "feedwise.readerContentWidth") as? Double ?? style.contentWidth
            return style
        }
        set {
            readerFontSize = newValue.fontSize
            let defaults = UserDefaults.standard
            defaults.set(newValue.usesSerif, forKey: "feedwise.readerUsesSerif")
            defaults.set(newValue.lineHeight, forKey: "feedwise.readerLineHeight")
            defaults.set(newValue.contentWidth, forKey: "feedwise.readerContentWidth")
        }
    }

    static var localHotPushEnabled: Bool {
        get { UserDefaults.standard.bool(forKey: localHotPushEnabledKey) }
        set { UserDefaults.standard.set(newValue, forKey: localHotPushEnabledKey) }
    }

    static var localHotKeywords: [String] {
        get { UserDefaults.standard.stringArray(forKey: localHotKeywordsKey) ?? [] }
        set {
            let cleaned = Array(
                NSOrderedSet(array: newValue.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty })
            ) as? [String] ?? []
            UserDefaults.standard.set(cleaned, forKey: localHotKeywordsKey)
        }
    }

    static var seenLocalHotIds: [String] {
        get { UserDefaults.standard.stringArray(forKey: seenLocalHotIdsKey) ?? [] }
        set {
            let capped = Array(newValue.suffix(300))
            UserDefaults.standard.set(capped, forKey: seenLocalHotIdsKey)
        }
    }

    static var savedApnsTokenHex: String? {
        get { UserDefaults.standard.string(forKey: apnsTokenKey) }
        set { UserDefaults.standard.set(newValue, forKey: apnsTokenKey) }
    }

    static func resetSyncState() {
        lastSyncCursor = nil
        lastArticleSeq = nil
        articleHorizon = nil
    }
}
