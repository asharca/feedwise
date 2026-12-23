import Charts
import SwiftUI

struct MarketView: View {
    let apiClient: APIClient

    @State private var category = "all"
    @State private var region = "all"
    @State private var assets: [MarketAssetDTO] = []
    @State private var selectedAsset: MarketAssetDTO?
    @State private var errorMessage: String?
    @State private var isLoading = false

    private let categories = [("all", "全部"), ("crypto", "加密"), ("gpu", "显卡"), ("ram", "内存")]
    private let regions = [("all", "全部地区"), ("cn", "国内"), ("intl", "国际")]

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker("类别", selection: $category) {
                        ForEach(categories, id: \.0) { c in
                            Text(c.1).tag(c.0)
                        }
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: category) { _, _ in Task { await loadOverview() } }

                    Picker("地区", selection: $region) {
                        ForEach(regions, id: \.0) { r in
                            Text(r.1).tag(r.0)
                        }
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: region) { _, _ in Task { await loadOverview() } }
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }

                if isLoading && assets.isEmpty {
                    ProgressView("加载行情中…")
                        .frame(maxWidth: .infinity)
                }

                ForEach(assets) { asset in
                    Button {
                        selectedAsset = asset
                    } label: {
                        assetCard(asset)
                    }
                    .buttonStyle(.plain)
                }
            }
            .fwInsetGroupedListStyle()
            .navigationTitle("行情")
            .refreshable { await loadOverview() }
            .sheet(item: $selectedAsset) { asset in
                MarketHistorySheet(asset: asset, apiClient: apiClient)
                    #if os(macOS)
                    .frame(minWidth: 560, minHeight: 440)
                    #endif
            }
            .task {
                if assets.isEmpty {
                    await loadOverview()
                }
            }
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
                        .foregroundStyle(spread >= 0 ? .orange : .green)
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
                            Text(formatPrice(latest.price, currency: latest.currency))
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
                        .frame(width: 72, height: 30)
                    }

                    if let change = ticker.latest?.change24hPct {
                        Text(String(format: "%+.2f%%", change))
                            .font(.caption.weight(.semibold).monospacedDigit())
                            .foregroundStyle(change >= 0 ? .green : .red)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 3)
                            .background((change >= 0 ? Color.green : Color.red).opacity(0.12), in: RoundedRectangle(cornerRadius: 6))
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }

    private func formatPrice(_ value: Double, currency: String) -> String {
        let symbol = currency.uppercased() == "CNY" ? "¥" : "$"
        if value >= 1000 {
            return String(format: "%@%.0f", symbol, value)
        }
        return String(format: "%@%.2f", symbol, value)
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
    let asset: MarketAssetDTO
    let apiClient: APIClient

    @State private var range = "30d"
    @State private var series: [MarketHistorySeriesDTO] = []
    @State private var errorMessage: String?
    @State private var isLoading = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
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
                                Chart(Array(s.points.enumerated()), id: \.offset) { idx, pt in
                                    LineMark(
                                        x: .value("时间", idx),
                                        y: .value("USD", pt.priceUsd)
                                    )
                                    .foregroundStyle(Color.accentColor)
                                }
                                .frame(height: 180)
                                .padding(.vertical, 6)
                            }
                        }
                    }
                }
            }
            .navigationTitle(asset.name)
            .fwInlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("关闭") { dismiss() }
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
            series = try await apiClient.fetchMarketHistory(slug: asset.slug, range: range).series
        } catch {
            // A superseded load must not report over the one that replaced it.
            guard !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }
}
