#if os(macOS)
import AppKit

/// Single-key reading shortcuts. These cannot be menu shortcuts: they must stay out of text fields.
@MainActor
final class MacKeyShortcutMonitor {
    private var monitor: Any?

    func start(workspace: ReadingWorkspace) {
        stop()
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak workspace] event in
            guard let workspace, Self.handle(event, workspace) else { return event }
            return nil
        }
    }

    func stop() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
    }

    private static func handle(_ event: NSEvent, _ workspace: ReadingWorkspace) -> Bool {
        guard workspace.isReading,
              event.modifierFlags.isDisjoint(with: [.command, .control, .option]),
              let window = event.window, window.identifier?.rawValue == "main", window.attachedSheet == nil,
              !(window.firstResponder is NSText)
        else { return false }

        let key = event.charactersIgnoringModifiers?.lowercased()
        switch key {
        case "j": workspace.selectNeighbor(offset: 1)
        case "k": workspace.selectNeighbor(offset: -1)
        case " ":
            if event.modifierFlags.contains(.shift) {
                Task { _ = await workspace.reader.scrollPage(forward: false) }
            } else {
                Task { await workspace.pageDownOrAdvance() }
            }
        case "n", "m", "s", "o", "f":
            guard !event.isARepeat else { return true }
            if key == "n" {
                Task { await workspace.selectNextUnread() }
                return true
            }
            guard let article = workspace.reader.article else { return false }
            switch key {
            case "m":
                if event.modifierFlags.contains(.shift) {
                    workspace.reader.setFinished(article, to: false)
                } else {
                    workspace.toggleFinished(article)
                }
            case "s": workspace.toggleStar(article)
            case "o": workspace.openInBrowser(article)
            default: Task { await workspace.reader.toggleFullText() }
            }
        default:
            return false
        }
        return true
    }
}
#endif
