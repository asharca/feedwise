#if os(macOS)
import AppKit

@MainActor
final class MacKeyShortcutMonitor {
    private var monitor: Any?
    private weak var commandsState: ReaderCommandsState?

    func start(commandsState: ReaderCommandsState) {
        stop()
        self.commandsState = commandsState
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self else { return event }
            return self.handle(event) ? nil : event
        }
    }

    func stop() {
        if let monitor {
            NSEvent.removeMonitor(monitor)
            self.monitor = nil
        }
    }

    private func handle(_ event: NSEvent) -> Bool {
        let disallowed: NSEvent.ModifierFlags = [.command, .control, .option]
        if !event.modifierFlags.intersection(disallowed).isEmpty {
            return false
        }

        if let responder = NSApp?.keyWindow?.firstResponder {
            if responder is NSText || responder is NSTextView || responder is NSTextField {
                return false
            }
        }

        guard let commands = commandsState,
              let key = event.charactersIgnoringModifiers?.lowercased(),
              key.count == 1
        else { return false }

        switch key {
        case "j":
            guard let action = commands.onSelectNext else { return false }
            action()
            return true
        case "k":
            guard let action = commands.onSelectPrevious else { return false }
            action()
            return true
        case "m":
            guard let action = commands.onToggleRead else { return false }
            action()
            return true
        case "s":
            guard let action = commands.onToggleStar else { return false }
            action()
            return true
        case "o":
            guard let action = commands.onOpenOriginal else { return false }
            action()
            return true
        case "f":
            guard let action = commands.onToggleFullText else { return false }
            action()
            return true
        default:
            return false
        }
    }
}
#endif
