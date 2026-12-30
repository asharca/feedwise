import SwiftUI

private enum RadarFilter: String, CaseIterable, Identifiable {
    case all = "全部"
    case unread = "未读"
    case focus = "重点"
    var id: String { rawValue }
}

@MainActor
struct RadarView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var model: RadarModel
    @State private var filter: RadarFilter = .all
    @State private var browserURL: IdentifiableURL?
    private let embedded: Bool
    private let onOpenEvent: ((String) -> Void)?

    init(
        apiClient: APIClient,
        batch: UUID?,
        embedded: Bool = false,
        onOpenEvent: ((String) -> Void)? = nil
    ) {
        _model = State(initialValue: RadarModel(apiClient: apiClient, batch: batch))
        self.embedded = embedded
        self.onOpenEvent = onOpenEvent
    }

    var body: some View {
        if embedded {
            listBody
        } else {
            NavigationStack {
                listBody
                    .navigationTitle(model.batch == nil ? "为你精选" : "热点提醒")
                    .toolbar {
                        ToolbarItem(placement: .navigation) {
                            Button {
                                DeepLinkRouter.shared.hotDestination = .boards(
                                    source: nil, url: nil, notifications: false
                                )
                            } label: {
                                Label("返回热点", systemImage: "chevron.backward")
                            }
                        }
                        ToolbarItem(placement: .fwTrailing) {
                            Button { Task { await model.refresh() } } label: {
                                Label("刷新", systemImage: "arrow.clockwise")
                            }
                        }
                    }
            }
        }
    }

    private var listBody: some View {
        let cards = model.feed?.cards ?? []
        let highlights = cards.filter(\.isHighlight)
        let updates = cards.filter { !$0.isHighlight }
        let unreadCount = cards.filter { !$0.opened }.count
        let visible: [RadarCardDTO] = switch filter {
        case .all: cards
        case .unread: cards.filter { !$0.opened }
        case .focus: highlights
        }
        let showTwoTier = model.batch == nil && filter == .all && !highlights.isEmpty && !updates.isEmpty

        return List {
            if model.batch != nil {
                Button("查看最新为你精选") { DeepLinkRouter.shared.hotDestination = .radar(nil) }
            } else if !cards.isEmpty {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("\(highlights.count) 条重点 · \(unreadCount) 条未读")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Spacer()
                            if embedded {
                                Button {
                                    Task { await model.refresh() }
                                } label: {
                                    Image(systemName: "arrow.clockwise")
                                        .font(.caption)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("刷新")
                            }
                        }
                        Picker("筛选", selection: $filter) {
                            ForEach(RadarFilter.allCases) { option in
                                Text(option.rawValue).tag(option)
                            }
                        }
                        .pickerStyle(.segmented)
                    }
                    .padding(.vertical, 2)
                }
            }

            if model.expired {
                Text("这份热点简报已过期或不可用。")
            } else if let message = model.errorMessage {
                LoadFailure(message: message) { Task { await model.refresh() } }
            } else if model.feed == nil {
                ProgressView("正在加载为你精选…")
                    .frame(maxWidth: .infinity)
            }

            if let feed = model.feed {
                if feed.cards.isEmpty {
                    Text(
                        model.batch == nil
                            ? "暂无匹配的热点，可在网页设置中添加关注方向。"
                            : "这份提醒暂无可显示的事件。"
                    )
                    .foregroundStyle(.secondary)
                } else if visible.isEmpty {
                    Text("当前筛选下暂无内容")
                        .foregroundStyle(.secondary)
                } else if showTwoTier {
                    Section {
                        ForEach(highlights, id: \.key) { card in
                            cardRow(card, prominent: true)
                        }
                    } header: {
                        Label("重点关注", systemImage: "flame.fill")
                            .foregroundStyle(Color.fwWarning)
                    }
                    Section("其他相关动态") {
                        ForEach(updates, id: \.key) { card in
                            cardRow(card, prominent: false)
                        }
                    }
                } else {
                    ForEach(visible, id: \.key) { card in
                        Section {
                            cardRow(card, prominent: model.batch != nil || card.isHighlight)
                        }
                    }
                }

                if !feed.recommendations.isEmpty {
                    Section("推荐订阅源") {
                        ForEach(feed.recommendations, id: \.url) { item in
                            sourceLink(item.title, item.url, subtitle: item.reason)
                        }
                    }
                }
            }

            if let settings = URL(string: AppPreferences.serverURL + "/settings") {
                Section {
                    Link("在网页管理关注方向与通知偏好", destination: settings)
                }
            }
        }
        .fwInsetGroupedListStyle()
        .fwWebBrowserSheet(item: $browserURL)
        .refreshable { await model.refresh() }
        .task(id: scenePhase) {
            if scenePhase == .active { await model.refresh() }
        }
    }

    @ViewBuilder
    private func cardRow(_ card: RadarCardDTO, prominent: Bool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            cardHeader(card, prominent: prominent)
            if model.expanded == card.key {
                Divider()
                details(card)
            }
        }
        .padding(.vertical, prominent ? 4 : 2)
        .opacity(card.opened && model.expanded != card.key ? 0.72 : 1)
    }

    private func cardHeader(_ card: RadarCardDTO, prominent: Bool) -> some View {
        Button {
            Task { await model.toggle(card) }
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(card.topic)
                        .font(.caption.weight(.medium))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(
                            prominent ? Color.accentColor.opacity(0.14) : Color.fwTertiaryFill,
                            in: RoundedRectangle(cornerRadius: 5)
                        )
                        .foregroundStyle(prominent ? Color.accentColor : Color.primary)

                    Text(kindLabel(for: card))
                        .font(.caption)
                        .foregroundStyle(.secondary)

                    if card.rising == true {
                        Text("升温")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.fwWarning)
                    }
                    if let heat = card.heat, heat >= 15 {
                        Text("热度 \(Int(heat.rounded()))")
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    if card.opened {
                        Text("已读")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    Image(systemName: model.expanded == card.key ? "chevron.up" : "chevron.down")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                Text(card.title)
                    .font(prominent ? .headline : .subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                    .multilineTextAlignment(.leading)

                if let summary = card.insight?.summary, !summary.isEmpty {
                    Text(summary)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(model.expanded == card.key ? nil : 2)
                } else if let desc = card.reports.first?.description, !desc.isEmpty {
                    Text(desc)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(model.expanded == card.key ? nil : 2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(model.saving)
    }

    private func kindLabel(for card: RadarCardDTO) -> String {
        switch card.kind {
        case "event":
            card.reports.count > 1 ? "跨 \(card.reports.count) 平台" : "跨源事件"
        case "article":
            "订阅文章"
        case "search":
            "外部检索"
        default:
            "站点榜单"
        }
    }

    @ViewBuilder
    private func details(_ card: RadarCardDTO) -> some View {
        if let insight = card.insight {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Text("AI 解读 · 重要度 \(insight.importance)/100")
                        .font(.subheadline.weight(.semibold))
                    if insight.urgent {
                        Label("紧急", systemImage: "bell.fill")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.fwWarning)
                    }
                }
                insightField("背景", insight.background)
                insightField("最新变化", insight.change)
                insightField("可能影响", insight.impact)
                insightField("社区讨论", insight.discussion ?? "")
                insightField("尚待确认", insight.uncertainty)
                insightField("关联话题", insight.related.joined(separator: " · "))
            }
            .textSelection(.enabled)
        } else if !card.reason.isEmpty {
            Text("匹配依据：\(card.reason)")
                .font(.caption)
                .foregroundStyle(.secondary)
        }

        if card.key.hasPrefix("article:") {
            let articleId = String(card.key.dropFirst("article:".count))
            if !articleId.isEmpty {
                Button {
                    DeepLinkRouter.shared.handle(FeedwiseDeepLink.article(id: articleId).url)
                } label: {
                    Label("在阅读器中打开原文", systemImage: "doc.text")
                        .font(.subheadline.weight(.medium))
                }
                .buttonStyle(.borderless)
            }
        } else if let onOpenEvent, card.key.hasPrefix("event:") {
            let eventId = String(card.key.dropFirst("event:".count))
            if !eventId.isEmpty {
                Button {
                    onOpenEvent(eventId)
                } label: {
                    Label("查看完整事件时间线", systemImage: "clock.arrow.circlepath")
                        .font(.subheadline.weight(.medium))
                }
                .buttonStyle(.borderless)
            }
        }

        ForEach(card.reports.indices, id: \.self) { index in
            let report = card.reports[index]
            let cited = card.insight?.citations.contains(index + 1) == true
            sourceLink(
                "[\(index + 1)] \(report.title)",
                report.url,
                subtitle: cited ? "\(report.source) · 解读引用" : report.source
            )
        }

        HStack {
            if !card.opened {
                Button("标为已读") { Task { await model.send(.open, for: card) } }
            }
            Button(card.reduced ? "撤回减少" : "减少此类") {
                Task { await model.send(card.reduced ? .restore : .reduce, for: card) }
            }
            Spacer()
            Button("不感兴趣", role: .destructive) { Task { await model.send(.dismiss, for: card) } }
        }
        .font(.subheadline)
        .buttonStyle(.borderless)
        .disabled(model.saving)
    }

    @ViewBuilder
    private func insightField(_ title: String, _ text: String) -> some View {
        if !text.isEmpty {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.caption.bold()).foregroundStyle(.secondary)
                Text(text).font(.subheadline)
            }
        }
    }

    @ViewBuilder
    private func sourceLink(_ title: String, _ rawURL: String, subtitle: String) -> some View {
        if let url = URL(string: rawURL), let scheme = url.scheme?.lowercased(),
           scheme == "https" || scheme == "http", url.host?.isEmpty == false {
            Button { browserURL = IdentifiableURL(url: url) } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.subheadline)
                        .multilineTextAlignment(.leading)
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .buttonStyle(.borderless)
        }
    }
}
