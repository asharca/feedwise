import SwiftUI

struct ArticlePage: View {
    let workspace: ReadingWorkspace
    @Bindable var reader: ArticleReader
    /// On iPhone the actions sit within reach of the thumb; an iPad has room for them on top.
    let isCompact: Bool

    var body: some View {
        ReaderView(reader: reader)
            .navigationTitle(reader.article?.feedTitle ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if isCompact {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        ReaderStyleButton(reader: reader)
                        ArticleMenu(workspace: workspace, reader: reader)
                    }
                    ToolbarItemGroup(placement: .bottomBar) {
                        ArticleActions(workspace: workspace, reader: reader)
                        Spacer()
                        nextButton
                    }
                } else {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        ArticleActions(workspace: workspace, reader: reader)
                        ReaderStyleButton(reader: reader)
                        ArticleMenu(workspace: workspace, reader: reader)
                        nextButton
                    }
                }
            }
            .fwWebBrowserSheet(item: $reader.linkToOpen)
    }

    private var nextButton: some View {
        Button("下一篇未读", systemImage: "chevron.down") { Task { await workspace.selectNextUnread() } }
    }
}
