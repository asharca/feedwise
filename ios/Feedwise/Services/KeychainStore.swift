import Foundation
import Security

enum KeychainStore {
    private static let service = "top.ashark.feedwise"
    private static let tokenAccount = "bearer-token"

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
}

enum AppPreferences {
    static let defaultServerURL = "https://feedwise.ashark.top"

    private static let serverURLKey = "feedwise.serverURL"
    private static let syncCursorKey = "feedwise.lastSyncCursor"
    private static let lastSeqKey = "feedwise.lastArticleSeq"
    private static let fontSizeKey = "feedwise.readerFontSize"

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

    static var readerFontSize: Double {
        get {
            let val = UserDefaults.standard.double(forKey: fontSizeKey)
            return val >= 13 && val <= 28 ? val : 17
        }
        set {
            let clamped = min(28, max(13, newValue))
            UserDefaults.standard.set(clamped, forKey: fontSizeKey)
        }
    }

    static func resetSyncState() {
        lastSyncCursor = nil
        lastArticleSeq = nil
    }
}
