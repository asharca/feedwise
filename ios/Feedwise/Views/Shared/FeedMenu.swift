import SwiftUI

/// Context menu of a subscription. Renaming and unsubscribing first need a dialog from the host view.
struct FeedMenu: View {
    let workspace: ReadingWorkspace
    let feed: CachedFeed
    let folders: [CachedFolder]
    let onRename: () -> Void
    let onUnsubscribe: () -> Void

    var body: some View {
        Button("全部标为已读", systemImage: "checkmark.circle") {
            workspace.markAllRead(in: .feed(feed.feedId, feed.title))
        }
        .disabled(feed.unreadCount <= 0)
        Button("立即抓取", systemImage: "arrow.clockwise") { workspace.refreshFeed(feed) }
        Divider()
        if let url = feed.siteUrl.flatMap(URL.init(string:)) {
            Button("打开网站", systemImage: "safari") { PlatformURLOpener.open(url) }
        }
        Button("拷贝订阅地址", systemImage: "doc.on.doc") { PlatformClipboard.copy(feed.url) }
        Divider()
        Button("重命名…", systemImage: "pencil", action: onRename)
        Menu("移动到", systemImage: "folder") {
            ForEach(folders) { folder in
                Button(folder.name) { workspace.move(feed, toFolder: folder.id) }
                    .disabled(folder.id == feed.folderId)
            }
            Divider()
            Button("不分组") { workspace.move(feed, toFolder: nil) }
                .disabled(feed.folderId == nil)
        }
        Button("取消订阅…", systemImage: "trash", role: .destructive, action: onUnsubscribe)
    }
}
