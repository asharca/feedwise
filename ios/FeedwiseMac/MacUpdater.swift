#if os(macOS)
import Sparkle

/// Updates the app from the feed the release workflow publishes; `SUFeedURL` in Info.plist names it.
@MainActor
final class MacUpdater {
    static let shared = MacUpdater()

    private let controller = SPUStandardUpdaterController(
        startingUpdater: false,
        updaterDelegate: nil,
        userDriverDelegate: nil
    )

    func start() { controller.startUpdater() }

    func checkForUpdates() { controller.checkForUpdates(nil) }

    var checksAutomatically: Bool {
        get { controller.updater.automaticallyChecksForUpdates }
        set { controller.updater.automaticallyChecksForUpdates = newValue }
    }

    var downloadsAutomatically: Bool {
        get { controller.updater.automaticallyDownloadsUpdates }
        set { controller.updater.automaticallyDownloadsUpdates = newValue }
    }
}
#endif
