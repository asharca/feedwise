import SwiftUI

struct ClearCacheButton: View {
    let syncEngine: SyncEngine
    let pendingCount: Int
    @State private var isConfirming = false

    var body: some View {
        Button(role: .destructive) { isConfirming = true } label: {
            Label("清空本地缓存", systemImage: "trash")
        }
        .confirmationDialog("清空本地缓存？", isPresented: $isConfirming, titleVisibility: .visible) {
            Button("清空并重新同步", role: .destructive) {
                Task { await syncEngine.rebuildCache() }
            }
            Button("取消", role: .cancel) {}
        } message: {
            Text(
                pendingCount > 0
                    ? "文章会重新下载。还有 \(pendingCount) 项离线操作没有提交，连不上服务器时会丢失。"
                    : "文章会重新下载，已读和星标不受影响。"
            )
        }
    }
}
