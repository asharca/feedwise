import SwiftUI

/// Opening an article clears its unread dot but does not finish it. Offer both actions in that state.
struct ArticleCompletionActions: View {
    let reader: ArticleReader
    let article: CachedArticle

    var body: some View {
        if !article.isFinished {
            Button("标为读完", systemImage: "checkmark.circle") { reader.setFinished(article, to: true) }
                .tint(.blue)
        }
        if article.isFinished || article.isRead {
            Button("标为未读完", systemImage: "circle") { reader.setFinished(article, to: false) }
                .tint(.indigo)
        }
    }
}

/// Toolbar buttons that act on the open article.
struct ArticleActions: View {
    let workspace: ReadingWorkspace
    let reader: ArticleReader

    var body: some View {
        let article = reader.article
        Group {
            Button { if let article { workspace.toggleFinished(article) } } label: {
                Label(
                    article?.isFinished == true ? "标为未读完" : "标为读完",
                    systemImage: article?.isFinished == true ? "checkmark.circle.fill" : "checkmark.circle"
                )
            }
            .help(article?.isFinished == true ? "标为未读完（M）" : "标为读完（M）")

            Button { if let article { workspace.toggleStar(article) } } label: {
                Label(
                    article?.isStarred == true ? "取消星标" : "加星标",
                    systemImage: article?.isStarred == true ? "star.fill" : "star"
                )
            }
            .help(article?.isStarred == true ? "取消星标（S）" : "加星标（S）")

            Button { Task { await reader.toggleFullText() } } label: {
                if reader.isLoadingFullText {
                    ProgressView().controlSize(.small)
                } else {
                    Label(
                        reader.showsFullText ? "显示原文" : "显示全文",
                        systemImage: reader.showsFullText ? "doc.text.fill" : "doc.text"
                    )
                }
            }
            .help(reader.showsFullText ? "显示订阅源提供的正文（F）" : "抓取并显示全文（F）")

            Button { Task { await reader.summarize() } } label: {
                if reader.isSummarizing {
                    ProgressView().controlSize(.small)
                } else {
                    Label("AI 摘要", systemImage: "sparkles")
                }
            }
            .disabled(article?.aiSummary != nil)
            .help("生成 AI 摘要")
        }
        .disabled(article == nil)
    }
}

struct ReaderStyleButton: View {
    let reader: ArticleReader
    @State private var isPresented = false

    var body: some View {
        Button { isPresented.toggle() } label: { Label("排版", systemImage: "textformat.size") }
            .disabled(reader.article == nil)
            .help("字体与排版")
            .popover(isPresented: $isPresented, arrowEdge: .bottom) {
                Form { ReaderStyleControls(reader: reader) }
                    #if os(macOS)
                    .padding(16)
                    .frame(width: 300)
                    #else
                    .frame(minWidth: 340, minHeight: 280)
                    .presentationDetents([.height(300)])
                    .presentationBackgroundInteraction(.enabled)
                    #endif
            }
    }
}

struct ArticleMenu: View {
    let workspace: ReadingWorkspace
    let reader: ArticleReader

    var body: some View {
        Menu {
            if let article = reader.article {
                ArticleCompletionActions(reader: reader, article: article)
                Divider()
                Button("在浏览器中打开", systemImage: "safari") { workspace.openInBrowser(article) }
                    .disabled(article.url == nil)
                if let raw = article.url, let url = URL(string: raw) {
                    Button("拷贝链接", systemImage: "doc.on.doc") { PlatformClipboard.copy(raw) }
                    ShareLink("共享…", item: url)
                }
                Divider()
                Button("朗读 / 停止朗读", systemImage: "speaker.wave.2") { reader.toggleSpeech() }
            }
        } label: {
            Label("更多", systemImage: "ellipsis.circle")
        }
        .disabled(reader.article == nil)
        .help("更多操作")
    }
}
