import Charts
import SwiftUI

struct MarketView: View {
    let apiClient: APIClient

    @State private var category = "all"
    @State private var region = "all"
    @State private var assets: [MarketAssetDTO] = []
    @State private var selectedAsset: AssetSelection?

    private struct AssetSelection: Identifiable {
        let id: String
        let name: String
    }
    @State private var errorMessage: String?
    @State private var isLoading = false

    private let categories = [("all", "全部"), ("crypto", "加密"), ("gpu", "显卡"), ("ram", "内存")]
    private let regions = [("all", "全部地区"), ("cn", "国内"), ("intl", "国际")]

    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var sizeClass
    private var isWide: Bool { sizeClass == .regular }
    #else
    private let isWide = true
    #endif

    var body: some View {
        NavigationStack {
            Group {
                if isWide { grid } else { list }
            }
            .navigationTitle("行情")
            .refreshable { await loadOverview() }
            .onChange(of: category) { Task { await loadOverview() } }
            .onChange(of: region) { Task { await loadOverview() } }
            .sheet(item: $selectedAsset) { asset in
                MarketHistorySheet(slug: asset.id, name: asset.name, apiClient: apiClient)
                    .id(asset.id)
                    #if os(macOS)
                    .frame(minWidth: 560, minHeight: 440)
                    #endif
            }
            .onChange(of: DeepLinkRouter.shared.marketAsset, initial: true) { _, slug in
                guard let slug else { return }
                selectedAsset = AssetSelection(id: slug, name: assets.first(where: { $0.slug == slug })?.name ?? slug)
                DeepLinkRouter.shared.marketAsset = nil
            }
            .task {
                if assets.isEmpty {
                    await loadOverview()
                }
            }
        }
    }

    private var list: some View {
        List {
            Section {
                categoryPicker
                regionPicker
            }
            status
            ForEach(assets) { asset in
                Button { selectedAsset = AssetSelection(id: asset.slug, name: asset.name) } label: { assetCard(asset) }
                    .buttonStyle(.plain)
            }
        }
        .fwInsetGroupedListStyle()
    }

    /// In a single column this wide, a name and its price would sit at opposite ends of the window.
    private var grid: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    categoryPicker.fixedSize()
                    regionPicker.fixedSize()
                }
                .labelsHidden()
                status
                LazyVGrid(
                    columns: [GridItem(.adaptive(minimum: 300), spacing: 12, alignment: .top)],
                    alignment: .leading,
                    spacing: 12
                ) {
                    ForEach(assets) { asset in
                        Button { selectedAsset = AssetSelection(id: asset.slug, name: asset.name) } label: {
                            assetCard(asset)
                                .padding(14)
                                .background(Color.fwSecondaryBackground, in: RoundedRectangle(cornerRadius: 12))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(20)
        }
    }

    private var categoryPicker: some View {
        Picker("类别", selection: $category) {
            ForEach(categories, id: \.0) { Text($0.1).tag($0.0) }
        }
        .pickerStyle(.segmented)
    }

    private var regionPicker: some View {
        Picker("地区", selection: $region) {
            ForEach(regions, id: \.0) { Text($0.1).tag($0.0) }
        }
        .pickerStyle(.segmented)
    }

    @ViewBuilder
    private var status: some View {
        if let errorMessage {
            LoadFailure(message: errorMessage) { Task { await loadOverview() } }
        } else if isLoading && assets.isEmpty {
            ProgressView("加载行情中…")
                .frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder
    private func assetCard(_ asset: MarketAssetDTO) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(asset.name)
                        .font(.headline)
                    if let sym = asset.symbol {
                        Text(sym)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if let spread = asset.cnUsSpreadPct {
                    Text(String(format: "价差 %+.1f%%", spread))
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(Color.fwTertiaryFill, in: Capsule())
                }
            }

            ForEach(asset.tickers) { ticker in
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ticker.label)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        if let latest = ticker.latest {
                            Text(MarketPrice.text(latest.price, currency: latest.currency))
                                .font(.title3.bold().monospacedDigit())
                        } else {
                            Text("暂无报价")
                                .font(.subheadline)
                                .foregroundStyle(.tertiary)
                        }
                    }

                    Spacer()

                    if ticker.sparkline.count >= 2 {
                        Chart(Array(ticker.sparkline.enumerated()), id: \.offset) { idx, pt in
                            LineMark(
                                x: .value("Time", idx),
                                y: .value("Price", pt.priceUsd)
                            )
                            .foregroundStyle(Color.accentColor)
                            .interpolationMethod(.catmullRom)
                        }
                        .chartXAxis(.hidden)
                        .chartYAxis(.hidden)
                        // Starting at zero flattens every price into a straight line.
                        .chartYScale(domain: .automatic(includesZero: false))
                        .accessibilityHidden(true)
                        .frame(width: 72, height: 30)
                    }

                    if let change = ticker.latest?.change24hPct {
                        Text(String(format: "%+.2f%%", change))
                            .font(.caption.weight(.semibold).monospacedDigit())
                            .foregroundStyle(change >= 0 ? Color.fwRising : Color.fwFalling)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 3)
                            .background(
                                (change >= 0 ? Color.fwRising : Color.fwFalling).opacity(0.12),
                                in: RoundedRectangle(cornerRadius: 6)
                            )
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }

    private func loadOverview() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            assets = try await apiClient.fetchMarketOverview(category: category, region: region).assets
        } catch {
            // A superseded load must not report over the one that replaced it.
            guard !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }
}

