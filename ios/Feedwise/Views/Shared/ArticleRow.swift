import SwiftUI

struct ArticleRow: View {
    static let compactKey = "feedwise.mac.compactList"
    #if os(macOS)
    private static let thumbnailSize: CGFloat = 60
    private static let snippetFont = Font.callout
    #else
    private static let thumbnailSize: CGFloat = 72
    private static let snippetFont = Font.subheadline
    #endif

    let article: CachedArticle
    let isCompact: Bool
    let showsFeed: Bool

    private var snippet: String? {
        let text = article.aiSummary ?? article.summary
        return text?.isEmpty == false ? text : nil
    }

    private var time: String {
        article.sortDate.formatted(.dateTime.hour().minute())
    }

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Circle()
                .fill(article.isRead ? Color.clear : Color.accentColor)
                .frame(width: 7, height: 7)
                .padding(.top, 5)
                .accessibilityLabel(article.isRead ? "" : "未读")

            VStack(alignment: .leading, spacing: isCompact ? 1 : 3) {
                Text(article.title)
                    // One weight for both states: a title that rewraps on being read leaves its row misshapen.
                    .font(.body.weight(.medium))
                    .foregroundStyle(article.isRead ? .secondary : .primary)
                    .lineLimit(isCompact ? 1 : 2)
                if !isCompact, let snippet {
                    Text(snippet)
                        .font(Self.snippetFont)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
                metadata
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            if !isCompact, let url = (article.signedImageUrl ?? article.imageUrl).flatMap(URL.init(string:)) {
                RemoteImage(url: url, pixels: Int(Self.thumbnailSize * 3)) { Rectangle().fill(.quaternary) }
                    .frame(width: Self.thumbnailSize, height: Self.thumbnailSize)
                    .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                    .accessibilityHidden(true)
            }
        }
        .padding(.vertical, isCompact ? 2 : 5)
    }

    private var metadata: some View {
        HStack(spacing: 5) {
            if article.importance == "high" {
                Text("重要").foregroundStyle(.red)
            }
            if showsFeed, let feed = article.feedTitle {
                Text(feed).lineLimit(1)
            }
            Text(time).monospacedDigit().layoutPriority(1)
            if article.isFinished {
                Label("已读完", systemImage: "checkmark.circle.fill").labelStyle(.iconOnly)
            } else if let percent = ReadProgressPolicy.inProgressPercent(from: article.readProgress) {
                Text("读到 \(percent)%").monospacedDigit().layoutPriority(1)
            }
            if article.isStarred {
                Image(systemName: "star.fill").foregroundStyle(.orange).accessibilityLabel("已加星标")
            }
        }
        .font(.caption)
        .foregroundStyle(.secondary)
    }
}
