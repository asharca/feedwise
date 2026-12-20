import SwiftUI
import WebKit

enum ReaderHTMLBuilder {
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
        fontSize: Double
    ) -> String {
        let safeTitle = escapeHTML(title)
        let safeMeta = escapeHTML(meta)
        let px = Int(max(13, min(28, fontSize)))
        return """
        <!doctype html>
        <html lang="zh-CN">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0" />
          <style>
            :root { color-scheme: light dark; }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
              font-size: \(px)px;
              line-height: 1.68;
              padding: 16px 18px 48px;
              margin: 0;
              color: #1c1c1e;
              background: #ffffff;
              word-wrap: break-word;
            }
            @media (prefers-color-scheme: dark) {
              body { color: #e5e5ea; background: #000000; }
              a { color: #5aa9ff; }
              blockquote { border-left-color: #3a3a3c; color: #aeaeb2; }
              pre, code { background: #1c1c1e; }
            }
            h1.fw-title { font-size: 1.4em; line-height: 1.32; margin: 0 0 8px; }
            .fw-meta { font-size: 0.8em; color: #8e8e93; margin-bottom: 18px; }
            img, video, iframe { max-width: 100% !important; height: auto !important; border-radius: 8px; }
            figure { margin: 14px 0; }
            pre { padding: 12px; border-radius: 8px; overflow-x: auto; background: #f2f2f7; font-size: 0.86em; }
            code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #f2f2f7; padding: 1px 4px; border-radius: 4px; }
            pre code { background: transparent; padding: 0; }
            blockquote { margin: 14px 0; padding: 4px 0 4px 12px; border-left: 3px solid #d1d1d6; color: #636366; }
            table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
            th, td { border: 1px solid #d1d1d6; padding: 6px 8px; }
          </style>
        </head>
        <body>
          <h1 class="fw-title">\(safeTitle)</h1>
          <div class="fw-meta">\(safeMeta)</div>
          <article>\(bodyHTML)</article>
        </body>
        </html>
        """
    }
}

struct ReaderWebView: UIViewRepresentable {
    let html: String
    let baseURL: URL?
    let onOpenURL: (URL) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onOpenURL: onOpenURL)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.backgroundColor = .systemBackground
        webView.isOpaque = false
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        if context.coordinator.lastHTML != html {
            context.coordinator.lastHTML = html
            webView.loadHTMLString(html, baseURL: baseURL)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        let onOpenURL: (URL) -> Void
        var lastHTML: String = ""

        init(onOpenURL: @escaping (URL) -> Void) {
            self.onOpenURL = onOpenURL
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            if navigationAction.navigationType == .linkActivated,
               let url = navigationAction.request.url,
               let scheme = url.scheme,
               scheme == "http" || scheme == "https"
            {
                onOpenURL(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }
    }
}
