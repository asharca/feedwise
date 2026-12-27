import Foundation
import Observation

@MainActor
@Observable
final class DeepLinkRouter {
    static let shared = DeepLinkRouter()

    enum HotDestination: Equatable {
        case boards(source: String?, url: URL?, notifications: Bool)
        case radar(UUID?)
    }

    var marketAsset: String?

    var hotDestination: HotDestination = .boards(source: nil, url: nil, notifications: false) {
        didSet { presentationID = UUID() }
    }
    private(set) var presentationID = UUID()
    @ObservationIgnored private var consumedID: UUID?

    func consumePresentation() -> Bool {
        guard consumedID != presentationID else { return false }
        consumedID = presentationID
        return true
    }

    @ObservationIgnored private var pending: FeedwiseDeepLink?
    @ObservationIgnored var linkHandler: ((FeedwiseDeepLink) -> Void)? {
        didSet {
            if let linkHandler, let pending {
                self.pending = nil
                linkHandler(pending)
            }
        }
    }

    func handle(_ url: URL) {
        guard let link = FeedwiseDeepLink.parse(url) else { return }
        if let linkHandler { linkHandler(link) } else { pending = link }
    }

    func handleNotificationUserInfo(_ userInfo: [AnyHashable: Any]) {
        if let feedwise = userInfo["feedwise"] as? [String: Any] {
            if let deepLinkStr = feedwise["deepLink"] as? String, let url = URL(string: deepLinkStr) {
                handle(url)
                return
            }
            if let urlStr = feedwise["url"] as? String, let url = URL(string: urlStr) {
                handle(FeedwiseDeepLink.hot(sourceKey: nil, url: url).url)
                return
            }
        }
        if let deepLinkStr = userInfo["deepLink"] as? String, let url = URL(string: deepLinkStr) {
            handle(url)
        }
    }
}
