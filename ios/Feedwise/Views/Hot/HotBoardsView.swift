import SwiftUI

struct HotBoardsView: View {
    let apiClient: APIClient

    @State private var category: String = "all"
    @State private var boards: [HotBoardDTO] = []
    @State private var trending: HotTrendingResponseDTO?
    @State private var selectedKey: String?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var browserURL: IdentifiableURL?

    private let categories: [(id: String, name: String)] = [
        ("all", "全部"),
        ("news", "资讯"),
        ("tech", "科技"),
        ("community", "社区"),
        ("entertainment", "娱乐"),
    ]

    private var activeBoard: HotBoardDTO? {
        if let selectedKey, let match = boards.first(where: { $0.source.key == selectedKey }) {
            return match
        }
        return boards.first
    }

    var body: some View {
        NavigationStack {
            List {
                if let clusters = trending?.crossPlatform, !clusters.isEmpty {
                    Section("跨平台热点") {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 12) {
                                ForEach(clusters.prefix(10)) { cluster in
                                    VStack(alignment: .leading, spacing: 6) {
                                        Text(cluster.title)
                                            .font(.subheadline.weight(.semibold))
                                            .lineLimit(2)
                                        Text(cluster.sources.map(\.source.name).joined(separator: " · "))
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                            .lineLimit(1)
                                    }
                                    .padding(12)
                                    .frame(width: 220, alignment: .leading)
                                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                                    .onTapGesture {
                                        if let raw = cluster.sources.first?.url, let url = URL(string: raw) {
                                            browserURL = IdentifiableURL(url: url)
                                        }
                                    }
                                }
                            }
                            .padding(.vertical, 2)
                        }
                        .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                    }
                }

                Section {
                    Picker("分类", selection: $category) {
                        ForEach(categories, id: \.id) { c in
                            Text(c.name).tag(c.id)
                        }
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: category) { _, _ in
                        selectedKey = nil
                        Task { await loadData() }
                    }

                    if !boards.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(boards) { board in
                                    let isSelected = activeBoard?.source.key == board.source.key
                                    Button {
                                        selectedKey = board.source.key
                                    } label: {
                                        HStack(spacing: 4) {
                                            Text(board.source.name)
                                                .font(.subheadline.weight(isSelected ? .semibold : .regular))
                                            if board.status == "error" {
                                                Circle()
                                                    .fill(Color.orange)
                                                    .frame(width: 6, height: 6)
                                            }
                                        }
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 6)
                                        .background(isSelected ? Color.accentColor : Color(.tertiarySystemFill), in: Capsule())
                                        .foregroundStyle(isSelected ? .white : .primary)
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                } else if let board = activeBoard {
                    Section(board.source.name) {
                        if let err = board.error, board.items.isEmpty {
                            Text(err)
                                .font(.footnote)
                                .foregroundStyle(.orange)
                        } else {
                            ForEach(board.items) { item in
                                Button {
                                    if let url = URL(string: item.url) {
                                        browserURL = IdentifiableURL(url: url)
                                    }
                                } label: {
                                    HStack(alignment: .top, spacing: 10) {
                                        Text("\(item.rank)")
                                            .font(.subheadline.bold().monospacedDigit())
                                            .foregroundStyle(item.rank <= 3 ? Color.orange : Color.secondary)
                                            .frame(width: 24, alignment: .trailing)
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(item.title)
                                                .font(.body)
                                                .foregroundStyle(.primary)
                                                .multilineTextAlignment(.leading)
                                            HStack(spacing: 6) {
                                                if item.isNew {
                                                    Text("新")
                                                        .font(.caption2.weight(.semibold))
                                                        .foregroundStyle(.blue)
                                                }
                                                if let delta = item.rankDelta, delta > 0 {
                                                    Text("↑\(delta)")
                                                        .font(.caption2.weight(.semibold))
                                                        .foregroundStyle(.green)
                                                }
                                                if let desc = item.desc, !desc.isEmpty {
                                                    Text(desc)
                                                        .font(.caption)
                                                        .foregroundStyle(.secondary)
                                                        .lineLimit(1)
                                                }
                                            }
                                        }
                                    }
                                    .padding(.vertical, 2)
                                }
                            }
                        }
                    }
                } else if isLoading {
                    ProgressView("加载热榜中…")
                        .frame(maxWidth: .infinity)
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("热榜")
            .refreshable { await loadData() }
            .sheet(item: $browserURL) { item in
                SafariView(url: item.url)
                    .ignoresSafeArea()
            }
            .task {
                if boards.isEmpty {
                    await loadData()
                }
            }
        }
    }

    private func loadData() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            async let boardsReq = apiClient.fetchHotBoards(category: category)
            async let trendingReq = apiClient.fetchHotTrending()
            let (boardsRes, trendingRes) = try await (boardsReq, trendingReq)
            boards = boardsRes.boards
            trending = trendingRes
            if selectedKey == nil {
                selectedKey = boards.first?.source.key
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
