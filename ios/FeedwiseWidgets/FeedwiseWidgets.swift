import SwiftUI
import WidgetKit

struct FeedwiseWidgetEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
}

struct FeedwiseTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> FeedwiseWidgetEntry {
        FeedwiseWidgetEntry(
            date: Date(),
            snapshot: WidgetSnapshot(
                unreadCount: 12,
                articles: [
                    WidgetArticleItem(
                        id: "sample-1",
                        title: "Feedwise 原生 iOS 客户端已就绪",
                        feedTitle: "Feedwise",
                        publishedAt: Date(),
                        isRead: false
                    ),
                    WidgetArticleItem(
                        id: "sample-2",
                        title: "跨平台热榜实时监控与推送提醒",
                        feedTitle: "热榜速递",
                        publishedAt: Date(),
                        isRead: false
                    ),
                ],
                hotItems: [
                    WidgetHotItem(
                        id: "hot-1",
                        title: "AI 领域最新进展引发热议",
                        sourceKey: "zhihu",
                        sourceName: "知乎热榜",
                        url: "https://feedwise.ashark.top"
                    ),
                    WidgetHotItem(
                        id: "hot-2",
                        title: "开源项目本周飙升榜单更新",
                        sourceKey: "github",
                        sourceName: "GitHub",
                        url: "https://feedwise.ashark.top"
                    ),
                ],
                updatedAt: Date()
            )
        )
    }

    func getSnapshot(in context: Context, completion: @escaping (FeedwiseWidgetEntry) -> Void) {
        let snap = SharedStore.loadSnapshot()
        completion(
            FeedwiseWidgetEntry(
                date: Date(),
                snapshot: (snap.articles.isEmpty && snap.hotItems.isEmpty && context.isPreview)
                    ? placeholder(in: context).snapshot
                    : snap
            )
        )
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FeedwiseWidgetEntry>) -> Void) {
        let entry = FeedwiseWidgetEntry(date: Date(), snapshot: SharedStore.loadSnapshot())
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
        completion(Timeline(entries: [entry], policy: .after(nextUpdate)))
    }
}

struct UnreadArticlesWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FeedwiseWidgetEntry

    var body: some View {
        switch family {
        case .systemSmall:
            smallView
        default:
            mediumView
        }
    }

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                BrandMark()
                    .fill(Color.blue)
                    .frame(width: 16, height: 16)
                Spacer()
                Text("未读")
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.secondary)
            }
            Text("\(entry.snapshot.unreadCount)")
                .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(.primary)
            if let latest = entry.snapshot.articles.first {
                Text(latest.title)
                    .font(.caption)
                    .lineLimit(2)
                    .foregroundStyle(.secondary)
            } else {
                Text("暂无未读文章")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(FeedwiseDeepLink.reader.url)
    }

    private var mediumView: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label {
                    Text("Feedwise 未读")
                } icon: {
                    BrandMark().frame(width: 12, height: 12)
                }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Color.blue)
                Spacer()
                Text("\(entry.snapshot.unreadCount) 篇未读")
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
            if entry.snapshot.articles.isEmpty {
                Spacer()
                Text("已全部读完，打开 Feedwise 同步最新内容")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
            } else {
                ForEach(entry.snapshot.articles.prefix(3)) { item in
                    Link(destination: FeedwiseDeepLink.article(id: item.id).url) {
                        HStack(spacing: 6) {
                            Circle()
                                .fill(item.isRead ? Color.clear : Color.blue)
                                .frame(width: 6, height: 6)
                            Text(item.title)
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.primary)
                                .lineLimit(1)
                            Spacer(minLength: 4)
                            Text(item.feedTitle)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct HotTopicsWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FeedwiseWidgetEntry

    var body: some View {
        switch family {
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Label("Feedwise 热榜", systemImage: "flame.fill")
                    .font(.caption2.weight(.semibold))
                if let first = entry.snapshot.hotItems.first {
                    Text(first.title)
                        .font(.caption2)
                        .lineLimit(2)
                } else {
                    Text("打开热榜更新数据")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
            .widgetURL(FeedwiseDeepLink.hot(sourceKey: nil, url: nil).url)
        default:
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Label("实时热榜", systemImage: "flame.fill")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.orange)
                    Spacer()
                    Text(entry.snapshot.updatedAt.formatted(date: .omitted, time: .shortened))
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(.secondary)
                }
                if entry.snapshot.hotItems.isEmpty {
                    Spacer()
                    Text("打开 Feedwise 热榜即可同步热点")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Spacer()
                } else {
                    ForEach(Array(entry.snapshot.hotItems.prefix(3).enumerated()), id: \.element.id) { index, item in
                        Link(destination: FeedwiseDeepLink.hot(sourceKey: item.sourceKey, url: URL(string: item.url)).url) {
                            HStack(spacing: 6) {
                                Text("\(index + 1)")
                                    .font(.caption2.bold().monospacedDigit())
                                    .foregroundStyle(index < 3 ? Color.orange : Color.secondary)
                                    .frame(width: 14, alignment: .trailing)
                                Text(item.title)
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(.primary)
                                    .lineLimit(1)
                                Spacer(minLength: 4)
                                Text(item.sourceName)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
}

struct UnreadArticlesWidget: Widget {
    let kind = "UnreadArticlesWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FeedwiseTimelineProvider()) { entry in
            UnreadArticlesWidgetView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("未读订阅")
        .description("快速查看未读数量与最新订阅文章。")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct HotTopicsWidget: Widget {
    let kind = "HotTopicsWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FeedwiseTimelineProvider()) { entry in
            HotTopicsWidgetView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("实时热榜")
        .description("在主屏幕或锁屏查看跨平台最新热点。")
        .supportedFamilies([.systemMedium, .accessoryRectangular])
    }
}

@main
struct FeedwiseWidgetBundle: WidgetBundle {
    var body: some Widget {
        UnreadArticlesWidget()
        HotTopicsWidget()
    }
}
