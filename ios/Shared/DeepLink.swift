import Foundation

enum FeedwiseDeepLink: Equatable {
    case article(id: String)
    case hot(sourceKey: String?, url: URL?)
    case radar(UUID)
    case market(asset: String)
    case reader
    case subscribe(url: String)
    case ai
    case hotPush

    static func parse(_ url: URL) -> FeedwiseDeepLink? {
        guard url.scheme?.lowercased() == "feedwise" else { return nil }
        let host = (url.host ?? "").lowercased()
        let pathParts = url.pathComponents.filter { $0 != "/" }
        let queryItems = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []

        func queryValue(_ name: String) -> String? {
            queryItems.first(where: { $0.name == name })?.value?.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        switch host {
        case "article":
            guard let id = pathParts.first?.removingPercentEncoding, !id.isEmpty else {
                return nil
            }
            return .article(id: id)

        case "radar":
            guard pathParts.count == 1, let batch = UUID(uuidString: pathParts[0]) else { return nil }
            return .radar(batch)

        case "market":
            guard let asset = queryValue("asset"), !asset.isEmpty,
                  asset.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") })
            else { return nil }
            return .market(asset: asset)

        case "hot":
            let sourceKey = pathParts.first?.removingPercentEncoding
            let cleanedSource = (sourceKey?.isEmpty == false && sourceKey != "all") ? sourceKey : nil
            let targetURL = queryValue("url").flatMap { raw -> URL? in
                guard let parsed = URL(string: raw),
                      let scheme = parsed.scheme?.lowercased(),
                      parsed.host?.isEmpty == false, scheme == "http" || scheme == "https"
                else { return nil }
                return parsed
            }
            return .hot(sourceKey: cleanedSource, url: targetURL)

        case "reader":
            return .reader

        case "subscribe":
            guard let raw = queryValue("url"), !raw.isEmpty,
                  let parsed = URL(string: raw),
                  let scheme = parsed.scheme?.lowercased(),
                  scheme == "http" || scheme == "https"
            else { return nil }
            return .subscribe(url: raw)

        case "ai":
            return .ai

        case "hot-push", "hotpush", "notifications":
            return .hotPush

        default:
            return nil
        }
    }

    var url: URL {
        switch self {
        case .article(let id):
            let encoded = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
            return URL(string: "feedwise://article/\(encoded)")!
        case .hot(let sourceKey, let targetURL):
            var components = URLComponents()
            components.scheme = "feedwise"
            components.host = "hot"
            if let sourceKey, !sourceKey.isEmpty {
                components.path = "/\(sourceKey)"
            }
            if let targetURL {
                components.queryItems = [URLQueryItem(name: "url", value: targetURL.absoluteString)]
            }
            return components.url ?? URL(string: "feedwise://hot")!
        case .market(let asset):
            return URL(string: "feedwise://market?asset=\(asset)")!
        case .radar(let batch):
            return URL(string: "feedwise://radar/\(batch.uuidString.lowercased())")!
        case .reader:
            return URL(string: "feedwise://reader")!
        case .subscribe(let rawURL):
            var components = URLComponents()
            components.scheme = "feedwise"
            components.host = "subscribe"
            components.queryItems = [URLQueryItem(name: "url", value: rawURL)]
            return components.url ?? URL(string: "feedwise://reader")!
        case .ai:
            return URL(string: "feedwise://ai")!
        case .hotPush:
            return URL(string: "feedwise://hot-push")!
        }
    }
}
