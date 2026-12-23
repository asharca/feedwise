import SwiftUI
#if os(iOS)
import WidgetKit
#endif

struct HotBoardsView: View {
    let apiClient: APIClient

    @State private var category: String = "all"
    @State private var boards: [HotBoardDTO] = []
    @State private var trending: HotTrendingResponseDTO?
    @State private var selectedKey: String?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var browserURL: IdentifiableURL?
    @State private var showHotPushRules = false
    @State private var ruleSeed: HotRuleDraftSeed?

    private var router: DeepLinkRouter { .shared }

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
                                    Button {
                                        if let raw = cluster.sources.first?.url, let url = URL(string: raw) {
                                            browserURL = IdentifiableURL(url: url)
                                        }
                                    } label: {
                                        VStack(alignment: .leading, spacing: 6) {
                                            Text(cluster.title)
                                                .font(.subheadline.weight(.semibold))
                                                .multilineTextAlignment(.leading)
                                                .lineLimit(2, reservesSpace: true)
                                            Text(cluster.sources.map(\.source.name).joined(separator: " · "))
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .lineLimit(1)
                                        }
                                        .padding(12)
                                        .frame(width: 220, alignment: .leading)
                                        .background(Color.fwTertiaryFill, in: RoundedRectangle(cornerRadius: 12))
                                    }
                                    .buttonStyle(.plain)
                                    .contextMenu {
                                        Button {
                                            let snippet = String(cluster.title.prefix(12))
                                            ruleSeed = HotRuleDraftSeed(
                                                name: snippet,
                                                keyword: snippet,
                                                sourceKey: cluster.sources.first?.source.key
                                            )
                                            showHotPushRules = true
                                        } label: {
                                            Label("创建热点推送规则", systemImage: "bell.badge.plus")
                                        }
                                        if let raw = cluster.sources.first?.url, let url = URL(string: raw) {
                                            ShareLink(item: url) {
                                                Label("分享链接", systemImage: "square.and.arrow.up")
                                            }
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
                                        .background(isSelected ? Color.accentColor : Color.fwTertiaryFill, in: Capsule())
                                        .foregroundStyle(isSelected ? .white : .primary)
                                        .fwTouchTarget()
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                                }
                            }
                        }
                    }
                }

                if let errorMessage {
                    Section { LoadFailure(message: errorMessage) { Task { await loadData() } } }
                } else if let board = activeBoard {
                    Section(board.source.name) {
                        if let err = board.error, board.items.isEmpty {
                            Text(err)
                                .font(.footnote)
                                .foregroundStyle(Color.fwWarning)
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
                                            .foregroundStyle(item.rank <= 3 ? Color.fwWarning : Color.secondary)
                                            .frame(width: 24, alignment: .trailing)
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(item.title)
                                                .font(.body)
                                                .foregroundStyle(Color.primary)
                                                .multilineTextAlignment(.leading)
                                            HStack(spacing: 6) {
                                                if item.isNew {
                                                    Text("新")
                                                        .font(.caption2.weight(.semibold))
                                                        .foregroundStyle(Color.accentColor)
                                                }
                                                if let delta = item.rankDelta, delta > 0 {
                                                    Text("↑\(delta)")
                                                        .font(.caption2.weight(.semibold))
                                                        .foregroundStyle(Color.fwRising)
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
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .contentShape(Rectangle())
                                }
                                .fwRowButton()
                                .contextMenu {
                                    Button {
                                        let snippet = String(item.title.prefix(12))
                                        ruleSeed = HotRuleDraftSeed(
                                            name: snippet,
                                            keyword: snippet,
                                            sourceKey: board.source.key
                                        )
                                        showHotPushRules = true
                                    } label: {
                                        Label("创建热点推送规则", systemImage: "bell.badge.plus")
                                    }
                                    if let url = URL(string: item.url) {
                                        ShareLink(item: url) {
                                            Label("分享链接", systemImage: "square.and.arrow.up")
                                        }
                                    }
                                }
                                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                    Button {
                                        let snippet = String(item.title.prefix(12))
                                        ruleSeed = HotRuleDraftSeed(
                                            name: snippet,
                                            keyword: snippet,
                                            sourceKey: board.source.key
                                        )
                                        showHotPushRules = true
                                    } label: {
                                        Label("订阅推送", systemImage: "bell.badge.plus")
                                    }
                                    .tint(.orange)
                                }
                            }
                        }
                    }
                } else if isLoading {
                    ProgressView("加载热榜中…")
                        .frame(maxWidth: .infinity)
                }
            }
            .fwInsetGroupedListStyle()
            .navigationTitle("热榜")
            .toolbar {
                ToolbarItem(placement: .fwTrailing) {
                    Button {
                        ruleSeed = nil
                        showHotPushRules = true
                    } label: {
                        Image(systemName: "bell.badge")
                    }
                    .accessibilityLabel("热点推送规则")
                }
            }
            .refreshable { await loadData() }
            .fwWebBrowserSheet(item: $browserURL)
            .sheet(isPresented: $showHotPushRules, onDismiss: { ruleSeed = nil }) {
                NavigationStack {
                    HotPushRulesView(apiClient: apiClient, initialSeed: ruleSeed)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("关闭") { showHotPushRules = false }
                            }
                        }
                }
                #if os(macOS)
                .frame(minWidth: 560, minHeight: 500)
                #endif
            }
            .task {
                if boards.isEmpty {
                    await loadData()
                }
                consumePendingDeepLink()
            }
            .onChange(of: router.pendingHotSourceKey) { _, _ in
                consumePendingDeepLink()
            }
            .onChange(of: router.pendingHotURL) { _, _ in
                consumePendingDeepLink()
            }
            .onChange(of: router.showHotPushRules) { _, shouldShow in
                if shouldShow {
                    router.showHotPushRules = false
                    ruleSeed = nil
                    showHotPushRules = true
                }
            }
        }
    }

    private func consumePendingDeepLink() {
        if let src = router.pendingHotSourceKey {
            selectedKey = src
            router.pendingHotSourceKey = nil
        }
        if let url = router.pendingHotURL {
            router.pendingHotURL = nil
            browserURL = IdentifiableURL(url: url)
        }
        if router.showHotPushRules {
            router.showHotPushRules = false
            ruleSeed = nil
            showHotPushRules = true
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
            let widgetItems: [WidgetHotItem] = trendingRes.crossPlatform.prefix(4).compactMap { cluster in
                guard let first = cluster.sources.first else { return nil }
                return WidgetHotItem(
                    id: "\(first.source.key)-\(first.rank)-\(cluster.title.prefix(12))",
                    title: cluster.title,
                    sourceKey: first.source.key,
                    sourceName: first.source.name,
                    url: first.url
                )
            }
            let fallbackItems: [WidgetHotItem] = boardsRes.boards.flatMap { board in
                board.items.prefix(2).map { item in
                    WidgetHotItem(
                        id: item.id,
                        title: item.title,
                        sourceKey: board.source.key,
                        sourceName: board.source.name,
                        url: item.url
                    )
                }
            }
            SharedStore.updateHotItems(widgetItems.isEmpty ? Array(fallbackItems.prefix(6)) : widgetItems)
            #if os(iOS)
            WidgetCenter.shared.reloadAllTimelines()
            #endif
        } catch {
            // A superseded load must not report over the one that replaced it.
            guard !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }
}
