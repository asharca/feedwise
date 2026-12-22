import Foundation
import Observation

@MainActor
@Observable
final class DeepLinkRouter {
    static let shared = DeepLinkRouter()

    enum AppTab: Hashable {
        case reader
        case hot
        case ai
        case market
        case settings
    }

    var selectedTab: AppTab = .reader
    var pendingArticleId: String?
    var pendingHotSourceKey: String?
    var pendingHotURL: URL?
    var pendingSubscribeURL: String?
    var showHotPushRules: Bool = false

    /// Set on macOS, where the workspace navigates directly instead of observing pending values.
    @ObservationIgnored var linkHandler: ((FeedwiseDeepLink) -> Void)?

    func handle(_ url: URL) {
        guard let link = FeedwiseDeepLink.parse(url) else { return }
        open(link)
    }

    private func open(_ link: FeedwiseDeepLink) {
        if let linkHandler {
            linkHandler(link)
            return
        }
        switch link {
        case .article(let id):
            selectedTab = .reader
            pendingArticleId = id
        case .hot(let sourceKey, let targetURL):
            selectedTab = .hot
            pendingHotSourceKey = sourceKey
            pendingHotURL = targetURL
        case .reader:
            selectedTab = .reader
        case .subscribe(let rawURL):
            selectedTab = .reader
            pendingSubscribeURL = rawURL
        case .ai:
            selectedTab = .ai
        case .hotPush:
            selectedTab = .hot
            showHotPushRules = true
        }
    }

    func handleNotificationUserInfo(_ userInfo: [AnyHashable: Any]) {
        if let feedwise = userInfo["feedwise"] as? [String: Any] {
            if let deepLinkStr = feedwise["deepLink"] as? String, let url = URL(string: deepLinkStr) {
                handle(url)
                return
            }
            if let urlStr = feedwise["url"] as? String, let url = URL(string: urlStr) {
                open(.hot(sourceKey: nil, url: url))
                return
            }
        }
        if let deepLinkStr = userInfo["deepLink"] as? String, let url = URL(string: deepLinkStr) {
            handle(url)
        }
    }
}
