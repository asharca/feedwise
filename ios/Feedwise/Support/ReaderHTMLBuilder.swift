import Foundation

struct ReaderStyle: Equatable {
    static let fontSizes: ClosedRange<Double> = 13...28

    var fontSize: Double = 17
    var usesSerif = false
    var lineHeight = 1.68
    var contentWidth: Double = 720

    /// Values live in custom properties so the reader can restyle an open article without reloading it.
    var cssVariables: [(name: String, value: String)] {
        let size = Int(min(Self.fontSizes.upperBound, max(Self.fontSizes.lowerBound, fontSize)))
        let family = usesSerif
            ? #""New York", ui-serif, "Songti SC", Georgia, serif"#
            : #"-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif"#
        return [
            ("--fw-font-size", "\(size)px"),
            ("--fw-font-family", family),
            ("--fw-line-height", String(format: "%.2f", lineHeight)),
            ("--fw-content-width", "\(Int(contentWidth))px"),
        ]
    }
}

enum ReaderHTMLBuilder {
    #if os(macOS)
    private static let bodyPadding = "36px 48px 96px"
    #else
    private static let bodyPadding = "16px 18px 48px"
    #endif

    static func escapeHTML(_ text: String) -> String {
        text
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }

    static func build(
        title: String,
        meta: String,
        bodyHTML: String,
        style: ReaderStyle,
        aiSummary: String? = nil,
        articleId: String = ""
    ) -> String {
        let variables = style.cssVariables.map { "\($0.name): \($0.value);" }.joined(separator: " ")
        let summary = aiSummary.map {
            "<aside class=\"fw-summary\"><strong>AI 摘要</strong><p>\(escapeHTML($0).replacingOccurrences(of: "\n", with: "<br>"))</p></aside>"
        } ?? ""
        // The page stays transparent: the host view paints the background, so it always matches the window.
        return """
        <!doctype html>
        <html lang="zh-CN" data-article="\(escapeHTML(articleId))">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0" />
          <style>
            :root { color-scheme: light dark; --fw-muted: #636366; --fw-link: #0063cc; \(variables) }
            html { -webkit-text-size-adjust: 100%; }
            body {
              font-family: var(--fw-font-family);
              font-size: var(--fw-font-size);
              line-height: var(--fw-line-height);
              padding: \(bodyPadding);
              margin: 0;
              color: #1c1c1e;
              background: transparent;
              word-wrap: break-word;
            }
            h1.fw-title { font-size: 1.55em; line-height: 1.32; margin: 0 0 8px; }
            h2 { font-size: 1.25em; line-height: 1.4; margin: 1.6em 0 0.6em; }
            h3 { font-size: 1.1em; line-height: 1.4; margin: 1.4em 0 0.5em; }
            .fw-container { max-width: var(--fw-content-width); margin: 0 auto; }
            a { color: var(--fw-link); text-underline-offset: 2px; }
            mark.fw-highlight { background: rgba(255, 193, 7, 0.42); color: inherit; border-radius: 2px; }
            .fw-meta { font-size: 0.8em; color: var(--fw-muted); margin-bottom: 22px; }
            .fw-summary { margin: 0 0 24px; padding: 12px 16px; border-radius: 10px; background: rgba(120, 120, 128, 0.12); font-size: 0.92em; }
            .fw-summary strong { font-size: 0.82em; color: var(--fw-muted); }
            .fw-summary p { margin: 4px 0 0; }
            img, video, iframe { max-width: 100% !important; height: auto !important; border-radius: 8px; }
            iframe { aspect-ratio: 16 / 9; width: 100%; border: 0; }
            figure { margin: 14px 0; }
            figcaption { font-size: 0.82em; color: var(--fw-muted); }
            pre { padding: 12px 14px; border-radius: 8px; overflow-x: auto; background: rgba(120, 120, 128, 0.12); font-size: 0.86em; line-height: 1.5; }
            code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: rgba(120, 120, 128, 0.12); padding: 1px 4px; border-radius: 4px; }
            pre code { background: transparent; padding: 0; }
            blockquote { margin: 14px 0; padding: 4px 0 4px 14px; border-left: 3px solid #d1d1d6; color: #636366; }
            table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
            th, td { border: 1px solid #d1d1d6; padding: 6px 8px; }
            @media (prefers-color-scheme: dark) {
              :root { --fw-muted: #98989d; --fw-link: #5aa9ff; }
              body { color: #e5e5ea; }
              blockquote { border-left-color: #48484a; color: #aeaeb2; }
              th, td { border-color: #48484a; }
            }
          </style>
        </head>
        <body>
          <main class="fw-container">
            <h1 class="fw-title">\(escapeHTML(title))</h1>
            <div class="fw-meta">\(escapeHTML(meta))</div>
            \(summary)
            <article>\(bodyHTML)</article>
          </main>
        </body>
        </html>
        """
    }
}
