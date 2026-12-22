import Observation
import WebKit
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Owns the one web view that every article is shown in, along with its loading and scroll state.
@MainActor
@Observable
final class ArticleReader: NSObject {
    private static let handlerName = "feedwiseProgress"
    /// Signed image links in cached content stay valid for a week.
    private static let contentLifetime: TimeInterval = 24 * 3600

    private(set) var article: CachedArticle?
    private(set) var showsFullText = false
    private(set) var isLoading = false
    private(set) var isLoadingFullText = false
    private(set) var isSummarizing = false
    private(set) var progress: Double = 0
    private(set) var resumedPercent: Int?
    private(set) var errorMessage: String?
    /// A passing remark that clears itself.
    private(set) var notice: String?
    #if os(iOS)
    /// A tapped link, for the view to show in the in-app browser.
    var linkToOpen: IdentifiableURL?
    #endif

    var style = AppPreferences.readerStyle {
        didSet {
            guard style != oldValue else { return }
            AppPreferences.readerStyle = style
            applyStyle()
        }
    }

    /// Created on first use: the reader itself is made before the app has finished launching, and
    /// on iOS a web view from that early crashes on the first touch.
    @ObservationIgnored private(set) lazy var webView = makeWebView()
    private let apiClient: APIClient
    private let syncEngine: SyncEngine
    @ObservationIgnored private var baseURL: URL?
    @ObservationIgnored private var navigation: WKNavigation?
    @ObservationIgnored private var pendingRestore: (progress: Double, notify: Bool)?
    @ObservationIgnored private var hasScrolled = false
    @ObservationIgnored private var unsavedProgress: Double?
    @ObservationIgnored private var saveTask: Task<Void, Never>?
    @ObservationIgnored private var bannerTask: Task<Void, Never>?
    @ObservationIgnored private var prefetching: Set<String> = []

    init(apiClient: APIClient, syncEngine: SyncEngine) {
        self.apiClient = apiClient
        self.syncEngine = syncEngine
        super.init()
    }

    private func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        #if os(iOS)
        configuration.allowsInlineMediaPlayback = true
        #endif
        configuration.userContentController.addUserScript(
            WKUserScript(source: Self.script, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        )
        configuration.userContentController.add(self, name: Self.handlerName)
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        #if os(macOS)
        webView.allowsMagnification = true
        webView.setValue(false, forKey: "drawsBackground")
        #else
        webView.isOpaque = false
        webView.backgroundColor = .clear
        #endif
        return webView
    }

    // MARK: - Opening

    func open(_ newArticle: CachedArticle) {
        if !newArticle.isRead {
            syncEngine.updateArticleState(newArticle, isRead: true)
        }
        guard newArticle.id != article?.id else {
            // Opened again after its body failed to load.
            if !isLoading { loadContentIfNeeded(of: newArticle) }
            return
        }
        flushProgress()
        reset()
        article = newArticle
        let resume = ReadProgressPolicy.resumeProgress(from: newArticle.readProgress)
        progress = resume
        render(restoring: resume, notify: true)
        loadContentIfNeeded(of: newArticle)
    }

    private func loadContentIfNeeded(of target: CachedArticle) {
        guard needsContent(target) else { return }
        isLoading = target.contentHtml == nil
        errorMessage = nil
        Task { await loadContent(of: target) }
    }

    func close() {
        flushProgress()
        reset()
        article = nil
        webView.loadHTMLString("", baseURL: nil)
    }

    /// Fetch the body ahead of time so that moving on to it is instant.
    func prefetch(_ next: CachedArticle) {
        guard needsContent(next), prefetching.insert(next.id).inserted else { return }
        let id = next.id
        Task {
            defer { prefetching.remove(id) }
            guard let detail = try? await apiClient.fetchArticleDetail(id: id), article?.id != id else { return }
            try? await syncEngine.article(id: id).apply(detail)
        }
    }

    private func reset() {
        saveTask?.cancel()
        bannerTask?.cancel()
        showsFullText = false
        isLoading = false
        isLoadingFullText = false
        isSummarizing = false
        progress = 0
        resumedPercent = nil
        notice = nil
        errorMessage = nil
        pendingRestore = nil
        hasScrolled = false
        #if os(macOS)
        webView.magnification = 1
        #endif
    }

    private func needsContent(_ article: CachedArticle) -> Bool {
        guard article.contentHtml != nil, let cachedAt = article.contentCachedAt else { return true }
        return Date().timeIntervalSince(cachedAt) > Self.contentLifetime
    }

    private func loadContent(of target: CachedArticle) async {
        let id = target.id
        do {
            let detail = try await apiClient.fetchArticleDetail(id: id)
            guard article?.id == id else { return }
            target.apply(detail)
            isLoading = false
            if hasScrolled {
                render(restoring: progress, notify: false)
            } else {
                // Another device may have read further since the last sync.
                if !syncEngine.hasPendingMutation(for: id) { target.readProgress = detail.readProgress }
                let resume = ReadProgressPolicy.resumeProgress(from: target.readProgress)
                progress = resume
                render(restoring: resume, notify: true)
            }
        } catch {
            guard article?.id == id else { return }
            isLoading = false
            if target.contentHtml == nil { errorMessage = "正文加载失败：\(error.localizedDescription)" }
        }
    }

