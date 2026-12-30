import SwiftUI
#if os(iOS)
import WidgetKit
#endif

private enum HotSectionTab: String, CaseIterable, Identifiable {
    case focus = "焦点"
    case security = "漏洞"
    case forYou = "为你"
    case boards = "各站"
    var id: String { rawValue }
}

private let vulnIDPattern = #"\b(?:CVE-\d{4}-\d{4,}|GHSA-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}|OVE-\d{8}-\d{4})\b"#

private func extractVulnIDs(_ text: String) -> [String] {
    guard let regex = try? NSRegularExpression(pattern: vulnIDPattern, options: [.caseInsensitive]) else {
        return []
    }
    let ns = text as NSString
    var seen = Set<String>()
    var results: [String] = []
    for match in regex.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
        let id = ns.substring(with: match.range).uppercased()
        if seen.insert(id).inserted { results.append(id) }
    }
    return results
}

private func isSecurityEvent(_ event: HotClusterDTO) -> Bool {
    if event.sources.contains(where: { $0.source.category == "security" }) { return true }
    if !extractVulnIDs(event.title).isEmpty { return true }
    return event.sources.contains { !extractVulnIDs($0.title).isEmpty }
}

private enum BoardArea: String, CaseIterable, Identifiable {
    case all = "全部"
    case cn = "国内"
    case overseas = "海外"
    var id: String { rawValue }
}

private struct IdentifiableEventID: Identifiable {
    let id: String
}

private let regionNames: [String: String] = [
    "cn": "国内", "us": "美国", "gb": "英国", "de": "德国",
    "fr": "法国", "jp": "日本", "kr": "韩国", "in": "印度",
    "br": "巴西", "qa": "中东", "global": "全球",
]

struct HotBoardsView: View {
    let apiClient: APIClient
    private var router: DeepLinkRouter { .shared }

    var body: some View {
        Group {
            switch router.hotDestination {
            case .radar(let batch) where batch != nil:
                RadarView(apiClient: apiClient, batch: batch)
            case .radar:
                HotHubView(apiClient: apiClient, initialTab: .forYou, source: nil, target: nil, notifications: false)
            case .boards(let source, let url, let notifications):
                HotHubView(
                    apiClient: apiClient,
                    initialTab: source != nil ? .boards : .focus,
                    source: source,
                    target: url,
                    notifications: notifications
                )
            }
        }
        .id(router.presentationID)
    }
}

private struct HotHubView: View {
    let apiClient: APIClient
    let source: String?
    let target: URL?
    let notifications: Bool

    @State private var activeTab: HotSectionTab
    @State private var eventCategory: String = "all"
    @State private var boardCategory: String = "all"
    @State private var boardArea: BoardArea = .all
    @State private var boards: [HotBoardDTO] = []
    @State private var securityBoards: [HotBoardDTO] = []
    @State private var securitySourceKey: String = "all"
    @State private var events: [HotClusterDTO] = []
    @State private var risingItems: [HotRisingItemDTO] = []
    @State private var radarPreview: [RadarCardDTO] = []
    @State private var radarUnreadCount = 0
    @State private var savingFollowId: String?
    @State private var followError: String?
    @State private var selectedKey: String?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var browserURL: IdentifiableURL?
    @State private var inspectingEvent: IdentifiableEventID?
    @State private var showNotifications = false

    private var router: DeepLinkRouter { .shared }

    private let categories: [(id: String, name: String)] = [
        ("all", "全部"),
        ("news", "资讯"),
        ("tech", "科技"),
        ("security", "安全"),
        ("community", "社区"),
        ("entertainment", "娱乐"),
    ]

    init(
        apiClient: APIClient,
        initialTab: HotSectionTab,
        source: String?,
        target: URL?,
        notifications: Bool
    ) {
        self.apiClient = apiClient
        self.source = source
        self.target = target
        self.notifications = notifications
        _activeTab = State(initialValue: initialTab)
    }

