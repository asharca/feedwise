import SwiftUI

/// A list row that says why nothing loaded and offers another try.
struct LoadFailure: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label("加载失败", systemImage: "wifi.exclamationmark")
        } description: {
            Text(message)
        } actions: {
            Button("重试", action: retry).buttonStyle(.bordered)
        }
    }
}