    // MARK: - Rendering

    private func render(restoring target: Double, notify: Bool) {
        guard let article else { return }
        let body: String
        if showsFullText, let full = article.fullContentHtml {
            body = full
        } else if let html = article.contentHtml, !html.isEmpty {
            body = html
        } else {
            body = article.summary.map { "<p>\(ReaderHTMLBuilder.escapeHTML($0))</p>" }
                ?? (isLoading ? "" : "<p>暂无正文内容</p>")
        }
        let published = article.sortDate.formatted(
            .dateTime.year().month().day().hour().minute().locale(Locale(identifier: "zh_CN"))
        )
        let meta = [article.feedTitle, article.author, published]
            .compactMap { $0?.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
        let html = ReaderHTMLBuilder.build(
            title: article.title,
            meta: meta,
            bodyHTML: body,
            style: style,
            aiSummary: article.aiSummary,
            articleId: article.id
        )
        pendingRestore = target > 0 ? (target, notify) : nil
        baseURL = article.url.flatMap(URL.init(string:))
        navigation = webView.loadHTMLString(html, baseURL: baseURL)
    }

    private func applyStyle() {
        let assignments = style.cssVariables.map { variable in
            let value = variable.value.replacingOccurrences(of: "'", with: "\\'")
            return "document.documentElement.style.setProperty('\(variable.name)', '\(value)');"
        }
        webView.evaluateJavaScript(assignments.joined(), completionHandler: nil)
    }

    func changeFontSize(by delta: Double) {
        let sizes = ReaderStyle.fontSizes
        style.fontSize = min(sizes.upperBound, max(sizes.lowerBound, style.fontSize + delta))
    }

    // MARK: - Actions

    func toggleFullText() async {
        guard let article, !isLoadingFullText else { return }
        let id = article.id
        if !showsFullText, article.fullContentHtml == nil {
            isLoadingFullText = true
            errorMessage = nil
            do {
                let result = try await apiClient.fetchFullText(id: id)
                guard self.article?.id == id else { return }
                isLoadingFullText = false
                guard let html = result.resolvedHtml else {
                    errorMessage = result.error ?? "没有提取到全文"
                    return
                }
                article.fullContentHtml = html
                article.fullContentStatus = result.status
            } catch {
                guard self.article?.id == id else { return }
                isLoadingFullText = false
                errorMessage = "全文提取失败：\(error.localizedDescription)"
                return
            }
        }
        showsFullText.toggle()
        progress = 0
        render(restoring: 0, notify: false)
    }

    func summarize() async {
        guard let article, article.aiSummary == nil, !isSummarizing else { return }
        let id = article.id
        isSummarizing = true
        errorMessage = nil
        defer { if self.article?.id == id { isSummarizing = false } }
        do {
            let result = try await apiClient.summarizeArticle(id: id)
            guard let summary = result.summary else {
                if self.article?.id == id { errorMessage = result.skipped == "too-short" ? "文章太短，不需要摘要" : "没有生成摘要" }
                return
            }
            // The reader may have moved on, or the cache been cleared, while this was generated.
            let target = try await syncEngine.article(id: id)
            target.aiSummary = summary
            if let importance = result.importance { target.importance = importance }
            // The summary sits above the text, so show it from the top.
            if self.article?.id == id { render(restoring: 0, notify: false) }
        } catch {
            if self.article?.id == id { errorMessage = "摘要生成失败：\(error.localizedDescription)" }
        }
    }

    func toggleSpeech() {
        guard let article else { return }
        let player = SpeechPlayer.shared
        if player.isPlaying, player.currentArticleId == article.id {
            player.stop()
        } else {
            let text = (showsFullText ? article.fullContentHtml : nil) ?? article.contentHtml ?? article.summary ?? ""
            player.play(articleId: article.id, title: article.title, text: text)
        }
    }

    func dismissError() { errorMessage = nil }

    // MARK: - Scrolling

    /// Returns false when there is nothing left to scroll in that direction.
    func scrollPage(forward: Bool) async -> Bool {
        if isLoading { return true }
        let result = try? await webView.evaluateJavaScript("window.__fwPage ? window.__fwPage(\(forward ? 1 : -1)) : true")
        return result as? Bool ?? false
    }

    func restartFromTop() {
        guard let article else { return }
        resumedPercent = nil
        saveTask?.cancel()
        unsavedProgress = nil
        progress = 0
        webView.evaluateJavaScript("window.__fwScrollToTop && window.__fwScrollToTop()", completionHandler: nil)
        syncEngine.updateArticleState(article, readProgress: 0)
    }

    func flushProgress() {
        saveTask?.cancel()
        guard let value = unsavedProgress, let article else { return }
        unsavedProgress = nil
        guard abs(value - ReadProgressPolicy.normalize(article.readProgress)) >= 0.005 else { return }
        syncEngine.updateArticleState(article, readProgress: value)
    }

    private func didScroll(to value: Double) {
        hasScrolled = true
        progress = value
        unsavedProgress = value
        saveTask?.cancel()
        saveTask = Task {
            try? await Task.sleep(for: .milliseconds(900))
            if !Task.isCancelled { flushProgress() }
        }
    }

    private func didRestore(to value: Double) {
        guard let percent = ReadProgressPolicy.inProgressPercent(from: value) else { return }
        resumedPercent = percent
        clearBannersLater()
    }

    func announce(_ text: String) {
        notice = text
        clearBannersLater()
    }

    private func clearBannersLater() {
        bannerTask?.cancel()
        bannerTask = Task {
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled else { return }
            resumedPercent = nil
            notice = nil
        }
    }

    private static let script = """
    (() => {
      const post = (type, progress) =>
        window.webkit.messageHandlers.feedwiseProgress.postMessage({
          type, progress, article: document.documentElement.dataset.article || ""
        });
      const limit = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

      let restoring = false;
      let observer = null;
      let frame = null;
      const stopRestoring = () => {
        observer?.disconnect();
        observer = null;
      };
      for (const event of ["wheel", "pointerdown", "keydown"])
        window.addEventListener(event, stopRestoring, { passive: true });

      window.addEventListener("scroll", () => {
        if (restoring || frame !== null) return;
        frame = requestAnimationFrame(() => {
          frame = null;
          const max = limit();
          post("scroll", max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
        });
      }, { passive: true });

      // Images keep growing the page after load, so hold the position until it settles or the user moves.
      window.__fwRestore = (target, notify) => {
        stopRestoring();
        const apply = () => {
          restoring = true;
          window.scrollTo({ top: Math.round(target * limit()), behavior: "instant" });
          requestAnimationFrame(() => { restoring = false; });
        };
        apply();
        observer = new ResizeObserver(apply);
        observer.observe(document.body);
        setTimeout(stopRestoring, 2500);
        if (notify && limit() > 0) post("restored", target);
      };

      window.__fwScrollToTop = () => {
        stopRestoring();
        window.scrollTo({ top: 0, behavior: "smooth" });
      };

      let target = null;
      let settle = null;
      window.__fwPage = (direction) => {
        stopRestoring();
        const from = target ?? window.scrollY;
        const max = limit();
        if (direction > 0 ? from >= max - 4 : from <= 4) return false;
        target = Math.min(max, Math.max(0, from + direction * window.innerHeight * 0.88));
        window.scrollTo({ top: target, behavior: "smooth" });
        clearTimeout(settle);
        settle = setTimeout(() => { target = null; }, 500);
        return true;
      };
    })();
    """
}

extension ArticleReader: WKNavigationDelegate, WKScriptMessageHandler {
    func webView(_ webView: WKWebView, didFinish finished: WKNavigation!) {
        guard finished === navigation, let restore = pendingRestore else { return }
        pendingRestore = nil
        webView.evaluateJavaScript("window.__fwRestore(\(restore.progress), \(restore.notify))", completionHandler: nil)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        render(restoring: progress, notify: false)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let article, body["article"] as? String == article.id
        else { return }
        let value = ReadProgressPolicy.normalize((body["progress"] as? NSNumber)?.doubleValue)
        switch body["type"] as? String {
        case "scroll": didScroll(to: value)
        case "restored": didRestore(to: value)
        default: break
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        switch action.navigationType {
        case .linkActivated:
            guard let url = action.request.url, !isInPageLink(url) else { return decisionHandler(.allow) }
            #if os(macOS)
            if ["http", "https", "mailto"].contains(url.scheme?.lowercased()) {
                let configuration = NSWorkspace.OpenConfiguration()
                configuration.activates = !action.modifierFlags.contains(.command)
                NSWorkspace.shared.open(url, configuration: configuration)
            }
            #else
            switch url.scheme?.lowercased() {
            case "http", "https": linkToOpen = IdentifiableURL(url: url)
            case "mailto": UIApplication.shared.open(url)
            default: break
            }
            #endif
            decisionHandler(.cancel)
        case .reload, .backForward, .formSubmitted, .formResubmitted:
            // These would replace the article with the live site.
            decisionHandler(.cancel)
        default:
            decisionHandler(.allow)
        }
    }

    private func isInPageLink(_ url: URL) -> Bool {
        guard url.fragment != nil, let baseURL else { return false }
        func withoutFragment(_ url: URL) -> URL? {
            var parts = URLComponents(url: url, resolvingAgainstBaseURL: true)
            parts?.fragment = nil
            return parts?.url
        }
        return withoutFragment(url) == withoutFragment(baseURL)
    }
}
