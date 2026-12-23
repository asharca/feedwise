import Foundation
import Observation

@MainActor
@Observable
final class DeepLinkRouter {
    static let shared = DeepLinkRouter()

    var pendingHotSourceKey: String?
    var pendingHotURL: URL?
    var showHotPushRules: Bool = false

    /// Set by the workspace, which does the navigating. Hot links also leave a pending value for their page.
    @ObservationIgnored var linkHandler: ((FeedwiseDeepLink) -> Void)?

    func handle(_ url: URL) {
        guard let link = FeedwiseDeepLink.parse(url) else { return }
        linkHandler?(link)
    }

    func handleNotificationUserInfo(_ userInfo: [AnyHashable: Any]) {
        if let feedwise = userInfo["feedwise"] as? [String: Any] {
            if let deepLinkStr = feedwise["deepLink"] as? String, let url = URL(string: deepLinkStr) {
                handle(url)
                return
            }
            if let urlStr = feedwise["url"] as? String, let url = URL(string: urlStr) {
                linkHandler?(.hot(sourceKey: nil, url: url))
                return
            }
        }
        if let deepLinkStr = userInfo["deepLink"] as? String, let url = URL(string: deepLinkStr) {
            handle(url)
        }
    }
}
