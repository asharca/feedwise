import SwiftUI

struct SearchView: View {
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine
    var onSelectArticle: ((CachedArticle) -> Void)? = nil

    @State private var query = ""
    @State private var unreadOnly = false
    @State private var starredOnly = false
    @State private var results: [SearchArticleDTO] = []
    @State private var isSearching = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        Toggle("仅未读", isOn: $unreadOnly)
                        Toggle("仅星标", isOn: $starredOnly)
                    }
                    .toggleStyle(.button)
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }

                if isSearching {
                    ProgressView("搜索中…")
                        .frame(maxWidth: .infinity)
                } else if results.isEmpty && !query.trimmingCharacters(in: .whitespaces).isEmpty {
                    ContentUnavailableView.search(text: query)
                } else {
                    ForEach(results) { item in
                        if let onSelectArticle {
                            Button {
                                onSelectArticle(syncEngine.cacheListItems([item])[0])
                            } label: {
                                searchRowLabel(item)
                            }
                            .buttonStyle(.plain)
                        } else {
                            NavigationLink {
                                RemoteArticleDetailView(
                                    articleId: item.id,
                                    apiClient: apiClient,
                                    syncEngine: syncEngine
                                )
                            } label: {
                                searchRowLabel(item)
                            }
                        }
                    }
                }
            }
            .fwInsetGroupedListStyle()
            .navigationTitle("搜索")
            .searchable(text: $query, prompt: "搜索文章标题与正文（支持 -排除词）")
            .onSubmit(of: .search) {
                Task { await runSearch() }
            }
            .onChange(of: unreadOnly) { _, _ in
                if !query.isEmpty { Task { await runSearch() } }
            }
            .onChange(of: starredOnly) { _, _ in
                if !query.isEmpty { Task { await runSearch() } }
            }
        }
    }

    @ViewBuilder
    private func searchRowLabel(_ item: SearchArticleDTO) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text(item.feedTitle ?? "订阅源")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                if let pct = ReadProgressPolicy.inProgressPercent(from: item.readProgress) {
                    Text("已读 \(pct)%")
                        .font(.caption2.weight(.medium))
                        .monospacedDigit()
                        .foregroundStyle(Color.accentColor)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 1)
                        .background(Color.accentColor.opacity(0.12), in: Capsule())
                }
            }
            Text(item.title ?? "无标题")
                .font(.headline)
                .foregroundStyle(.primary)
                .lineLimit(2)
            if let summary = item.summary, !summary.isEmpty {
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
        }
        .padding(.vertical, 2)
    }

    private func runSearch() async {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else {
            results = []
            return
        }
        isSearching = true
        errorMessage = nil
        defer { isSearching = false }
        do {
            results = try await apiClient.fetchArticles(
                in: starredOnly ? .starred : .all,
                search: trimmed,
                unreadOnly: unreadOnly
            ).items
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
