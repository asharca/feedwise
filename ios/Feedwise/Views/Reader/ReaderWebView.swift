import SwiftUI
import WebKit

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
