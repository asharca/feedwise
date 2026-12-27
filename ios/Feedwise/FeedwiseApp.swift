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
    private let workspace: ReadingWorkspace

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
            let workspace = ReadingWorkspace(
                apiClient: auth.apiClient,
                syncEngine: sync,
                modelContext: container.mainContext
            )
            self.workspace = workspace
            #if os(macOS)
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
            RootView(authManager: authManager, workspace: workspace)
                .modelContainer(modelContainer)
                .onOpenURL { DeepLinkRouter.shared.handle($0) }
        }
        .defaultSize(width: 1220, height: 800)
        .commands {
            ReadingCommands(workspace: workspace)
            CommandGroup(after: .appInfo) {
                Button("检查更新…") { MacUpdater.shared.checkForUpdates() }
            }
        }

        Settings {
            MacSettingsView(authManager: authManager, workspace: workspace)
                .modelContainer(modelContainer)
        }
        #else
        WindowGroup {
            RootView(authManager: authManager, workspace: workspace)
                .modelContainer(modelContainer)
                .onOpenURL { DeepLinkRouter.shared.handle($0) }
        }
        .commands { ReadingCommands(workspace: workspace) }
        #endif
    }
}

private struct RootView: View {
    @Bindable var authManager: AuthManager
    let workspace: ReadingWorkspace
    @Environment(\.scenePhase) private var scenePhase
    #if os(macOS)
    @Environment(\.openWindow) private var openWindow
    #endif

    var body: some View {
        Group {
            switch authManager.state {
            case .checking:
                ConnectingView()
            case .unauthenticated:
                LoginView(authManager: authManager)
            case .authenticated:
                main
                    .safeAreaInset(edge: .top, spacing: 0) {
                        if workspace.isReading, workspace.selectedArticleId == nil, !workspace.isShowingSettings {
                            InstantPrompt()
                        }
                    }
                    .onAppear { workspace.start() }
            }
        }
        .onChange(of: authManager.state) { _, state in
            // The saved session turned out to be expired. Signing in again starts afresh.
            if state == .unauthenticated { workspace.stop() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { workspace.didBecomeActive() }
            #if os(iOS)
            if phase == .background, authManager.currentUser != nil { workspace.didEnterBackground() }
            #endif
        }
        #if os(macOS)
        .onAppear {
            MacStatusBarController.shared.openMainWindowAction = { openWindow(id: "main") }
        }
        #endif
        .task {
            // Reopening the window must not flash the connecting screen again.
            if authManager.currentUser == nil { await authManager.bootstrap() }
        }
    }

    private var main: some View {
        #if os(macOS)
        MacMainView(workspace: workspace)
        #else
        MainView(authManager: authManager, workspace: workspace)
        #endif
    }
}

private struct ConnectingView: View {
    var body: some View {
        VStack(spacing: 16) {
            BrandMark()
                .fill(Color.accentColor)
                .frame(width: 44, height: 44)
            ProgressView("正在连接 Feedwise…")
        }
    }
}
