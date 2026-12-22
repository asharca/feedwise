#if os(macOS)
import SwiftUI

struct MacMainView: View {
    @Bindable var workspace: ReadingWorkspace
    @State private var shortcuts = MacKeyShortcutMonitor()

    var body: some View {
        NavigationSplitView {
            MacSidebarView(workspace: workspace, syncEngine: workspace.syncEngine)
                .navigationSplitViewColumnWidth(min: 210, ideal: 250, max: 340)
        } detail: {
            switch workspace.selection {
            case .reader, .picks:
                MacReadingView(workspace: workspace, timeline: workspace.timeline, reader: workspace.reader)
            case .hot:
                HotBoardsView(apiClient: workspace.apiClient)
            case .ai:
                AIChatView(
                    apiClient: workspace.apiClient,
                    syncEngine: workspace.syncEngine,
                    onOpenArticle: { workspace.openArticle(id: $0) }
                )
            case .market:
                MarketView(apiClient: workspace.apiClient)
            }
        }
        .frame(minWidth: 860, minHeight: 520)
        .sheet(item: $workspace.subscribeDraft) { draft in
            SubscribeSheet(workspace: workspace, url: draft.url)
        }
        .alert(
            "操作未完成",
            isPresented: Binding(
                get: { workspace.errorMessage != nil },
                set: { if !$0 { workspace.errorMessage = nil } }
            )
        ) {
            Button("好") {}
        } message: {
            Text(workspace.errorMessage ?? "")
        }
        .onAppear { shortcuts.start(workspace: workspace) }
        .onDisappear { shortcuts.stop() }
    }
}

/// Article list beside the reader. One split view hosts every page, so the sidebar never resets.
private struct MacReadingView: View {
    @Bindable var workspace: ReadingWorkspace
    @Bindable var timeline: ArticleTimeline
    @Bindable var reader: ArticleReader
    @AppStorage("feedwise.mac.listWidth") private var listWidth = 340.0

    var body: some View {
        HStack(spacing: 0) {
            MacArticleListView(workspace: workspace, timeline: timeline)
                .frame(width: listWidth)
            ColumnDivider(width: $listWidth, range: 260...520)
            ReaderView(reader: reader)
        }
        .navigationTitle(workspace.selection.title)
        .toolbar { toolbar }
        .searchable(
            text: $workspace.searchText,
            isPresented: $workspace.isSearchPresented,
            placement: .toolbar,
            prompt: workspace.searchPrompt
        )
        .confirmationDialog(
            "将「\(workspace.selection.title)」全部标为已读？",
            isPresented: $workspace.isConfirmingMarkAllRead
        ) {
            Button("全部标为已读") {
                if let scope = workspace.markAllReadScope { workspace.markAllRead(in: scope) }
            }
            Button("取消", role: .cancel) {}
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItemGroup {
            Toggle(isOn: Binding(get: { workspace.hidesRead }, set: { workspace.setUnreadOnly($0) })) {
                Label("只看未读", systemImage: "line.3.horizontal.decrease")
            }
            .disabled(!workspace.canToggleUnreadOnly)
            .help("只看未读")

            Button { workspace.isConfirmingMarkAllRead = true } label: {
                Label("全部标为已读", systemImage: "checkmark.circle")
            }
            .disabled(workspace.markAllReadScope == nil)
            .help("全部标为已读（⇧⌘A）")
        }

        if #available(macOS 26, *) { ToolbarSpacer(.fixed) }

        ToolbarItemGroup {
            ArticleActions(workspace: workspace, reader: reader)
            ReaderStyleButton(reader: reader)
            ArticleMenu(workspace: workspace, reader: reader)
        }
    }
}

private struct ColumnDivider: View {
    @Binding var width: Double
    let range: ClosedRange<Double>
    @State private var startWidth: Double?

    var body: some View {
        Divider()
            .overlay {
                Color.clear
                    .frame(width: 9)
                    .contentShape(Rectangle())
                    .onHover { inside in
                        if inside { NSCursor.resizeLeftRight.push() } else { NSCursor.pop() }
                    }
                    .gesture(
                        // Global coordinates: the divider itself moves while dragging.
                        DragGesture(minimumDistance: 1, coordinateSpace: .global)
                            .onChanged { drag in
                                let start = startWidth ?? width
                                startWidth = start
                                width = min(range.upperBound, max(range.lowerBound, start + drag.translation.width))
                            }
                            .onEnded { _ in startWidth = nil }
                    )
            }
            .zIndex(1)
            .accessibilityHidden(true)
    }
}

private struct SubscribeSheet: View {
    let workspace: ReadingWorkspace
    @State var url: String
    @State private var isSubmitting = false
    @State private var errorMessage: String?
    @Environment(\.dismiss) private var dismiss

    private var trimmed: String { url.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("添加订阅").font(.headline)
            TextField("RSS、Atom 或 RSSHub 地址", text: $url)
                .textFieldStyle(.roundedBorder)
                .autocorrectionDisabled()
                .onSubmit { submit() }
            if let errorMessage {
                Text(errorMessage).font(.callout).foregroundStyle(.red)
            }
            HStack {
                if isSubmitting { ProgressView().controlSize(.small) }
                Spacer()
                Button("取消", role: .cancel) { dismiss() }.keyboardShortcut(.cancelAction)
                Button("订阅") { submit() }
                    .keyboardShortcut(.defaultAction)
                    .disabled(isSubmitting || trimmed.isEmpty)
            }
        }
        .padding(20)
        .frame(width: 420)
    }

    private func submit() {
        guard !isSubmitting, !trimmed.isEmpty else { return }
        isSubmitting = true
        errorMessage = nil
        Task {
            defer { isSubmitting = false }
            do {
                let result = try await workspace.apiClient.subscribeFeed(url: trimmed).results.first
                if let error = result?.error {
                    errorMessage = error
                    return
                }
                dismiss()
                await workspace.syncEngine.sync()
            } catch {
                errorMessage = error.localizedDescription
            }
        }
    }
}
#endif
