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
            .fw-container { max-width: 720px; margin: 0 auto; }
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
          <main class="fw-container">
            <h1 class="fw-title">\(safeTitle)</h1>
            <div class="fw-meta">\(safeMeta)</div>
            <article>\(bodyHTML)</article>
          </main>
        </body>
        </html>
        """
    }
}

#if os(iOS)
struct ReaderWebView: UIViewRepresentable {
    let html: String
    let baseURL: URL?
    var restoreProgress: Double = 0
    var restoreRevision: Int = 0
    var scrollToTopToken: Int = 0
    var onProgressChange: (Double, Bool) -> Void = { _, _ in }
    var onDidRestoreProgress: (Double) -> Void = { _ in }
    let onOpenURL: (URL) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            onProgressChange: onProgressChange,
            onDidRestoreProgress: onDidRestoreProgress,
            onOpenURL: onOpenURL
        )
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.scrollView.delegate = context.coordinator
        webView.backgroundColor = .systemBackground
        webView.isOpaque = false
        context.coordinator.attach(to: webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        let coordinator = context.coordinator
        coordinator.onProgressChange = onProgressChange
        coordinator.onDidRestoreProgress = onDidRestoreProgress
        coordinator.onOpenURL = onOpenURL

        let revisionChanged = coordinator.lastRestoreRevision != restoreRevision
        if revisionChanged {
            coordinator.lastRestoreRevision = restoreRevision
            coordinator.userDidInteract = false
            coordinator.hasNotifiedRestore = false
            coordinator.shouldNotifyRestore = restoreProgress > 0
            coordinator.pendingRestoreProgress = restoreProgress > 0 ? restoreProgress : nil
        }

        if coordinator.lastHTML != html {
            coordinator.lastHTML = html
            coordinator.didFinishInitialLoad = false
            coordinator.cancelSettleWork()
            if !revisionChanged, coordinator.lastReportedProgress > 0 {
                // Font-size or theme rebuild: keep current reading position quietly.
                coordinator.pendingRestoreProgress = coordinator.lastReportedProgress
                coordinator.shouldNotifyRestore = false
                coordinator.userDidInteract = false
            }
            webView.loadHTMLString(html, baseURL: baseURL)
        } else if revisionChanged, coordinator.didFinishInitialLoad, let target = coordinator.pendingRestoreProgress, target > 0 {
            coordinator.applyPendingRestore(on: webView)
            coordinator.scheduleSettle(after: 2.5)
        }

        if coordinator.lastScrollToTopToken != scrollToTopToken {
            coordinator.lastScrollToTopToken = scrollToTopToken
            coordinator.scrollToTop(on: webView)
        }
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.detach()
        uiView.scrollView.delegate = nil
        uiView.navigationDelegate = nil
    }

    final class Coordinator: NSObject, WKNavigationDelegate, UIScrollViewDelegate {
        var onProgressChange: (Double, Bool) -> Void
        var onDidRestoreProgress: (Double) -> Void
        var onOpenURL: (URL) -> Void

        var lastHTML: String = ""
        var lastRestoreRevision: Int = -1
        var lastScrollToTopToken: Int = 0
        var lastReportedProgress: Double = 0
        var pendingRestoreProgress: Double?
        var shouldNotifyRestore: Bool = false
        var hasNotifiedRestore: Bool = false
        var didFinishInitialLoad: Bool = false
        var userDidInteract: Bool = false
        private var isRestoringScroll: Bool = false
        private weak var webView: WKWebView?
        private var contentSizeObservation: NSKeyValueObservation?
        private var settleWorkItem: DispatchWorkItem?

        init(
            onProgressChange: @escaping (Double, Bool) -> Void,
            onDidRestoreProgress: @escaping (Double) -> Void,
            onOpenURL: @escaping (URL) -> Void
        ) {
            self.onProgressChange = onProgressChange
            self.onDidRestoreProgress = onDidRestoreProgress
            self.onOpenURL = onOpenURL
        }

        func attach(to webView: WKWebView) {
            self.webView = webView
            contentSizeObservation = webView.scrollView.observe(\.contentSize, options: [.new]) { [weak self] _, _ in
                DispatchQueue.main.async {
                    guard let self, let webView = self.webView else { return }
                    guard self.didFinishInitialLoad, !self.userDidInteract, self.pendingRestoreProgress != nil else { return }
                    self.applyPendingRestore(on: webView)
                }
            }
        }

        func detach() {
            cancelSettleWork()
            contentSizeObservation?.invalidate()
            contentSizeObservation = nil
            webView = nil
        }

        func cancelSettleWork() {
            settleWorkItem?.cancel()
            settleWorkItem = nil
        }

        func scheduleSettle(after seconds: TimeInterval) {
            cancelSettleWork()
            let item = DispatchWorkItem { [weak self] in
                self?.pendingRestoreProgress = nil
                self?.settleWorkItem = nil
            }
            settleWorkItem = item
            DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: item)
        }

        private func scrollMetrics(for scrollView: UIScrollView) -> (minY: CGFloat, maxY: CGFloat, scrollable: CGFloat) {
            let minY = -scrollView.adjustedContentInset.top
            let totalHeight = scrollView.contentSize.height + scrollView.adjustedContentInset.bottom
            let maxY = max(minY, totalHeight - scrollView.bounds.height)
            return (minY, maxY, max(0, maxY - minY))
        }

        func applyPendingRestore(on webView: WKWebView) {
            guard let target = pendingRestoreProgress, target > 0, !userDidInteract else { return }
            let scrollView = webView.scrollView
            let metrics = scrollMetrics(for: scrollView)
            guard metrics.scrollable > 0 else { return }

            let targetY = metrics.minY + metrics.scrollable * CGFloat(target)
            isRestoringScroll = true
            scrollView.setContentOffset(CGPoint(x: scrollView.contentOffset.x, y: targetY), animated: false)
            isRestoringScroll = false

            lastReportedProgress = ReadProgressPolicy.normalize(target)
            if shouldNotifyRestore && !hasNotifiedRestore {
                hasNotifiedRestore = true
                onDidRestoreProgress(lastReportedProgress)
            }
        }

        func scrollToTop(on webView: WKWebView) {
            cancelSettleWork()
            pendingRestoreProgress = nil
            shouldNotifyRestore = false
            userDidInteract = true
            let scrollView = webView.scrollView
            let topY = -scrollView.adjustedContentInset.top
            isRestoringScroll = true
            scrollView.setContentOffset(CGPoint(x: scrollView.contentOffset.x, y: topY), animated: true)
            isRestoringScroll = false
            lastReportedProgress = 0
            onProgressChange(0, true)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            didFinishInitialLoad = true
            if let target = pendingRestoreProgress, target > 0, !userDidInteract {
                applyPendingRestore(on: webView)
                scheduleSettle(after: 2.5)
            }
        }

        func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {
            userDidInteract = true
            pendingRestoreProgress = nil
            cancelSettleWork()
        }

        func scrollViewDidScroll(_ scrollView: UIScrollView) {
            guard didFinishInitialLoad, !isRestoringScroll else { return }
            let metrics = scrollMetrics(for: scrollView)
            let progress = ReadProgressPolicy.scrollProgress(
                offsetY: Double(scrollView.contentOffset.y - metrics.minY),
                contentHeight: Double(metrics.scrollable + scrollView.bounds.height),
                viewportHeight: Double(scrollView.bounds.height)
            )
            if abs(progress - lastReportedProgress) >= 0.001 || (progress == 0 && lastReportedProgress != 0) {
                lastReportedProgress = progress
                onProgressChange(progress, false)
            }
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
#elseif os(macOS)
private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

struct ReaderWebView: NSViewRepresentable {
    let html: String
    let baseURL: URL?
    var restoreProgress: Double = 0
    var restoreRevision: Int = 0
    var scrollToTopToken: Int = 0
    var onProgressChange: (Double, Bool) -> Void = { _, _ in }
    var onDidRestoreProgress: (Double) -> Void = { _ in }
    let onOpenURL: (URL) -> Void

    private static let handlerName = "feedwiseProgress"

    private static let scrollScriptSource = """
    (() => {
      if (window.__fwScrollTrackerInstalled) return;
      window.__fwScrollTrackerInstalled = true;

      let restoring = false;
      let restoreTimer = null;
      let resizeObserver = null;
      let userInteracted = false;
      let rafId = null;

      function getProgress() {
        const doc = document.documentElement;
        const body = document.body;
        const scrollHeight = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0);
        const max = scrollHeight - window.innerHeight;
        if (!Number.isFinite(max) || max <= 0) return 0;
        const raw = window.scrollY / max;
        const clamped = Math.min(1, Math.max(0, raw));
        return Math.round(clamped * 1000) / 1000;
      }

      function post(payload) {
        try {
          window.webkit?.messageHandlers?.feedwiseProgress?.postMessage(payload);
        } catch (_e) {}
      }

      function cancelRestore() {
        userInteracted = true;
        if (restoreTimer !== null) {
          clearTimeout(restoreTimer);
          restoreTimer = null;
        }
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
      }

      window.addEventListener("wheel", cancelRestore, { passive: true });
      window.addEventListener("pointerdown", cancelRestore, { passive: true });
      window.addEventListener("keydown", cancelRestore);

      window.addEventListener("scroll", () => {
        if (restoring) return;
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          post({ type: "scroll", progress: getProgress(), immediate: false });
        });
      }, { passive: true });

      window.__fwRestoreProgress = (target, notify) => {
        const clamped = Math.min(1, Math.max(0, Number(target) || 0));
        if (clamped <= 0) return;
        cancelRestore();
        userInteracted = false;
        let notified = false;

        const apply = () => {
          if (userInteracted) return;
          const doc = document.documentElement;
          const body = document.body;
          const scrollHeight = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0);
          const max = scrollHeight - window.innerHeight;
          if (!Number.isFinite(max) || max <= 0) return;
          restoring = true;
          window.scrollTo({ top: Math.round(clamped * max), behavior: "instant" });
          requestAnimationFrame(() => { restoring = false; });
          if (notify && !notified) {
            notified = true;
            post({ type: "restored", progress: clamped });
          }
        };

        apply();
        requestAnimationFrame(apply);
        if (typeof ResizeObserver !== "undefined" && document.body) {
          resizeObserver = new ResizeObserver(apply);
          resizeObserver.observe(document.body);
        }
        restoreTimer = setTimeout(cancelRestore, 2500);
      };

      window.__fwScrollToTop = () => {
        cancelRestore();
        restoring = true;
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => { restoring = false; }, 350);
        post({ type: "scroll", progress: 0, immediate: true });
      };
    })();
    """

    func makeCoordinator() -> Coordinator {
        Coordinator(
            onProgressChange: onProgressChange,
            onDidRestoreProgress: onDidRestoreProgress,
            onOpenURL: onOpenURL
        )
    }

    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        let contentController = WKUserContentController()
        let script = WKUserScript(
            source: Self.scrollScriptSource,
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: true
        )
        contentController.addUserScript(script)
        contentController.add(WeakScriptMessageHandler(context.coordinator), name: Self.handlerName)
        config.userContentController = contentController

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.setValue(false, forKey: "drawsBackground")
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        let coordinator = context.coordinator
        coordinator.onProgressChange = onProgressChange
        coordinator.onDidRestoreProgress = onDidRestoreProgress
        coordinator.onOpenURL = onOpenURL

        let revisionChanged = coordinator.lastRestoreRevision != restoreRevision
        if revisionChanged {
            coordinator.lastRestoreRevision = restoreRevision
            coordinator.shouldNotifyRestore = restoreProgress > 0
            coordinator.pendingRestoreProgress = restoreProgress > 0 ? restoreProgress : nil
        }

        if coordinator.lastHTML != html {
            coordinator.lastHTML = html
            coordinator.didFinishInitialLoad = false
            if !revisionChanged, coordinator.lastReportedProgress > 0 {
                coordinator.pendingRestoreProgress = coordinator.lastReportedProgress
                coordinator.shouldNotifyRestore = false
            }
            webView.loadHTMLString(html, baseURL: baseURL)
        } else if revisionChanged, coordinator.didFinishInitialLoad, let target = coordinator.pendingRestoreProgress, target > 0 {
            coordinator.evaluateRestore(on: webView, target: target, notify: coordinator.shouldNotifyRestore)
        }

        if coordinator.lastScrollToTopToken != scrollToTopToken {
            coordinator.lastScrollToTopToken = scrollToTopToken
            coordinator.pendingRestoreProgress = nil
            coordinator.shouldNotifyRestore = false
            coordinator.lastReportedProgress = 0
            webView.evaluateJavaScript("window.__fwScrollToTop && window.__fwScrollToTop();", completionHandler: nil)
        }
    }

    static func dismantleNSView(_ nsView: WKWebView, coordinator: Coordinator) {
        nsView.configuration.userContentController.removeScriptMessageHandler(forName: handlerName)
        nsView.navigationDelegate = nil
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        var onProgressChange: (Double, Bool) -> Void
        var onDidRestoreProgress: (Double) -> Void
        var onOpenURL: (URL) -> Void

        var lastHTML: String = ""
        var lastRestoreRevision: Int = -1
        var lastScrollToTopToken: Int = 0
        var lastReportedProgress: Double = 0
        var pendingRestoreProgress: Double?
        var shouldNotifyRestore: Bool = false
        var didFinishInitialLoad: Bool = false

        init(
            onProgressChange: @escaping (Double, Bool) -> Void,
            onDidRestoreProgress: @escaping (Double) -> Void,
            onOpenURL: @escaping (URL) -> Void
        ) {
            self.onProgressChange = onProgressChange
            self.onDidRestoreProgress = onDidRestoreProgress
            self.onOpenURL = onOpenURL
        }

        func evaluateRestore(on webView: WKWebView, target: Double, notify: Bool) {
            let normalized = ReadProgressPolicy.normalize(target)
            guard normalized > 0 else { return }
            lastReportedProgress = normalized
            let notifyLiteral = notify ? "true" : "false"
            webView.evaluateJavaScript(
                "window.__fwRestoreProgress && window.__fwRestoreProgress(\(normalized), \(notifyLiteral));",
                completionHandler: nil
            )
            pendingRestoreProgress = nil
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            didFinishInitialLoad = true
            if let target = pendingRestoreProgress, target > 0 {
                evaluateRestore(on: webView, target: target, notify: shouldNotifyRestore)
            }
        }

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard message.name == ReaderWebView.handlerName,
                  let body = message.body as? [String: Any],
                  let type = body["type"] as? String
            else { return }
            let rawProgress = (body["progress"] as? NSNumber)?.doubleValue ?? 0
            let progress = ReadProgressPolicy.normalize(rawProgress)
            if type == "restored" {
                lastReportedProgress = progress
                DispatchQueue.main.async {
                    self.onDidRestoreProgress(progress)
                }
            } else if type == "scroll" {
                let immediate = (body["immediate"] as? Bool) ?? false
                if immediate || abs(progress - lastReportedProgress) >= 0.001 || (progress == 0 && lastReportedProgress != 0) {
                    lastReportedProgress = progress
                    DispatchQueue.main.async {
                        self.onProgressChange(progress, immediate)
                    }
                }
            }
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
#endif
