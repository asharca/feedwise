import SwiftData
import SwiftUI

@main
struct FeedwiseApp: App {
    #if os(iOS)
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    #elseif os(macOS)
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    #endif

    let modelContainer: ModelContainer
    private let authManager: AuthManager
    private let syncEngine: SyncEngine
    private let commandsState = ReaderCommandsState()

    init() {
        do {
            let schema = Schema([
                CachedFolder.self,
                CachedFeed.self,
                CachedArticle.self,
                PendingMutation.self,
            ])
            let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: false)
            let container = try ModelContainer(for: schema, configurations: [config])
            let auth = AuthManager()
            let sync = SyncEngine(apiClient: auth.apiClient, modelContext: container.mainContext)
            self.modelContainer = container
            self.authManager = auth
            self.syncEngine = sync
            #if os(macOS)
            MacStatusBarController.shared.prepare(
                authManager: auth,
                syncEngine: sync,
                modelContainer: container
            )
            #endif
        } catch {
            fatalError("Failed to initialize SwiftData ModelContainer: \(error)")
        }
    }

    var body: some Scene {
        #if os(macOS)
        Window("Feedwise", id: "main") {
            RootView(
                authManager: authManager,
                syncEngine: syncEngine,
                commandsState: commandsState
            )
            .modelContainer(modelContainer)
            .onOpenURL { url in
                DeepLinkRouter.shared.handle(url)
            }
        }
        .defaultSize(width: 1220, height: 800)
        .commands {
            FeedwiseMacCommands(commandsState: commandsState)
        }

        Settings {
            MacSettingsView(authManager: authManager, syncEngine: syncEngine)
                .modelContainer(modelContainer)
        }
        #else
        WindowGroup {
            RootView(
                authManager: authManager,
                syncEngine: syncEngine,
                commandsState: commandsState
            )
            .modelContainer(modelContainer)
            .onOpenURL { url in
                DeepLinkRouter.shared.handle(url)
            }
        }
        #endif
    }
}

private struct RootView: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine
    let commandsState: ReaderCommandsState
    @Environment(\.scenePhase) private var scenePhase
    #if os(macOS)
    @Environment(\.openWindow) private var openWindow
    #endif

    var body: some View {
        Group {
            switch authManager.state {
            case .checking:
                VStack(spacing: 16) {
                    Image(systemName: "dot.radiowaves.left.and.right")
                        .font(.system(size: 44, weight: .semibold))
                        .foregroundStyle(Color.accentColor)
                    ProgressView("正在连接 Feedwise…")
                }
            case .unauthenticated:
                LoginView(authManager: authManager)
            case .authenticated:
                #if os(macOS)
                MacMainView(
                    authManager: authManager,
                    syncEngine: syncEngine,
                    commandsState: commandsState
                )
                .task {
                    PushNotificationManager.shared.bindAPIClient(authManager.apiClient)
                    await syncEngine.sync()
                    await PushNotificationManager.shared.syncDeviceRegistrationIfPossible(apiClient: authManager.apiClient)
                    BackgroundHotMonitor.startMacPolling(apiClient: authManager.apiClient)
                }
                .onChange(of: scenePhase) { _, newPhase in
                    if newPhase == .active {
                        let shouldSync = syncEngine.lastSyncedAt.map { Date().timeIntervalSince($0) > 30 } ?? true
                        Task {
                            if shouldSync {
                                await syncEngine.sync()
                            }
                            await PushNotificationManager.shared.refreshStatus()
                        }
                    }
                }
                #else
                MainTabView(authManager: authManager, syncEngine: syncEngine)
                    .task {
                        PushNotificationManager.shared.bindAPIClient(authManager.apiClient)
                        await syncEngine.sync()
                        await PushNotificationManager.shared.syncDeviceRegistrationIfPossible(apiClient: authManager.apiClient)
                    }
                    .onChange(of: scenePhase) { _, newPhase in
                        if newPhase == .active {
                            Task {
                                await syncEngine.sync()
                                await PushNotificationManager.shared.refreshStatus()
                            }
                        } else if newPhase == .background {
                            BackgroundHotMonitor.scheduleNextRefresh()
                        }
                    }
                #endif
            }
        }
        #if os(macOS)
        .onAppear {
            MacStatusBarController.shared.openMainWindowAction = {
                openWindow(id: "main")
            }
        }
        #endif
        .task {
            await authManager.bootstrap()
        }
    }
}

#if os(macOS)
private struct FeedwiseMacCommands: Commands {
    let commandsState: ReaderCommandsState

    var body: some Commands {
        CommandGroup(after: .newItem) {
            Button("添加订阅…") {
                commandsState.addFeedToken += 1
            }
            .keyboardShortcut("n", modifiers: .command)

            Button("立即同步") {
                commandsState.syncToken += 1
            }
            .keyboardShortcut("r", modifiers: .command)

            Button("全部标为已读…") {
                commandsState.onMarkAllRead?()
            }
            .keyboardShortcut("a", modifiers: [.command, .shift])
        }

        CommandMenu("导航") {
            Button("未读") { commandsState.navigationRequest = .unread }
                .keyboardShortcut("1", modifiers: .command)
            Button("全部文章") { commandsState.navigationRequest = .all }
                .keyboardShortcut("2", modifiers: .command)
            Button("星标收藏") { commandsState.navigationRequest = .starred }
                .keyboardShortcut("3", modifiers: .command)
            Button("热榜") { commandsState.navigationRequest = .hot }
                .keyboardShortcut("4", modifiers: .command)
            Button("AI 助手") { commandsState.navigationRequest = .ai }
                .keyboardShortcut("5", modifiers: .command)
            Divider()
            Button("搜索") { commandsState.focusSearchToken += 1 }
                .keyboardShortcut("f", modifiers: .command)
        }

        CommandMenu("文章") {
            Button("下一篇") { commandsState.onSelectNext?() }
                .keyboardShortcut(.downArrow, modifiers: .command)
            Button("上一篇") { commandsState.onSelectPrevious?() }
                .keyboardShortcut(.upArrow, modifiers: .command)
            Divider()
            Button("切换已读 / 未读") { commandsState.onToggleRead?() }
                .keyboardShortcut("m", modifiers: [.command, .shift])
            Button("切换星标") { commandsState.onToggleStar?() }
                .keyboardShortcut("s", modifiers: [.command, .shift])
            Button("打开原网页") { commandsState.onOpenOriginal?() }
                .keyboardShortcut("o", modifiers: [.command, .shift])
            Button("切换原文 / 全文") { commandsState.onToggleFullText?() }
                .keyboardShortcut("f", modifiers: [.command, .shift])
            Divider()
            Button("增大字号") { commandsState.onIncreaseFontSize?() }
                .keyboardShortcut("=", modifiers: .command)
            Button("减小字号") { commandsState.onDecreaseFontSize?() }
                .keyboardShortcut("-", modifiers: .command)
        }
    }
}
#endif
