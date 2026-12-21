import SwiftUI

struct ArticleRowView: View {
    let article: CachedArticle

    private var relativeTime: String {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.unitsStyle = .short
        return formatter.localizedString(for: article.sortDate, relativeTo: Date())
    }

    private var progressPct: Int? {
        ReadProgressPolicy.inProgressPercent(from: article.readProgress)
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    if !article.isRead {
                        Circle()
                            .fill(Color.accentColor)
                            .frame(width: 7, height: 7)
                    }
                    Text(article.feedTitle ?? "订阅源")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    if let progressPct {
                        Text("已读 \(progressPct)%")
                            .font(.caption2.weight(.medium))
                            .monospacedDigit()
                            .foregroundStyle(Color.accentColor)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 1)
                            .background(Color.accentColor.opacity(0.12), in: Capsule())
                    }
                    Spacer(minLength: 4)
                    if article.importance == "high" {
                        Text("重要")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.red)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1)
                            .background(Color.red.opacity(0.12), in: Capsule())
                    }
                    if article.isStarred {
                        Image(systemName: "star.fill")
                            .font(.caption2)
                            .foregroundStyle(.orange)
                    }
                    Text(relativeTime)
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                }

                Text(article.title)
                    .font(.headline.weight(article.isRead ? .regular : .semibold))
                    .foregroundStyle(article.isRead ? .secondary : .primary)
                    .lineLimit(2)

                if let snippet = article.aiSummary ?? article.summary, !snippet.isEmpty {
                    Text(snippet)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }

                if let progressPct {
                    GeometryReader { proxy in
                        ZStack(alignment: .leading) {
                            Capsule()
                                .fill(Color.secondary.opacity(0.15))
                            Capsule()
                                .fill(Color.accentColor)
                                .frame(width: proxy.size.width * (CGFloat(progressPct) / 100.0))
                        }
                    }
                    .frame(height: 2.5)
                    .padding(.top, 2)
                    .accessibilityLabel("阅读进度 \(progressPct)%")
                }
            }

            if let raw = article.signedImageUrl ?? article.imageUrl, let url = URL(string: raw) {
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        image
                            .resizable()
                            .scaledToFill()
                    } else {
                        Color.fwTertiaryFill
                    }
                }
                .frame(width: 72, height: 72)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
        }
        .padding(.vertical, 4)
    }
}
