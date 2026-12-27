import SwiftUI
#if os(iOS)
import WidgetKit
#endif

struct HotBoardsView: View {
    let apiClient: APIClient
    private var router: DeepLinkRouter { .shared }

    var body: some View {
        Group {
            switch router.hotDestination {
            case .radar(let batch):
                RadarView(apiClient: apiClient, batch: batch)
            case .boards(let source, let url, let notifications):
                BoardList(apiClient: apiClient, source: source, target: url, notifications: notifications)
            }
        }
        .id(router.presentationID)
    }
}

private struct BoardList: View {
    let apiClient: APIClient
    let source: String?
    let target: URL?
    let notifications: Bool

    @State private var category: String = "all"
    @State private var boards: [HotBoardDTO] = []
    @State private var clusters: [HotClusterDTO] = []
    @State private var savingFollow = false
    @State private var followError: String?
    @State private var selectedKey: String?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var browserURL: IdentifiableURL?
    @State private var showNotifications = false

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
                Button {
                    router.hotDestination = .radar(nil)
                } label: {
                    Label("我的热点", systemImage: "scope")
                }
                if !clusters.isEmpty {
                    Section("跨平台热点") {
                        if let followError {
                            Text(followError).font(.footnote).foregroundStyle(Color.fwWarning)
                        }
                        ScrollView(.horizontal, showsIndicators: false) {
                            LazyHStack(spacing: 12) {
                                ForEach(clusters) { cluster in
                                    VStack(alignment: .leading) {
                                        eventCard(cluster)
                                        Button(cluster.followed ? "取消关注" : "关注事件") {
                                            Task { await toggleFollow(cluster) }
                                        }
                                        .buttonStyle(.bordered)
                                        .controlSize(.small)
                                        .disabled(savingFollow || isLoading)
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
                                    if let url = URL(string: item.url) {
                                        ShareLink(item: url) {
                                            Label("分享链接", systemImage: "square.and.arrow.up")
                                        }
                                    }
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
                        showNotifications = true
                    } label: {
                        Image(systemName: "bell.badge")
                    }
                    .accessibilityLabel("即时提醒与通知渠道")
                }
            }
            .refreshable { await loadData() }
            .fwWebBrowserSheet(item: $browserURL)
            .sheet(isPresented: $showNotifications) {
                NavigationStack {
                    NotificationChannelsView(apiClient: apiClient)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("关闭") { showNotifications = false }
                            }
                        }
                }
                #if os(macOS)
                .frame(minWidth: 560, minHeight: 500)
                #endif
            }
            .task {
                if router.consumePresentation() {
                    selectedKey = source
                    if let target { browserURL = IdentifiableURL(url: target) }
                    showNotifications = notifications
                }
                if boards.isEmpty { await loadData() }
            }
        }
    }

    private func eventCard(_ cluster: HotClusterDTO) -> some View {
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
            if let raw = cluster.sources.first?.url, let url = URL(string: raw) {
                ShareLink(item: url) { Label("分享链接", systemImage: "square.and.arrow.up") }
            }
        }
    }

    private func toggleFollow(_ cluster: HotClusterDTO) async {
        guard !savingFollow else { return }
        savingFollow = true
        followError = nil
        defer { savingFollow = false }
        do {
            try await apiClient.setHotEventFollowed(!cluster.followed, id: cluster.id)
            if let index = clusters.firstIndex(where: { $0.id == cluster.id }) {
                clusters[index].followed = !cluster.followed
            }
        } catch {
            followError = "无法更新关注状态：\(error.localizedDescription)"
        }
    }

    private func loadData() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            async let boardsReq = apiClient.fetchHotBoards(category: category)
            async let eventsReq = apiClient.fetchHotEvents()
            let (boardsRes, eventsRes) = try await (boardsReq, eventsReq)
            boards = boardsRes.boards
            clusters = eventsRes.events
            if selectedKey == nil {
                selectedKey = boards.first?.source.key
            }
            let widgetItems: [WidgetHotItem] = clusters.prefix(4).compactMap { cluster in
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
