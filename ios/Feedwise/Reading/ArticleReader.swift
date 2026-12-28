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
    private(set) var highlightDraft: HighlightDraft?
    private(set) var selectionTooLong = false
    private(set) var isSavingHighlight = false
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
    @ObservationIgnored private var hasLocalProgress = false
    @ObservationIgnored private var unsavedProgress: Double?
    @ObservationIgnored private var saveTask: Task<Void, Never>?
    @ObservationIgnored private var bannerTask: Task<Void, Never>?
    @ObservationIgnored private var prefetching: Set<String> = []
    @ObservationIgnored private var highlights: [HighlightDTO] = []
    @ObservationIgnored private var pendingHighlight: HighlightDTO?
    @ObservationIgnored private var highlightScriptReady = false
    @ObservationIgnored private var highlightFetch: Task<Void, Never>?
    @ObservationIgnored private var highlightSave: Task<Void, Never>?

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
            WKUserScript(source: Self.script + ReaderHighlights.script, injectionTime: .atDocumentEnd,
                         forMainFrameOnly: true, in: .defaultClient)
        )
        configuration.userContentController.add(self, contentWorld: .defaultClient, name: Self.handlerName)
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
            fetchHighlights()
            return
        }
        flushProgress()
        reset()
        article = newArticle
        let resume = ReadProgressPolicy.resumeProgress(from: newArticle.readProgress)
        progress = resume
        render(restoring: resume, notify: true)
        loadContentIfNeeded(of: newArticle)
        fetchHighlights()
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
        highlightFetch?.cancel()
        highlights = []
        pendingHighlight = nil
        highlightDraft = nil
        selectionTooLong = false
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
        hasLocalProgress = false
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
            if hasLocalProgress {
                render(restoring: target.isFinished ? 0 : progress, notify: false)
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
            if !highlights.isEmpty || pendingHighlight != nil { drawHighlights() }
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
        highlightDraft = nil
        selectionTooLong = false
        highlightScriptReady = false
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

    // MARK: - Highlights

    private func fetchHighlights() {
        guard let id = article?.id else { return }
        highlightFetch?.cancel()
        highlightFetch = Task {
            defer { if !Task.isCancelled { highlightFetch = nil } }
            // A failed refresh must not hide a cached article or discard marks already on screen.
            guard !Task.isCancelled, let page = try? await apiClient.fetchHighlights(articleId: id),
                  !Task.isCancelled, page.items != highlights else { return }
            highlights = page.items
            drawHighlights()
        }
    }

    func saveHighlight(_ draft: HighlightDraft) {
        guard draft.articleId == article?.id, !isSavingHighlight else { return }
        isSavingHighlight = true
        highlightSave = Task {
            guard !Task.isCancelled else { return }
            defer { if !Task.isCancelled { isSavingHighlight = false } }
            do {
                let saved = try await apiClient.saveHighlight(draft)
                guard !Task.isCancelled, article?.id == saved.articleId else { return }
                if !highlights.contains(where: { $0.id == saved.id }) { highlights.append(saved) }
                drawHighlights(clearSelection: highlightDraft == draft)
                announce("已收藏片段")
                // Replace only a fetch that could still return the pre-write state.
                if highlightFetch != nil { fetchHighlights() }
            } catch {
                if !Task.isCancelled, article?.id == draft.articleId {
                    errorMessage = "片段收藏失败：\(error.localizedDescription)"
                }
            }
        }
    }

    func endSession() {
        highlightSave?.cancel()
        isSavingHighlight = false
        if article != nil { close() }
    }

    func removeHighlight(_ item: HighlightDTO) {
        guard article?.id == item.articleId else { return }
        if pendingHighlight?.id == item.id { pendingHighlight = nil }
        highlights.removeAll { $0.id == item.id }
        drawHighlights()
        if highlightFetch != nil { fetchHighlights() }
    }

    func revealHighlight(_ item: HighlightDTO) {
        pendingHighlight = item
        resumedPercent = nil
        drawHighlights()
    }

    private func drawHighlights(clearSelection: Bool = false) {
        guard highlightScriptReady, !isLoading, let article else { return }
        // Wait for the final layout before jumping. Ordinary marks need not wait for images.
        if pendingHighlight != nil && navigation != nil { return }
        let focus = pendingHighlight
        pendingHighlight = nil
        if let focus, !highlights.contains(where: { $0.id == focus.id }) { highlights.append(focus) }
        let items: [[String: Any]] = highlights.map {
            ["id": $0.id, "text": $0.text, "start": $0.start, "prefix": $0.prefix, "suffix": $0.suffix]
        }
        webView.callAsyncJavaScript(
            "window.__fwHighlights(id, items, focus, clear)",
            arguments: ["id": article.id, "items": items, "focus": focus?.id ?? "", "clear": clearSelection],
            in: nil, in: .defaultClient, completionHandler: nil
        )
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
        let result = try? await webView.evaluateJavaScript(
            "window.__fwPage ? window.__fwPage(\(forward ? 1 : -1)) : true", in: nil, in: .defaultClient
        )
        return result as? Bool ?? false
    }

    func setFinished(_ target: CachedArticle, to finished: Bool) {
        let active = article?.id == target.id
        let partial = active ? (unsavedProgress ?? target.readProgress) : target.readProgress
        let value = finished ? 1.0 : (target.isFinished ? 0 : partial)
        if active {
            replaceProgress(with: value)
            // Stop image-driven restoration and any queued scroll report for the old position.
            webView.evaluateJavaScript("window.__fwMarkProgress?.(\(value == 0))",
                                       in: nil, in: .defaultClient, completionHandler: nil)
        }
        syncEngine.updateArticleState(target, isRead: finished, readProgress: value)
    }

    private func replaceProgress(with value: Double) {
        hasLocalProgress = true
        pendingRestore = nil
        resumedPercent = nil
        saveTask?.cancel()
        unsavedProgress = nil
        progress = value
    }

    func restartFromTop() {
        guard let article else { return }
        replaceProgress(with: 0)
        webView.evaluateJavaScript("window.__fwScrollToTop && window.__fwScrollToTop()",
                                   in: nil, in: .defaultClient, completionHandler: nil)
        syncEngine.updateArticleState(article, readProgress: 0)
    }

    func flushProgress() {
        saveTask?.cancel()
        guard let value = unsavedProgress, let article else { return }
        unsavedProgress = nil
        let saved = ReadProgressPolicy.normalize(article.readProgress)
        guard saved < ReadProgressPolicy.completeThreshold, abs(value - saved) >= 0.005 else { return }
        syncEngine.updateArticleState(article, readProgress: value)
    }

    func didScroll(to value: Double) {
        hasLocalProgress = true
        progress = value
        guard let article, !article.isFinished else { return }
        if value >= ReadProgressPolicy.completeThreshold {
            resumedPercent = nil
            unsavedProgress = 1
            flushProgress()
            return
        }
        unsavedProgress = value
        saveTask?.cancel()
        saveTask = Task {
            try? await Task.sleep(for: .milliseconds(900))
            if !Task.isCancelled { flushProgress() }
        }
    }

    private func didRestore(to value: Double) {
        guard !hasLocalProgress, let percent = ReadProgressPolicy.inProgressPercent(from: value) else { return }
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
      window.__fwStopRestoring = stopRestoring;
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

      window.__fwMarkProgress = (reset) => {
        stopRestoring();
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        if (reset) window.scrollTo({ top: 0, behavior: "instant" });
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
        guard finished === navigation else { return }
        navigation = nil
        if let restore = pendingRestore, pendingHighlight == nil {
            webView.evaluateJavaScript("window.__fwRestore(\(restore.progress), \(restore.notify))",
                                       in: nil, in: .defaultClient, completionHandler: nil)
        }
        pendingRestore = nil
        if pendingHighlight != nil { drawHighlights() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        render(restoring: progress, notify: false)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any],
              let article, body["article"] as? String == article.id
        else { return }
        let value = ReadProgressPolicy.normalize((body["progress"] as? NSNumber)?.doubleValue)
        switch body["type"] as? String {
        case "scroll": didScroll(to: value)
        case "restored": didRestore(to: value)
        case "ready":
            highlightScriptReady = true
            if !highlights.isEmpty || pendingHighlight != nil { drawHighlights() }
        case "selection":
            selectionTooLong = body["tooLong"] as? Bool == true
            if let text = body["text"] as? String, let start = body["start"] as? Int,
               let prefix = body["prefix"] as? String, let suffix = body["suffix"] as? String {
                highlightDraft = HighlightDraft(articleId: article.id, text: text, start: start, prefix: prefix, suffix: suffix)
            } else {
                highlightDraft = nil
            }
        case "unmatched": announce("当前正文未找到该片段，原文摘录仍在收藏中")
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
