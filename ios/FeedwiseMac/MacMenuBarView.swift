#if os(macOS)
import AppKit
import SwiftData
import SwiftUI

@MainActor
final class MacStatusBarController: NSObject, NSPopoverDelegate {
    static let shared = MacStatusBarController()
    static let showMenuBarExtraKey = "feedwise.showMenuBarExtra"

    var authManager: AuthManager?
    var workspace: ReadingWorkspace?
    var modelContainer: ModelContainer?
    var openMainWindowAction: (() -> Void)?

    private var statusItem: NSStatusItem?
    private let popover = NSPopover()
    private var lastDisplayedUnread: Int = -1
    private var isStarted = false

    func prepare(authManager: AuthManager, workspace: ReadingWorkspace, modelContainer: ModelContainer) {
        self.authManager = authManager
        self.workspace = workspace
        self.modelContainer = modelContainer
    }

    func startIfConfigured() {
        guard NSApp != nil, !isStarted else { return }
        if ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil {
            return
        }
        isStarted = true
        popover.behavior = .transient
        popover.animates = true
        popover.delegate = self

        let visible = UserDefaults.standard.object(forKey: Self.showMenuBarExtraKey) as? Bool ?? true
        setVisible(visible)
        if let workspace {
            updateUnreadCount(workspace.syncEngine.totalUnreadCount)
        }
    }

    func setVisible(_ visible: Bool) {
        guard NSApp != nil else { return }
        if visible {
            if statusItem == nil {
                let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
                if let button = item.button {
                    let image = NSImage(size: NSSize(width: 16, height: 16), flipped: true) { rect in
                        guard let context = NSGraphicsContext.current?.cgContext else { return false }
                        context.addPath(BrandMark().path(in: rect.insetBy(dx: 1, dy: 1)).cgPath)
                        context.fillPath()
                        return true
                    }
                    image.isTemplate = true
                    image.accessibilityDescription = "Feedwise"
                    button.image = image
                    button.imagePosition = .imageLeading
                    button.target = self
                    button.action = #selector(togglePopover(_:))
                }
                statusItem = item
            }
            let currentCount = lastDisplayedUnread >= 0 ? lastDisplayedUnread : (workspace?.syncEngine.totalUnreadCount ?? 0)
            applyUnreadBadge(max(0, currentCount))
        } else {
            popover.performClose(nil)
            popover.contentViewController = nil
            if let item = statusItem {
                NSStatusBar.system.removeStatusItem(item)
                statusItem = nil
            }
        }
    }

    func updateUnreadCount(_ count: Int) {
        let clamped = max(0, count)
        guard clamped != lastDisplayedUnread else { return }
        lastDisplayedUnread = clamped
        applyUnreadBadge(clamped)
    }

    private func applyUnreadBadge(_ count: Int) {
        guard let button = statusItem?.button else { return }
        let title = count > 0 ? " \(count)" : ""
        if button.title != title {
            button.title = title
        }
        let tip = count > 0 ? "Feedwise · \(count) 篇未读" : "Feedwise · 全部已读"
        if button.toolTip != tip {
            button.toolTip = tip
        }
    }

    @objc private func togglePopover(_ sender: AnyObject?) {
        if popover.isShown {
            popover.performClose(sender)
            return
        }
        guard let button = statusItem?.button,
              let authManager,
              let workspace,
              let modelContainer
        else { return }

        let rootView = MacMenuBarView(
            authManager: authManager,
            workspace: workspace,
            syncEngine: workspace.syncEngine,
            onOpenMainWindow: { [weak self] in
                self?.openMainWindow()
            },
            onOpenSettings: { [weak self] in
                self?.openSettingsWindow()
            }
        )
        .modelContainer(modelContainer)

        let controller = NSHostingController(rootView: rootView)
        controller.sizingOptions = .preferredContentSize
        popover.contentViewController = controller
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
    }

    func popoverDidClose(_ notification: Notification) {
        popover.contentViewController = nil
    }

    func openMainWindow() {
        popover.performClose(nil)
        NSApp?.activate(ignoringOtherApps: true)

        if let existing = NSApp?.windows.first(where: { w in
            !(w is NSPanel)
                && w.canBecomeMain
                && w.level == .normal
                && w.identifier?.rawValue.contains("Settings") != true
                && w.title != "设置"
                && w.title != "Settings"
        }) {
            if existing.isMiniaturized {
                existing.deminiaturize(nil)
            }
            existing.makeKeyAndOrderFront(nil)
            return
        }

        if let openMainWindowAction {
            openMainWindowAction()
            return
        }

        if let windowsMenu = NSApp?.windowsMenu,
           let idx = windowsMenu.items.firstIndex(where: { $0.title == "Feedwise" })
        {
            windowsMenu.performActionForItem(at: idx)
        }
    }

