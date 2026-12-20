import SwiftUI

struct MainTabView: View {
    @Bindable var authManager: AuthManager
    @Bindable var syncEngine: SyncEngine

    var body: some View {
        TabView {
            FeedsListView(apiClient: authManager.apiClient, syncEngine: syncEngine)
                .tabItem {
                    Label("阅读", systemImage: "newspaper")
                }

            HotBoardsView(apiClient: authManager.apiClient)
                .tabItem {
                    Label("热榜", systemImage: "flame")
                }

            MarketView(apiClient: authManager.apiClient)
                .tabItem {
                    Label("行情", systemImage: "chart.line.uptrend.xyaxis")
                }

            SearchView(apiClient: authManager.apiClient, syncEngine: syncEngine)
                .tabItem {
                    Label("搜索", systemImage: "magnifyingglass")
                }

            SettingsView(authManager: authManager, syncEngine: syncEngine)
                .tabItem {
                    Label("设置", systemImage: "gearshape")
                }
        }
    }
}
