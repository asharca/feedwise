import SwiftUI

@MainActor
struct RadarView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var model: RadarModel
    @State private var browserURL: IdentifiableURL?

    init(apiClient: APIClient, batch: UUID?) {
        _model = State(initialValue: RadarModel(apiClient: apiClient, batch: batch))
    }

    var body: some View {
        NavigationStack {
            List {
                if model.batch != nil {
                    Button("查看最新热点") { DeepLinkRouter.shared.hotDestination = .radar(nil) }
                }
                if model.expired {
                    Text("这份热点简报已过期或不可用。")
                } else if let message = model.errorMessage {
                    LoadFailure(message: message) { Task { await model.refresh() } }
                } else if model.feed == nil {
                    ProgressView("正在加载热点…")
                }
                if let feed = model.feed {
                    if feed.cards.isEmpty {
                        Text(model.batch == nil ? "暂无匹配的热点，请在网页设置中选择感兴趣的话题。" : "这份简报暂无可显示的事件。")
                    }
                    ForEach(feed.cards, id: \.key) { card in
                        Section {
                            cardHeader(card)
                            if model.expanded == card.key {
                                details(card)
                            }
                        }
                    }
                    if !feed.recommendations.isEmpty {
                        Section("推荐信息源") {
                            ForEach(feed.recommendations, id: \.url) { item in
                                sourceLink(item.title, item.url, subtitle: item.reason)
                            }
                        }
                    }
                }
                if let settings = URL(string: AppPreferences.serverURL + "/settings") {
                    Link("在网页管理热点与设备通知偏好", destination: settings)
                }
            }
            .fwInsetGroupedListStyle()
            .navigationTitle(model.batch == nil ? "我的热点" : "热点简报")
            .toolbar {
                ToolbarItem(placement: .navigation) {
                    Button {
                        DeepLinkRouter.shared.hotDestination = .boards(source: nil, url: nil, notifications: false)
                    } label: {
                        Label("返回热榜", systemImage: "chevron.backward")
                    }
                }
                ToolbarItem(placement: .fwTrailing) {
                    Button { Task { await model.refresh() } } label: {
                        Label("刷新", systemImage: "arrow.clockwise")
                    }
                }
            }
            .fwWebBrowserSheet(item: $browserURL)
            .refreshable { await model.refresh() }
            .task(id: scenePhase) {
                if scenePhase == .active { await model.refresh() }
            }
        }
    }

    private func cardHeader(_ card: RadarCardDTO) -> some View {
        Button {
            Task { await model.toggle(card) }
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(card.topic).foregroundStyle(Color.accentColor)
                    if card.reduced { Text("已减少推荐") }
                    Spacer()
                    Text(card.opened ? "已读" : "未读")
                    Image(systemName: model.expanded == card.key ? "chevron.up" : "chevron.down")
                }
                .font(.caption)
                Text(card.title).font(.headline)
                Text(card.reason).font(.subheadline).foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(model.saving)
    }

    @ViewBuilder
    private func details(_ card: RadarCardDTO) -> some View {
        if let insight = card.insight {
            VStack(alignment: .leading, spacing: 10) {
                Text("AI 解读 · 重要度 \(insight.importance)/100").font(.headline)
                if insight.urgent { Label("紧急", systemImage: "bell.fill").foregroundStyle(.orange) }
                if insight.material { Text("有重要进展").bold() }
                Text(insight.summary)
                insightField("背景", insight.background)
                insightField("最新变化", insight.change)
                insightField("对你的影响", insight.impact)
                insightField("社区讨论", insight.discussion ?? "")
                insightField("尚不确定", insight.uncertainty)
                insightField("相关话题", insight.related.joined(separator: " · "))
            }
            .textSelection(.enabled)
        }
        if card.key.hasPrefix("article:") {
            let articleId = String(card.key.dropFirst("article:".count))
            if !articleId.isEmpty {
                Button("在阅读器中打开") {
                    DeepLinkRouter.shared.handle(FeedwiseDeepLink.article(id: articleId).url)
                }
            }
        }
        ForEach(card.reports.indices, id: \.self) { index in
            let report = card.reports[index]
            let cited = card.insight?.citations.contains(index + 1) == true
            sourceLink("[\(index + 1)] \(report.title)", report.url,
                       subtitle: cited ? "\(report.source) · 解读引用" : report.source)
            if card.insight == nil, let description = report.description, !description.isEmpty {
                Text(description).font(.subheadline)
            }
        }
        HStack {
            if !card.opened {
                Button("标为已读") { Task { await model.send(.open, for: card) } }
            }
            Button(card.reduced ? "恢复此话题" : "减少此话题") {
                Task { await model.send(card.reduced ? .restore : .reduce, for: card) }
            }
            Spacer()
            Button("不感兴趣", role: .destructive) { Task { await model.send(.dismiss, for: card) } }
        }
        .buttonStyle(.borderless)
        .disabled(model.saving)
    }

    @ViewBuilder
    private func insightField(_ title: String, _ text: String) -> some View {
        if !text.isEmpty {
            Text(title).font(.subheadline.bold())
            Text(text)
        }
    }

    @ViewBuilder
    private func sourceLink(_ title: String, _ rawURL: String, subtitle: String) -> some View {
        if let url = URL(string: rawURL), let scheme = url.scheme?.lowercased(),
           scheme == "https" || scheme == "http", url.host?.isEmpty == false {
            Button { browserURL = IdentifiableURL(url: url) } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).multilineTextAlignment(.leading)
                    Text(subtitle).font(.caption).foregroundStyle(.secondary)
                }
            }
            .buttonStyle(.borderless)
        }
    }
}
