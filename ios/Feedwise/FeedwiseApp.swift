import SwiftData
import SwiftUI

@main
struct FeedwiseApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    let modelContainer: ModelContainer
    @State private var authManager = AuthManager()

    init() {
        do {
            let schema = Schema([
                CachedFolder.self,
                CachedFeed.self,
                CachedArticle.self,
                PendingMutation.self,
            ])
            let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: false)
            self.modelContainer = try ModelContainer(for: schema, configurations: [config])
        } catch {
            fatalError("Failed to initialize SwiftData ModelContainer: \(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView(authManager: authManager, modelContext: modelContainer.mainContext)
                .modelContainer(modelContainer)
                .onOpenURL { url in
                    DeepLinkRouter.shared.handle(url)
                }
        }
    }
}

private struct RootView: View {
    @Bindable var authManager: AuthManager
    @State private var syncEngine: SyncEngine
    @Environment(\.scenePhase) private var scenePhase

    init(authManager: AuthManager, modelContext: ModelContext) {
        self.authManager = authManager
        self._syncEngine = State(
            initialValue: SyncEngine(apiClient: authManager.apiClient, modelContext: modelContext)
        )
    }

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
