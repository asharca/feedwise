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
    #if os(macOS)
    private let workspace: MacWorkspace
    #endif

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
            let workspace = MacWorkspace(
                apiClient: auth.apiClient,
                syncEngine: sync,
                modelContext: container.mainContext
            )
            self.workspace = workspace
            MacStatusBarController.shared.prepare(
                authManager: auth,
                workspace: workspace,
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
            MacRootView(authManager: authManager, workspace: workspace)
                .modelContainer(modelContainer)
                .onOpenURL { DeepLinkRouter.shared.handle($0) }
        }
        .defaultSize(width: 1220, height: 800)
        .commands { MacCommands(workspace: workspace) }

        Settings {
            MacSettingsView(authManager: authManager, workspace: workspace)
                .modelContainer(modelContainer)
        }
        #else
        WindowGroup {
            RootView(authManager: authManager, syncEngine: syncEngine)
                .modelContainer(modelContainer)
                .onOpenURL { DeepLinkRouter.shared.handle($0) }
        }
        #endif
    }
}

#if os(iOS)
private struct RootView: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            switch authManager.state {
            case .checking:
                ConnectingView()
            case .unauthenticated:
                LoginView(authManager: authManager)
            case .authenticated:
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
            }
        }
        .task {
            await authManager.bootstrap()
        }
    }
}
#elseif os(macOS)
private struct MacRootView: View {
    @Bindable var authManager: AuthManager
    let workspace: MacWorkspace
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        Group {
            switch authManager.state {
            case .checking:
                ConnectingView()
            case .unauthenticated:
                LoginView(authManager: authManager)
            case .authenticated:
                MacMainView(workspace: workspace)
                    .onAppear { workspace.start() }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { workspace.didBecomeActive() }
        }
        .onAppear {
            MacStatusBarController.shared.openMainWindowAction = { openWindow(id: "main") }
        }
        .task {
            // Reopening the window must not flash the connecting screen again.
            if authManager.currentUser == nil { await authManager.bootstrap() }
        }
    }
}
#endif

private struct ConnectingView: View {
    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "dot.radiowaves.left.and.right")
                .font(.system(size: 44, weight: .semibold))
                .foregroundStyle(Color.accentColor)
            ProgressView("正在连接 Feedwise…")
        }
    }
}
