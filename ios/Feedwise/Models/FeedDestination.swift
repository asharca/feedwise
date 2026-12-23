import Foundation

enum FeedDestination: Hashable {
    case all
    case unread
    case starred
    case view(String)
    case folder(String, String)
    case feed(String, String)

    var title: String {
        switch self {
        case .all: return "全部文章"
        case .unread: return "未读"
        case .starred: return "星标收藏"
        case .view(let view):
            switch view {
            case "picture": return "图片"
            case "video": return "视频"
            case "audio": return "音频"
            default: return "文章"
            }
        case .folder(_, let name), .feed(_, let name): return name
        }
    }

    /// Starred articles are kept on purpose, so they are never swept as read in bulk.
    var allowsMarkAllRead: Bool { self != .starred }
}