    private var filteredEvents: [HotClusterDTO] {
        guard eventCategory != "all" else { return events }
        return events.filter { event in
            event.sources.contains { $0.source.category == eventCategory }
        }
    }

    private var securityEvents: [HotClusterDTO] {
        events.filter(isSecurityEvent)
    }

    private var filteredBoards: [HotBoardDTO] {
        boards
            .filter { board in
                switch boardArea {
                case .all: true
                case .cn: (board.source.region ?? "cn") == "cn"
                case .overseas: (board.source.region ?? "cn") != "cn"
                }
            }
            .sorted { lhs, rhs in
                func rank(_ b: HotBoardDTO) -> Int {
                    if b.status == "ok" && !b.items.isEmpty { return 0 }
                    if !b.items.isEmpty { return 1 }
                    return 2
                }
                return rank(lhs) < rank(rhs)
            }
    }

    private var activeBoard: HotBoardDTO? {
        if let selectedKey, let match = filteredBoards.first(where: { $0.source.key == selectedKey }) {
            return match
        }
        return filteredBoards.first
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("热点视图", selection: $activeTab) {
                    ForEach(HotSectionTab.allCases) { tab in
                        Text(tab.rawValue).tag(tab)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)

                Group {
                    switch activeTab {
                    case .focus:
                        focusList
                    case .security:
                        securityList
                    case .forYou:
                        RadarView(
                            apiClient: apiClient,
                            batch: nil,
                            embedded: true,
                            onOpenEvent: { inspectingEvent = IdentifiableEventID(id: $0) }
                        )
                    case .boards:
                        boardsList
                    }
                }
            }
            .navigationTitle("热点")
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
            .fwWebBrowserSheet(item: $browserURL)
            .sheet(item: $inspectingEvent) { item in
                HotEventDetailSheet(
                    apiClient: apiClient,
                    eventId: item.id,
                    summary: events.first(where: { $0.id == item.id }),
                    onFollowToggled: { id, followed in
                        if let index = events.firstIndex(where: { $0.id == id }) {
                            events[index].followed = followed
                        }
                    },
                    onOpenURL: { browserURL = IdentifiableURL(url: $0) }
                )
                #if os(macOS)
                .frame(minWidth: 520, minHeight: 480)
                #endif
            }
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
                    if let source {
                        activeTab = .boards
                        selectedKey = source
                    }
                    if let target { browserURL = IdentifiableURL(url: target) }
                    showNotifications = notifications
                }
                if events.isEmpty && boards.isEmpty { await loadData() }
            }
        }
    }

    // MARK: - Focus Tab

    private var focusList: some View {
        let items = filteredEvents
        let showBriefing = items.count >= 3
        let lead = showBriefing ? items.first : nil
        let secondary = showBriefing ? Array(items.dropFirst().prefix(2)) : []
        let rest = showBriefing ? Array(items.dropFirst(3)) : items

        return List {
            Section {
                categoryChips(selection: $eventCategory)
            }
            .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))

            if let followError {
                Section {
                    Text(followError).font(.footnote).foregroundStyle(Color.fwWarning)
                }
            }

            if let errorMessage, items.isEmpty {
                Section { LoadFailure(message: errorMessage) { Task { await loadData() } } }
            } else if isLoading && items.isEmpty {
                Section {
                    ProgressView("加载今日焦点…")
                        .frame(maxWidth: .infinity)
                }
            } else if items.isEmpty {
                Section {
                    Text("当前分类下暂无跨平台热点事件")
                        .foregroundStyle(.secondary)
                }
            } else {
                if let lead {
                    Section {
                        leadEventCard(lead)
                    }
                }

                if !secondary.isEmpty {
                    Section {
                        #if os(macOS)
                        HStack(alignment: .top, spacing: 12) {
                            ForEach(Array(secondary.enumerated()), id: \.element.id) { idx, event in
                                secondaryEventCard(event, position: idx + 2)
                                    .frame(maxWidth: .infinity, alignment: .topLeading)
                            }
                        }
                        #else
                        ForEach(Array(secondary.enumerated()), id: \.element.id) { idx, event in
                            secondaryEventCard(event, position: idx + 2)
                        }
                        #endif
                    }
                }

                if eventCategory == "all" && !radarPreview.isEmpty {
                    Section {
                        forYouPreviewSection
                    }
                }

                if !rest.isEmpty {
                    Section(showBriefing ? "更多热点事件" : "热点事件") {
                        ForEach(Array(rest.enumerated()), id: \.element.id) { idx, event in
                            eventIndexRow(event, position: (showBriefing ? 4 : 1) + idx)
                        }
                    }
                }

                if eventCategory == "all" && !risingItems.isEmpty {
                    Section {
                        ForEach(risingItems.prefix(6)) { item in
                            risingRow(item)
                        }
                    } header: {
                        Label("正在升温", systemImage: "chart.line.uptrend.xyaxis")
                            .foregroundStyle(Color.fwRising)
                    }
                }
            }
        }
        .fwInsetGroupedListStyle()
        .refreshable { await loadData() }
    }

    private func regionSummary(_ event: HotClusterDTO) -> String {
        var seen = Set<String>()
        var names: [String] = []
        for entry in event.sources {
            let code = entry.source.region ?? "cn"
            if seen.insert(code).inserted, let label = regionNames[code] {
                names.append(label)
            }
        }
        return names.prefix(3).joined(separator: " · ")
    }

    private func leadEventCard(_ event: HotClusterDTO) -> some View {
        let regions = regionSummary(event)
        let delta = Int((event.delta ?? 0).rounded())
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Text("头条焦点")
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .background(Color.fwWarning.opacity(0.14), in: RoundedRectangle(cornerRadius: 5))
                    .foregroundStyle(Color.fwWarning)

                if !regions.isEmpty {
                    Text(regions)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                if delta > 0 {
                    Text("↑\(delta)")
                        .font(.caption.weight(.semibold).monospacedDigit())
                        .foregroundStyle(Color.fwRising)
                }
                if let score = event.score {
                    Text("热度 \(Int(score.rounded()))")
                        .font(.caption.weight(.semibold).monospacedDigit())
                }
                Button {
                    Task { await toggleFollow(event) }
                } label: {
                    Image(systemName: event.followed ? "star.fill" : "star")
                        .foregroundStyle(event.followed ? Color.fwWarning : Color.secondary)
                }
                .buttonStyle(.plain)
                .disabled(savingFollowId == event.id)
                .accessibilityLabel(event.followed ? "取消关注" : "关注进展")
            }

            Button {
                inspectingEvent = IdentifiableEventID(id: event.id)
            } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Text(event.title)
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(.primary)
                        .multilineTextAlignment(.leading)

                    Text(
                        "\(event.sources.count) 个平台同步 · "
                            + event.sources.map(\.source.name).prefix(4).joined(separator: " / ")
                    )
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .fwRowButton()
        }
        .padding(.vertical, 4)
    }

    private func secondaryEventCard(_ event: HotClusterDTO, position: Int) -> some View {
        let delta = Int((event.delta ?? 0).rounded())
        return HStack(alignment: .top, spacing: 10) {
            Text(String(format: "%02d", position))
                .font(.subheadline.bold().monospacedDigit())
                .foregroundStyle(Color.fwWarning)
                .frame(width: 24, alignment: .trailing)

            Button {
                inspectingEvent = IdentifiableEventID(id: event.id)
            } label: {
                VStack(alignment: .leading, spacing: 5) {
                    Text(event.title)
                        .font(.headline)
                        .foregroundStyle(.primary)
                        .multilineTextAlignment(.leading)
                        .lineLimit(2)

                    HStack(spacing: 6) {
                        Text("\(event.sources.count) 平台")
                        let regions = regionSummary(event)
                        if !regions.isEmpty { Text("· \(regions)") }
                        if delta > 0 {
                            Text("↑\(delta)")
                                .foregroundStyle(Color.fwRising)
                                .fontWeight(.semibold)
                        }
                        if let score = event.score {
                            Text("· 热度 \(Int(score.rounded()))")
                        }
                    }
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .fwRowButton()

            Button {
                Task { await toggleFollow(event) }
            } label: {
                Image(systemName: event.followed ? "star.fill" : "star")
                    .foregroundStyle(event.followed ? Color.fwWarning : Color.secondary)
            }
            .buttonStyle(.plain)
            .disabled(savingFollowId == event.id)
            .accessibilityLabel(event.followed ? "取消关注" : "关注进展")
        }
        .padding(.vertical, 2)
    }

    private var forYouPreviewSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("与你相关", systemImage: "sparkles")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color.accentColor)
                if radarUnreadCount > 0 {
                    Text("\(radarUnreadCount) 条未读")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button("查看全部") {
                    activeTab = .forYou
                }
                .font(.caption.weight(.medium))
                .buttonStyle(.plain)
                .foregroundStyle(Color.accentColor)
            }

            ForEach(radarPreview, id: \.key) { card in
                Button {
                    if card.key.hasPrefix("article:") {
                        let articleId = String(card.key.dropFirst("article:".count))
                        if !articleId.isEmpty {
                            DeepLinkRouter.shared.handle(FeedwiseDeepLink.article(id: articleId).url)
                            return
                        }
                    } else if card.key.hasPrefix("event:") {
                        let eventId = String(card.key.dropFirst("event:".count))
                        if !eventId.isEmpty {
                            inspectingEvent = IdentifiableEventID(id: eventId)
                            return
                        }
                    }
                    activeTab = .forYou
                } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(card.topic)
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(.secondary)
                        Text(card.title)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.primary)
                            .multilineTextAlignment(.leading)
                            .lineLimit(2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .fwRowButton()
            }
        }
        .padding(.vertical, 4)
    }

    private func eventIndexRow(_ event: HotClusterDTO, position: Int) -> some View {
        let delta = Int((event.delta ?? 0).rounded())
        return HStack(alignment: .top, spacing: 10) {
            Text(String(format: "%02d", position))
                .font(.caption.bold().monospacedDigit())
                .foregroundStyle(.secondary)
                .frame(width: 24, alignment: .trailing)
                .padding(.top, 3)

            Button {
                inspectingEvent = IdentifiableEventID(id: event.id)
            } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(event.title)
                        .font(.body)
                        .foregroundStyle(.primary)
                        .multilineTextAlignment(.leading)
                        .lineLimit(2)

                    Text(
                        "\(event.sources.count) 平台 · "
                            + event.sources.map(\.source.name).prefix(3).joined(separator: " / ")
                    )
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .fwRowButton()

            VStack(alignment: .trailing, spacing: 2) {
                if let score = event.score {
                    Text("\(Int(score.rounded()))")
                        .font(.subheadline.weight(.semibold).monospacedDigit())
                }
                if delta != 0 {
                    Text("\(delta > 0 ? "↑" : "↓")\(abs(delta))")
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(delta > 0 ? Color.fwRising : Color.secondary)
                }
            }
        }
        .padding(.vertical, 2)
    }

    private func risingRow(_ item: HotRisingItemDTO) -> some View {
        Button {
            if let url = URL(string: item.url) {
                browserURL = IdentifiableURL(url: url)
            }
        } label: {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(item.title)
                        .font(.subheadline)
                        .foregroundStyle(.primary)
                        .multilineTextAlignment(.leading)
                        .lineLimit(2)
                    Text("\(item.source.name) · #\(item.rank)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if item.isNew {
                    Text("新")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.fwWarning)
                } else if let delta = item.rankDelta, delta > 0 {
                    Text("↑\(delta)")
                        .font(.caption.weight(.semibold).monospacedDigit())
                        .foregroundStyle(Color.fwRising)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .fwRowButton()
    }

    // MARK: - Security Tab

    private var securityList: some View {
        let secEvents = securityEvents
        let entries: [(board: HotSourceDTO, item: HotItemDTO)] = securityBoards
            .filter { securitySourceKey == "all" || $0.source.key == securitySourceKey }
            .flatMap { board in board.items.map { (board.source, $0) } }
            .sorted { $0.item.rank < $1.item.rank }

        return List {
            if !secEvents.isEmpty {
                Section {
                    leadEventCard(secEvents[0])
                    ForEach(Array(secEvents.dropFirst().enumerated()), id: \.element.id) { idx, event in
                        eventIndexRow(event, position: idx + 2)
                    }
                } header: {
                    Label("跨源漏洞焦点", systemImage: "shield.lefthalf.filled")
                        .foregroundStyle(Color.fwFalling)
                }
            }

            if !securityBoards.isEmpty {
                Section {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            let options: [(id: String, name: String)] =
                                [("all", "全部")] + securityBoards.map { ($0.source.key, $0.source.name) }
                            ForEach(options, id: \.id) { opt in
                                let isSelected = securitySourceKey == opt.id
                                Button {
                                    securitySourceKey = opt.id
                                } label: {
                                    Text(opt.name)
                                        .font(.subheadline.weight(isSelected ? .semibold : .regular))
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 6)
                                        .background(isSelected ? Color.accentColor : Color.fwTertiaryFill, in: Capsule())
                                        .foregroundStyle(isSelected ? .white : .primary)
                                        .fwTouchTarget()
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
            }

            Section("漏洞披露与安全快讯") {
                if isLoading && entries.isEmpty && secEvents.isEmpty {
                    ProgressView("加载漏洞热点…").frame(maxWidth: .infinity)
                } else if entries.isEmpty {
                    Text("正在拉取最新漏洞通告，下拉刷新查看")
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(Array(entries.prefix(40)), id: \.item.id) { entry in
                        let ids = extractVulnIDs("\(entry.item.title) \(entry.item.desc ?? "")")
                        Button {
                            if let url = URL(string: entry.item.url) {
                                browserURL = IdentifiableURL(url: url)
                            }
                        } label: {
                            VStack(alignment: .leading, spacing: 5) {
                                HStack(spacing: 6) {
                                    Text(entry.board.name)
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.secondary)
                                    if entry.board.key == "cisa-kev" {
                                        Text("在野利用")
                                            .font(.caption2.weight(.semibold))
                                            .padding(.horizontal, 5)
                                            .padding(.vertical, 1)
                                            .background(Color.fwFalling.opacity(0.14), in: RoundedRectangle(cornerRadius: 4))
                                            .foregroundStyle(Color.fwFalling)
                                    }
                                    ForEach(ids.prefix(2), id: \.self) { id in
                                        Text(id)
                                            .font(.caption2.monospaced())
                                            .padding(.horizontal, 5)
                                            .padding(.vertical, 1)
                                            .background(Color.fwTertiaryFill, in: RoundedRectangle(cornerRadius: 4))
                                            .foregroundStyle(.primary)
                                    }
                                }
                                Text(entry.item.title)
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(.primary)
                                    .multilineTextAlignment(.leading)
                                if let desc = entry.item.desc, !desc.isEmpty {
                                    Text(desc)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(2)
                                }
                            }
                            .padding(.vertical, 2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .fwRowButton()
                    }
                }
            }
        }
        .fwInsetGroupedListStyle()
        .refreshable { await loadData() }
    }

    // MARK: - Boards Tab

    private var boardsList: some View {
        List {
            Section {
                Picker("地区", selection: $boardArea) {
                    ForEach(BoardArea.allCases) { area in
                        Text(area.rawValue).tag(area)
                    }
                }
                .pickerStyle(.segmented)
                .onChange(of: boardArea) { _, _ in selectedKey = nil }

                Picker("分类", selection: $boardCategory) {
                    ForEach(categories, id: \.id) { c in
                        Text(c.name).tag(c.id)
                    }
                }
                .pickerStyle(.segmented)
                .onChange(of: boardCategory) { _, _ in
                    selectedKey = nil
                    Task { await loadBoardsOnly() }
                }

                if !filteredBoards.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(filteredBoards) { board in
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

            if let errorMessage, filteredBoards.isEmpty {
                Section { LoadFailure(message: errorMessage) { Task { await loadBoardsOnly() } } }
            } else if let board = activeBoard {
                Section(board.source.name) {
                    if let err = board.error, board.items.isEmpty {
                        Text(err).font(.footnote).foregroundStyle(Color.fwWarning)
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
        .refreshable { await loadBoardsOnly() }
    }

    private func categoryChips(selection: Binding<String>) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(categories, id: \.id) { c in
                    let isSelected = selection.wrappedValue == c.id
                    Button {
                        selection.wrappedValue = c.id
                    } label: {
                        Text(c.name)
                            .font(.subheadline.weight(isSelected ? .semibold : .regular))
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

    // MARK: - Actions & Loading

    private func toggleFollow(_ event: HotClusterDTO) async {
        guard savingFollowId == nil else { return }
        savingFollowId = event.id
        followError = nil
        defer { savingFollowId = nil }
        let next = !event.followed
        do {
            try await apiClient.setHotEventFollowed(next, id: event.id)
            if let index = events.firstIndex(where: { $0.id == event.id }) {
                events[index].followed = next
            }
        } catch {
            followError = "无法更新关注状态：\(error.localizedDescription)"
        }
    }

    private func loadBoardsOnly() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let res = try await apiClient.fetchHotBoards(category: boardCategory)
            boards = res.boards
            if selectedKey == nil {
                selectedKey = filteredBoards.first?.source.key
            }
        } catch {
            guard !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }

    private func loadData() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            async let boardsReq = apiClient.fetchHotBoards(category: boardCategory)
            async let securityReq: HotBoardsResponseDTO? = try? apiClient.fetchHotBoards(category: "security")
            async let eventsReq = apiClient.fetchHotEvents()
            async let trendingReq: HotTrendingResponseDTO? = try? apiClient.fetchHotTrending()
            async let radarReq: RadarFeedDTO? = try? apiClient.fetchRadar(batch: nil)
            let (boardsRes, securityRes, eventsRes, trendingRes, radarRes) = try await (
                boardsReq, securityReq, eventsReq, trendingReq, radarReq
            )
            boards = boardsRes.boards
            securityBoards = securityRes?.boards ?? []
            events = eventsRes.events
            risingItems = trendingRes?.rising ?? []
            if let radarFeed = radarRes {
                let active = radarFeed.cards.filter { !$0.reduced }
                let unread = active.filter { !$0.opened }
                radarUnreadCount = unread.count
                let pool = unread.isEmpty ? active : unread
                radarPreview = Array(
                    pool.sorted { lhs, rhs in
                        func weight(_ c: RadarCardDTO) -> Double {
                            (c.kind == "event" ? 40 : 0)
                                + (c.rising == true ? 20 : 0)
                                + min(c.heat ?? 0, 40)
                        }
                        return weight(lhs) > weight(rhs)
                    }.prefix(2)
                )
            }
            if selectedKey == nil {
                selectedKey = filteredBoards.first?.source.key
            }
            let widgetItems: [WidgetHotItem] = events.prefix(4).compactMap { event in
                guard let first = event.sources.first else { return nil }
                return WidgetHotItem(
                    id: "\(first.source.key)-\(first.rank)-\(event.title.prefix(12))",
                    title: event.title,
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
            guard !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }
}

private struct HotEventDetailSheet: View {
    @Environment(\.dismiss) private var dismiss
    let apiClient: APIClient
    let eventId: String
    let summary: HotClusterDTO?
    let onFollowToggled: (String, Bool) -> Void
    let onOpenURL: (URL) -> Void

    @State private var detail: HotEventDetailDTO?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var followed: Bool
    @State private var savingFollow = false

    init(
        apiClient: APIClient,
        eventId: String,
        summary: HotClusterDTO?,
        onFollowToggled: @escaping (String, Bool) -> Void,
        onOpenURL: @escaping (URL) -> Void
    ) {
        self.apiClient = apiClient
        self.eventId = eventId
        self.summary = summary
        self.onFollowToggled = onFollowToggled
        self.onOpenURL = onOpenURL
        _followed = State(initialValue: summary?.followed ?? false)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(detail?.title ?? summary?.title ?? "事件详情")
                            .font(.headline)
                        let score = detail?.score ?? summary?.score ?? 0
                        let reportCount = detail?.reports.count ?? summary?.sources.count ?? 0
                        Text(score > 0 ? "当前热度 \(Int(score.rounded())) · \(reportCount) 篇报道" : "事件已降温")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 2)
                }

                if isLoading && detail == nil {
                    Section { ProgressView("加载事件时间线…").frame(maxWidth: .infinity) }
                } else if let errorMessage {
                    Section { LoadFailure(message: errorMessage) { Task { await load() } } }
                }

                if let detail {
                    if !detail.articles.isEmpty {
                        Section("我的订阅相关文章") {
                            ForEach(detail.articles) { article in
                                Button {
                                    dismiss()
                                    DeepLinkRouter.shared.handle(FeedwiseDeepLink.article(id: article.id).url)
                                } label: {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(article.title)
                                            .font(.subheadline.weight(.medium))
                                            .foregroundStyle(.primary)
                                            .multilineTextAlignment(.leading)
                                        if let feedTitle = article.feedTitle {
                                            Text(feedTitle)
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .contentShape(Rectangle())
                                }
                                .fwRowButton()
                            }
                        }
                    }

                    if !detail.reports.isEmpty {
                        Section("各平台报道 (\(detail.reports.count))") {
                            ForEach(detail.reports) { report in
                                Button {
                                    if let url = URL(string: report.url) {
                                        dismiss()
                                        onOpenURL(url)
                                    }
                                } label: {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(report.title)
                                            .font(.subheadline)
                                            .foregroundStyle(.primary)
                                            .multilineTextAlignment(.leading)
                                        let rankText = report.rank.map { "#\($0)" } ?? "最高 #\(report.peakRank)"
                                        Text("\(report.source.name) · \(rankText)")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .contentShape(Rectangle())
                                }
                                .fwRowButton()
                            }
                        }
                    }
                }
            }
            .fwInsetGroupedListStyle()
            .navigationTitle("事件进展")
            .fwInlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
                ToolbarItem(placement: .fwTrailing) {
                    Button {
                        Task { await toggleFollow() }
                    } label: {
                        Label(followed ? "已关注" : "关注", systemImage: followed ? "star.fill" : "star")
                    }
                    .disabled(savingFollow)
                }
            }
            .task { await load() }
        }
    }

    private func load() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let loaded = try await apiClient.fetchHotEvent(id: eventId)
            detail = loaded
            followed = loaded.follow != nil || (summary?.followed ?? false)
        } catch {
            guard !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }

    private func toggleFollow() async {
        guard !savingFollow else { return }
        savingFollow = true
        defer { savingFollow = false }
        let next = !followed
        do {
            try await apiClient.setHotEventFollowed(next, id: eventId)
            followed = next
            onFollowToggled(eventId, next)
        } catch {
            errorMessage = "无法更新关注状态：\(error.localizedDescription)"
        }
    }
}