    func openSettingsWindow() {
        popover.performClose(nil)
        NSApp?.activate(ignoringOtherApps: true)

        if let appSubmenu = NSApp?.mainMenu?.items.first?.submenu,
           let idx = appSubmenu.items.firstIndex(where: {
               $0.keyEquivalent == "," && $0.keyEquivalentModifierMask.contains(.command)
           })
        {
            appSubmenu.performActionForItem(at: idx)
            return
        }

        NSApp?.sendAction(Selector(("showSettingsWindow:")), to: nil, from: nil)
    }
}

struct MacMenuBarView: View {
    @Bindable var authManager: AuthManager
    let workspace: ReadingWorkspace
    @Bindable var syncEngine: SyncEngine
    let onOpenMainWindow: () -> Void
    let onOpenSettings: () -> Void

    @Query(Self.latestUnread) private var unreadArticles: [CachedArticle]

    private static var latestUnread: FetchDescriptor<CachedArticle> {
        var descriptor = FetchDescriptor<CachedArticle>(
            predicate: #Predicate { !$0.isHidden && !$0.isRead },
            sortBy: [SortDescriptor(\.sortDate, order: .reverse)]
        )
        descriptor.fetchLimit = 6
        return descriptor
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Feedwise")
                        .font(.headline)
                    Text(syncEngine.totalUnreadCount > 0 ? "\(syncEngine.totalUnreadCount) 篇未读" : "全部已读")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                }
                Spacer()
                Button {
                    Task { await syncEngine.sync() }
                } label: {
                    if syncEngine.isSyncing {
                        ProgressView()
                            .controlSize(.small)
                    } else {
                        Image(systemName: "arrow.clockwise")
                    }
                }
                .buttonStyle(.borderless)
                .help("立即同步")
                .disabled(syncEngine.isSyncing)
            }
            .padding(12)

            Divider()

            if authManager.currentUser == nil {
                VStack(spacing: 8) {
                    Text("尚未登录 Feedwise")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Button("打开主窗口登录") {
                        onOpenMainWindow()
                    }
                    .buttonStyle(.borderedProminent)
                }
                .frame(maxWidth: .infinity)
                .padding(18)
            } else if unreadArticles.isEmpty {
                Text("暂无未读文章")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .padding(18)
            } else {
                VStack(alignment: .leading, spacing: 2) {
                    ForEach(unreadArticles) { article in
                        Button {
                            workspace.openArticle(id: article.id)
                            onOpenMainWindow()
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(article.title)
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(.primary)
                                    .lineLimit(1)
                                HStack(spacing: 4) {
                                    Text(article.feedTitle ?? "订阅源")
                                    if let pct = ReadProgressPolicy.inProgressPercent(from: article.readProgress) {
                                        Text("· 已读 \(pct)%")
                                            .foregroundStyle(Color.accentColor)
                                    }
                                }
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                        }
                        .buttonStyle(MenuRowStyle())
                        .contextMenu { ArticleCompletionActions(reader: workspace.reader, article: article) }
                    }
                }
                .padding(4)
            }

            Divider()

            VStack(spacing: 2) {
                quickAction(title: "打开主窗口", systemImage: "macwindow") {
                    onOpenMainWindow()
                }
                quickAction(title: "热榜", systemImage: "flame") {
                    workspace.select(.hot)
                    onOpenMainWindow()
                }
                quickAction(title: "AI 助手", systemImage: "sparkles") {
                    workspace.select(.ai)
                    onOpenMainWindow()
                }
                Button(action: onOpenSettings) {
                    HStack {
                        Label("设置…", systemImage: "gearshape")
                        Spacer()
                        Text("⌘,")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                }
                .buttonStyle(MenuRowStyle())

                Divider()
                    .padding(.vertical, 2)

                quickAction(title: "退出 Feedwise", systemImage: "power") {
                    NSApp?.terminate(nil)
                }
            }
            .padding(4)
        }
        .frame(width: 320)
    }

    @ViewBuilder
    private func quickAction(title: String, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                Label(title, systemImage: systemImage)
                Spacer()
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
        }
        .buttonStyle(MenuRowStyle())
    }
}

/// Highlights the row under the pointer, as menus do.
private struct MenuRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Row(configuration: configuration) }

    private struct Row: View {
        let configuration: Configuration
        @State private var isHovered = false

        var body: some View {
            configuration.label
                .background(
                    Color.primary.opacity(configuration.isPressed ? 0.16 : isHovered ? 0.08 : 0),
                    in: RoundedRectangle(cornerRadius: 6)
                )
                .contentShape(Rectangle())
                .onHover { isHovered = $0 }
        }
    }
}
#endif
