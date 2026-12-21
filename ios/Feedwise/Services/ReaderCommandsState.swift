import Foundation
import Observation

@MainActor
@Observable
final class ReaderCommandsState {
    enum SidebarNavTarget: Equatable {
        case unread
        case all
        case starred
        case hot
        case ai
        case market
        case search
    }

    @ObservationIgnored
    var hasSelectedArticle: Bool = false

    // One-shot triggers observed by the macOS root shell.
    var navigationRequest: SidebarNavTarget?
    var syncToken: Int = 0
    var addFeedToken: Int = 0
    var focusSearchToken: Int = 0

    // Active view callbacks wired by ArticleListView and ArticleDetailView.
    @ObservationIgnored
    var onSelectNext: (() -> Void)?
    @ObservationIgnored
    var onSelectPrevious: (() -> Void)?
    @ObservationIgnored
    var onMarkAllRead: (() -> Void)?

    @ObservationIgnored
    var onToggleRead: (() -> Void)?
    @ObservationIgnored
    var onToggleStar: (() -> Void)?
    @ObservationIgnored
    var onOpenOriginal: (() -> Void)?
    @ObservationIgnored
    var onToggleFullText: (() -> Void)?
    @ObservationIgnored
    var onIncreaseFontSize: (() -> Void)?
    @ObservationIgnored
    var onDecreaseFontSize: (() -> Void)?

    func clearListCallbacks() {
        onSelectNext = nil
        onSelectPrevious = nil
        onMarkAllRead = nil
    }

    func clearDetailCallbacks() {
        hasSelectedArticle = false
        onToggleRead = nil
        onToggleStar = nil
        onOpenOriginal = nil
        onToggleFullText = nil
        onIncreaseFontSize = nil
        onDecreaseFontSize = nil
    }
}
