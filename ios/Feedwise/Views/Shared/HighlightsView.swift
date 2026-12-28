import SwiftUI

/// A sheet keeps the current article and its place in the reading list while browsing quotes.
struct HighlightsButton: View {
    let workspace: ReadingWorkspace
    @State private var presented = false

    var body: some View {
        Button { presented = true } label: {
            Label("收藏片段", systemImage: "highlighter")
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .sheet(isPresented: $presented) {
            HighlightsView(workspace: workspace)
        }
    }
}

private struct HighlightsView: View {
    let workspace: ReadingWorkspace
    @Environment(\.dismiss) private var dismiss
    @State private var items: [HighlightDTO] = []
    @State private var nextCursor: String?
    @State private var toDelete: HighlightDTO?
    @State private var initialError: String?
    @State private var actionError: String?
    @State private var operation: Task<Void, Never>?

    private var busy: Bool { operation != nil }

    var body: some View {
        NavigationStack {
            List {
                ForEach(items) { item in row(item) }
                if let nextCursor {
                    Button("加载更多") { load(cursor: nextCursor) }
                }
            }
            .disabled(busy)
            .overlay {
                if busy {
                    ProgressView()
                } else if let initialError {
                    LoadFailure(message: initialError) { load() }
                } else if items.isEmpty && nextCursor == nil {
                    ContentUnavailableView("还没有收藏片段", systemImage: "highlighter",
                                           description: Text("在文章正文中选中文字，点按「收藏片段」。"))
                }
            }
            .navigationTitle("收藏片段")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("刷新", systemImage: "arrow.clockwise") { load() }.disabled(busy)
                }
            }
        }
        #if os(macOS)
        .frame(minWidth: 480, idealWidth: 600, minHeight: 360, idealHeight: 540)
        #endif
        .onAppear { load() }
        .onDisappear { operation?.cancel() }
        .interactiveDismissDisabled(busy)
        .alert("删除收藏片段？", isPresented: Binding(
            get: { toDelete != nil }, set: { if !$0 { toDelete = nil } }
        ), presenting: toDelete) { item in
            Button("删除", role: .destructive) { delete(item) }
            Button("取消", role: .cancel) {}
        } message: { _ in
            Text("这会移除所有设备上的这条标记，不影响文章星标。")
        }
        .alert("操作未完成", isPresented: Binding(
            get: { actionError != nil }, set: { if !$0 { actionError = nil } }
        )) {
            Button("好") {}
        } message: {
            Text(actionError ?? "")
        }
    }

    private func row(_ item: HighlightDTO) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Button {
                perform {
                    try await workspace.openHighlight(item)
                    dismiss()
                }
            } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Text(item.text).fixedSize(horizontal: false, vertical: true)
                    Label(item.title, systemImage: "doc.text").font(.callout).foregroundStyle(Color.accentColor)
                    Text(item.createdAt, format: .dateTime.year().month().day().hour().minute())
                        .font(.caption).foregroundStyle(.secondary)
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("打开来源文章")
            Button("删除片段", systemImage: "trash", role: .destructive) { toDelete = item }
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                .help("删除片段")
        }
        .padding(.vertical, 6)
    }

    private func load(cursor: String? = nil) {
        initialError = nil
        perform(isInitialLoad: items.isEmpty && cursor == nil) {
            let page = try await workspace.apiClient.fetchHighlights(cursor: cursor)
            try Task.checkCancellation()
            if cursor == nil { items = page.items } else { items += page.items }
            nextCursor = page.nextCursor
        }
    }

    private func delete(_ item: HighlightDTO) {
        perform {
            try await workspace.apiClient.deleteHighlight(id: item.id)
            try Task.checkCancellation()
            items.removeAll { $0.id == item.id }
            workspace.reader.removeHighlight(item)
        }
    }

    private func perform(isInitialLoad: Bool = false, _ action: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        operation = Task { @MainActor in
            defer { operation = nil }
            do {
                try Task.checkCancellation()
                try await action()
            } catch {
                guard !Task.isCancelled else { return }
                if isInitialLoad { initialError = error.localizedDescription }
                else { actionError = error.localizedDescription }
            }
        }
    }
}