private struct MarketHistorySheet: View {
    let slug: String
    let name: String
    let apiClient: APIClient
    @State private var assetName: String?
    @State private var interest: MarketInterestDTO?
    @State private var interestError: String?
    @State private var savingInterest = false

    @State private var range = "30d"
    @State private var series: [MarketHistorySeriesDTO] = []
    @State private var errorMessage: String?
    @State private var isLoading = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                HStack {
                    if let interest {
                        if !interest.excluded {
                            Button(interest.followed ? "取消关注" : "关注行情") {
                                Task { await changeInterest(interest.followed ? .unfollow : .follow) }
                            }
                        }
                        Button(interest.excluded ? "恢复推荐" : "不感兴趣") {
                            Task { await changeInterest(interest.excluded ? .restore : .dismiss) }
                        }
                    } else if interestError != nil {
                        Button("重新获取关注状态") { Task { await changeInterest(nil) } }
                    }
                }
                .buttonStyle(.bordered)
                .disabled(savingInterest)
                if let interestError {
                    Text(interestError).font(.footnote).foregroundStyle(Color.fwWarning)
                }
                Picker("周期", selection: $range) {
                    Text("24h").tag("24h")
                    Text("7天").tag("7d")
                    Text("30天").tag("30d")
                    Text("90天").tag("90d")
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)
                .onChange(of: range) { _, _ in Task { await load() } }

                if isLoading {
                    ProgressView("加载历史曲线…")
                        .frame(maxHeight: .infinity)
                } else if let errorMessage {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                        .padding()
                } else if series.isEmpty {
                    ContentUnavailableView("暂无历史数据", systemImage: "chart.xyaxis.line")
                } else {
                    List {
                        ForEach(series) { s in
                            Section(s.label) {
                                Chart(s.points) { pt in
                                    LineMark(
                                        x: .value("时间", pt.t),
                                        y: .value("USD", pt.priceUsd)
                                    )
                                    .foregroundStyle(Color.accentColor)
                                }
                                .chartYScale(domain: .automatic(includesZero: false))
                                .chartYAxis {
                                    AxisMarks { value in
                                        AxisGridLine()
                                        AxisValueLabel {
                                            if let price = value.as(Double.self) {
                                                Text(MarketPrice.text(price, currency: "USD"))
                                            }
                                        }
                                    }
                                }
                                .frame(height: 180)
                                .padding(.vertical, 6)
                                if let low = s.points.map(\.priceUsd).min(), let high = s.points.map(\.priceUsd).max() {
                                    Text("最低 \(MarketPrice.text(low, currency: "USD")) · 最高 \(MarketPrice.text(high, currency: "USD"))")
                                        .font(.caption)
                                        .monospacedDigit()
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle(assetName ?? name)
            .fwInlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("关闭") { dismiss() }
                }
            }
            .task { await load() }
            .task { await changeInterest(nil) }
        }
    }

    private func changeInterest(_ action: MarketInterestAction?) async {
        guard !savingInterest else { return }
        savingInterest = true
        interestError = nil
        defer { savingInterest = false }
        do {
            if let action {
                interest = try await apiClient.updateMarketInterest(slug: slug, action: action)
            } else {
                interest = try await apiClient.fetchMarketInterest(slug: slug)
            }
        } catch {
            if !Task.isCancelled { interestError = error.localizedDescription }
        }
    }

    private func load() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let result = try await apiClient.fetchMarketHistory(slug: slug, range: range)
            assetName = result.asset.name
            series = result.series
        } catch {
            // A superseded load must not report over the one that replaced it.
            guard !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }
}
