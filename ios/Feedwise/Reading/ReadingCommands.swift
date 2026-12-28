import SwiftUI

struct ReadingCommands: Commands {
    let workspace: ReadingWorkspace
    @AppStorage(ArticleRow.compactKey) private var isCompact = false

    private var article: CachedArticle? { workspace.isReading ? workspace.reader.article : nil }

    var body: some Commands {
        SidebarCommands()

        CommandGroup(replacing: .newItem) {
            Button("添加订阅…") { workspace.subscribeDraft = SubscribeDraft() }
                .keyboardShortcut("n")
            Button("立即同步") { Task { await workspace.refresh() } }
                .keyboardShortcut("r")
            Button("全部标为已读…") { workspace.isConfirmingMarkAllRead = true }
                .keyboardShortcut("a", modifiers: [.command, .shift])
                .disabled(workspace.markAllReadScope == nil)
        }

        CommandGroup(after: .textEditing) {
            Button("搜索文章") { workspace.focusSearch() }
                .keyboardShortcut("f")
        }

        CommandGroup(before: .sidebar) {
            Toggle("紧凑列表", isOn: $isCompact)
            Toggle("只看未读", isOn: Binding(get: { workspace.unreadOnly }, set: { workspace.setUnreadOnly($0) }))
            Divider()
            Button("放大字号") { workspace.reader.changeFontSize(by: 1) }
                .keyboardShortcut("=")
            Button("缩小字号") { workspace.reader.changeFontSize(by: -1) }
                .keyboardShortcut("-")
            Divider()
        }

        CommandMenu("前往") {
            ForEach(Array(Self.destinations.enumerated()), id: \.element) { index, item in
                Button(item.title) { workspace.select(item) }
                    .keyboardShortcut(KeyEquivalent(Character("\(index + 1)")))
            }
        }

        CommandMenu("文章") {
            Button("下一篇") { workspace.selectNeighbor(offset: 1) }
                .keyboardShortcut(.downArrow)
                .disabled(!workspace.isReading)
            Button("上一篇") { workspace.selectNeighbor(offset: -1) }
                .keyboardShortcut(.upArrow)
                .disabled(!workspace.isReading)
            Button("下一篇未读") { Task { await workspace.selectNextUnread() } }
                .keyboardShortcut(.downArrow, modifiers: [.command, .option])
                .disabled(!workspace.isReading)
            Divider()
            Group {
                Button(article?.isFinished == true ? "标为未读完" : "标为读完") { article.map(workspace.toggleFinished) }
                    .keyboardShortcut("m", modifiers: [.command, .shift])
                if let article, article.isRead && !article.isFinished {
                    Button("标为未读完") { workspace.reader.setFinished(article, to: false) }
                        .keyboardShortcut("m", modifiers: [.command, .option, .shift])
                }
                Button(article?.isStarred == true ? "取消星标" : "加星标") { article.map(workspace.toggleStar) }
                    .keyboardShortcut("s", modifiers: [.command, .shift])
                Button("显示 / 隐藏全文") { Task { await workspace.reader.toggleFullText() } }
                    .keyboardShortcut("f", modifiers: [.command, .shift])
                Button("在浏览器中打开") { article.map(workspace.openInBrowser) }
                    .keyboardShortcut("o", modifiers: [.command, .shift])
            }
            .disabled(article == nil)
        }
    }

    private static let destinations: [WorkspacePage] = [
        .reader(.unread), .reader(.all), .reader(.starred), .hot, .ai, .picks, .market,
    ]
}
