import SwiftData
import SwiftUI

struct ArticleDetailView: View {
    enum Mode: String, CaseIterable, Identifiable {
        case original = "原文"
        case fullText = "全文"
        case aiSummary = "AI 摘要"
        var id: String { rawValue }
    }

    let article: CachedArticle
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine
    var commands: ReaderCommandsState? = nil

    @Environment(\.scenePhase) private var scenePhase

    @State private var mode: Mode = .original
    @State private var fontSize: Double = AppPreferences.readerFontSize
    @State private var isLoadingDetail = false
    @State private var isLoadingFullText = false
    @State private var isSummarizing = false
    @State private var actionError: String?
    @State private var browserURL: IdentifiableURL?
    @State private var scrollProgress: Double = 0
    @State private var restoreTarget: Double = 0
    @State private var restoreRevision: Int = 0
    @State private var scrollToTopToken: Int = 0
    @State private var resumedPercent: Int?
    @State private var hasUserScrolled = false
    @State private var hasInitializedProgress = false
    @State private var dirtyProgress: Double?
    @State private var saveTask: Task<Void, Never>?
    @State private var resumeBannerTask: Task<Void, Never>?

    private var speechPlayer: SpeechPlayer { .shared }
    private var isSpeakingThisArticle: Bool {
        speechPlayer.isPlaying && speechPlayer.currentArticleId == article.id
    }

    private var metaLine: String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "zh_CN")
        df.dateStyle = .medium
        df.timeStyle = .short
        let parts = [article.feedTitle, article.author, df.string(from: article.sortDate)]
            .compactMap { $0?.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        return parts.joined(separator: " · ")
    }

    private var activeHTML: String {
        let rawBody: String
        switch mode {
        case .original:
            rawBody = article.contentHtml ?? article.summary.map { "<p>\(ReaderHTMLBuilder.escapeHTML($0))</p>" } ?? "<p>暂无正文内容</p>"
        case .fullText:
            rawBody = article.fullContentHtml ?? "<p>尚未抓取全文，点击下方按钮获取。</p>"
        case .aiSummary:
            rawBody = article.aiSummary.map { "<p>\(ReaderHTMLBuilder.escapeHTML($0))</p>" } ?? ""
        }
        return ReaderHTMLBuilder.build(
            title: article.title,
            meta: metaLine,
            bodyHTML: rawBody,
            fontSize: fontSize
        )
    }

    var body: some View {
        VStack(spacing: 0) {
            Picker("阅读模式", selection: $mode) {
                ForEach(Mode.allCases) { item in
                    Text(item.rawValue).tag(item)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)

            if mode != .aiSummary {
                GeometryReader { proxy in
                    ZStack(alignment: .leading) {
                        Rectangle()
                            .fill(Color.secondary.opacity(0.15))
                        Rectangle()
                            .fill(Color.accentColor)
                            .frame(width: max(0, min(proxy.size.width, proxy.size.width * scrollProgress)))
                            .animation(.easeOut(duration: 0.12), value: scrollProgress)
                    }
                }
                .frame(height: 2.5)
                .accessibilityLabel("阅读进度")
                .accessibilityValue("\(Int((ReadProgressPolicy.normalize(scrollProgress) * 100).rounded()))%")
            }

            if let actionError {
                Text(actionError)
                    .font(.caption)
                    .foregroundStyle(.red)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 6)
            }

            if isSpeakingThisArticle {
                HStack(spacing: 12) {
                    Image(systemName: "waveform")
                        .foregroundStyle(Color.accentColor)
                    Text(speechPlayer.isPaused ? "已暂停朗读" : "正在朗读…")
                        .font(.caption.weight(.medium))
                    Spacer()
                    Button("\(String(format: "%.2g", speechPlayer.rateMultiplier))x") {
                        speechPlayer.cycleRate()
                    }
                    .font(.caption.monospacedDigit())
                    .buttonStyle(.bordered)
                    .controlSize(.mini)
                    Button {
                        speechPlayer.togglePause()
                    } label: {
                        Image(systemName: speechPlayer.isPaused ? "play.fill" : "pause.fill")
                    }
                    Button {
                        speechPlayer.stop()
                    } label: {
                        Image(systemName: "stop.fill")
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .background(Color.fwSecondaryBackground)
            }

            if mode == .fullText && article.fullContentHtml == nil {
                VStack(spacing: 14) {
                    Spacer()
                    if isLoadingFullText {
                        ProgressView("正在提取全文…")
                    } else {
                        Image(systemName: "doc.plaintext")
                            .font(.largeTitle)
                            .foregroundStyle(.secondary)
                        Text("尚未提取原文全文")
                            .foregroundStyle(.secondary)
                        Button("抓取 Readability 全文") {
                            Task { await loadFullText() }
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    Spacer()
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if mode == .aiSummary {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        if let importance = article.importance {
                            HStack(spacing: 6) {
                                Text("重要度")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                Text(importance == "high" ? "高" : importance == "med" ? "中" : "低")
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 2)
                                    .background(
                                        (importance == "high" ? Color.red : importance == "med" ? Color.orange : Color.gray).opacity(0.14),
                                        in: Capsule()
                                    )
                            }
                        }

                        if let ai = article.aiSummary, !ai.isEmpty {
                            Text(ai)
                                .font(.system(size: fontSize))
                                .lineSpacing(6)
                                .textSelection(.enabled)
                        } else if isSummarizing {
                            ProgressView("正在生成 AI 摘要…")
                        } else {
                            VStack(spacing: 12) {
                                Image(systemName: "sparkles")
                                    .font(.largeTitle)
                                    .foregroundStyle(Color.accentColor)
                                Text("还没有 AI 摘要")
                                    .foregroundStyle(.secondary)
                                Button("生成 AI 摘要") {
                                    Task { await runSummarize() }
                                }
                                .buttonStyle(.borderedProminent)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.top, 40)
                        }
                    }
                    .padding(20)
                }
            } else {
                ZStack(alignment: .bottom) {
                    if mode == .original && article.contentHtml == nil && isLoadingDetail {
                        ProgressView("加载正文中…")
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        ReaderWebView(
                            html: activeHTML,
                            baseURL: article.url.flatMap(URL.init(string:)),
                            restoreProgress: restoreTarget,
                            restoreRevision: restoreRevision,
                            scrollToTopToken: scrollToTopToken,
                            onProgressChange: handleProgressChange,
                            onDidRestoreProgress: handleDidRestoreProgress,
                            onOpenURL: { tapped in
                                browserURL = IdentifiableURL(url: tapped)
                            }
                        )
                    }

                    if let percent = resumedPercent {
                        HStack(spacing: 10) {
                            Text("已恢复上次进度 \(percent)%")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .monospacedDigit()
                            Divider()
                                .frame(height: 12)
                            Button("从头阅读") {
                                restartFromTop()
                            }
                            .font(.caption.weight(.semibold))
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(.ultraThinMaterial, in: Capsule())
                        .overlay(
                            Capsule()
                                .stroke(Color.primary.opacity(0.08), lineWidth: 0.5)
                        )
                        .shadow(color: .black.opacity(0.12), radius: 8, y: 3)
                        .padding(.bottom, 18)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                    }
                }
            }
        }
        .navigationTitle(article.feedTitle ?? "文章")
        .fwInlineNavigationTitle()
        .toolbar {
            ToolbarItemGroup(placement: .fwTrailing) {
                Button {
                    toggleSpeech()
                } label: {
                    Image(systemName: isSpeakingThisArticle ? "speaker.wave.2.fill" : "speaker.wave.2")
                        .foregroundStyle(isSpeakingThisArticle ? Color.accentColor : Color.primary)
                }
                .accessibilityLabel(isSpeakingThisArticle ? "停止朗读" : "朗读正文或摘要")
                Button {
                    syncEngine.updateArticleState(article, isStarred: !article.isStarred)
                } label: {
                    Image(systemName: article.isStarred ? "star.fill" : "star")
                        .foregroundStyle(article.isStarred ? .orange : .primary)
                }
                Menu {
                    Button {
                        syncEngine.updateArticleState(article, isRead: !article.isRead)
                    } label: {
                        Label(article.isRead ? "标为未读" : "标为已读", systemImage: article.isRead ? "envelope.badge" : "envelope.open")
                    }
                    Button {
                        fontSize = min(28, fontSize + 2)
                        AppPreferences.readerFontSize = fontSize
                    } label: {
                        Label("增大字号 (A+)", systemImage: "textformat.size.larger")
                    }
                    Button {
                        fontSize = max(13, fontSize - 2)
                        AppPreferences.readerFontSize = fontSize
                    } label: {
                        Label("减小字号 (A-)", systemImage: "textformat.size.smaller")
                    }
                    if let raw = article.url, let url = URL(string: raw) {
                        Button {
                            browserURL = IdentifiableURL(url: url)
                        } label: {
                            Label("打开原网页", systemImage: "safari")
                        }
                        Button {
                            PlatformClipboard.copy(raw)
                        } label: {
                            Label("复制链接", systemImage: "doc.on.doc")
                        }
                        ShareLink(item: url) {
                            Label("分享链接", systemImage: "square.and.arrow.up")
                        }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
        .fwWebBrowserSheet(item: $browserURL)
        .onAppear {
            guard !hasInitializedProgress else { return }
            hasInitializedProgress = true
            let resume = ReadProgressPolicy.resumeProgress(from: article.readProgress)
            restoreTarget = resume
            scrollProgress = resume
            restoreRevision = 1
            wireCommands()
        }
        .onDisappear {
            resumeBannerTask?.cancel()
            resumeBannerTask = nil
            flushDirtyProgress()
            commands?.clearDetailCallbacks()
        }
        .onChange(of: scenePhase) { _, newPhase in
            if newPhase != .active {
                flushDirtyProgress()
            }
        }
        .task {
            if !article.isRead {
                syncEngine.updateArticleState(article, isRead: true)
            }
            await loadDetail()
        }
    }

    private func wireCommands() {
        guard let commands else { return }
        commands.hasSelectedArticle = true
        commands.onToggleRead = {
            syncEngine.updateArticleState(article, isRead: !article.isRead)
        }
        commands.onToggleStar = {
            syncEngine.updateArticleState(article, isStarred: !article.isStarred)
        }
        commands.onOpenOriginal = {
            if let raw = article.url, let url = URL(string: raw) {
                browserURL = IdentifiableURL(url: url)
            }
        }
        commands.onToggleFullText = {
            if mode == .fullText {
                mode = .original
            } else {
                mode = .fullText
                if article.fullContentHtml == nil {
                    Task { await loadFullText() }
                }
            }
        }
        commands.onIncreaseFontSize = {
            fontSize = min(28, fontSize + 2)
            AppPreferences.readerFontSize = fontSize
        }
        commands.onDecreaseFontSize = {
            fontSize = max(13, fontSize - 2)
            AppPreferences.readerFontSize = fontSize
        }
    }

    private func handleProgressChange(_ progress: Double, immediate: Bool) {
        let normalized = ReadProgressPolicy.normalize(progress)
        hasUserScrolled = true
        scrollProgress = normalized
        if immediate {
            saveTask?.cancel()
            saveTask = nil
            dirtyProgress = nil
            syncEngine.updateArticleState(article, readProgress: normalized)
            return
        }
        dirtyProgress = normalized
        saveTask?.cancel()
        saveTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 900_000_000)
            guard !Task.isCancelled else { return }
            flushDirtyProgress()
        }
    }

    private func handleDidRestoreProgress(_ progress: Double) {
        guard let percent = ReadProgressPolicy.inProgressPercent(from: progress) else { return }
        withAnimation(.easeOut(duration: 0.2)) {
            resumedPercent = percent
        }
        resumeBannerTask?.cancel()
        resumeBannerTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.2)) {
                resumedPercent = nil
            }
        }
    }

    private func restartFromTop() {
        resumeBannerTask?.cancel()
        resumeBannerTask = nil
        saveTask?.cancel()
        saveTask = nil
        dirtyProgress = nil
        hasUserScrolled = true
        withAnimation(.easeOut(duration: 0.2)) {
            resumedPercent = nil
        }
        restoreTarget = 0
        scrollProgress = 0
        scrollToTopToken += 1
        syncEngine.updateArticleState(article, readProgress: 0)
    }

    private func flushDirtyProgress() {
        saveTask?.cancel()
        saveTask = nil
        guard let pending = dirtyProgress else { return }
        dirtyProgress = nil
        let normalized = ReadProgressPolicy.normalize(pending)
        if abs(normalized - ReadProgressPolicy.normalize(article.readProgress)) < 0.005 {
            return
        }
        syncEngine.updateArticleState(article, readProgress: normalized)
    }

    private func loadDetail() async {
        isLoadingDetail = true
        defer { isLoadingDetail = false }
        do {
            let detail = try await apiClient.fetchArticleDetail(id: article.id)
            if article.contentHtml != detail.contentHtml {
                article.contentHtml = detail.contentHtml
            }
            if let full = detail.fullContentHtml {
                article.fullContentHtml = full
            }
            if let ai = detail.aiSummary {
                article.aiSummary = ai
            }
            if let imp = detail.importance {
                article.importance = imp
            }
            article.fullContentStatus = detail.fullContentStatus
            article.contentCachedAt = Date()
            if !syncEngine.hasPendingMutation(for: article.id), !hasUserScrolled {
                article.readProgress = detail.readProgress
                let remoteResume = ReadProgressPolicy.resumeProgress(from: detail.readProgress)
                if abs(remoteResume - restoreTarget) >= 0.01 {
                    restoreTarget = remoteResume
                    scrollProgress = remoteResume
                    restoreRevision += 1
                }
            }
        } catch {
            if article.contentHtml == nil {
                actionError = error.localizedDescription
            }
        }
    }

    private func loadFullText() async {
        isLoadingFullText = true
        actionError = nil
        defer { isLoadingFullText = false }
        do {
            let res = try await apiClient.fetchFullText(id: article.id)
            if let html = res.resolvedHtml {
                article.fullContentHtml = html
                article.fullContentStatus = res.status
            } else {
                actionError = res.error ?? "全文提取失败"
            }
        } catch {
            actionError = error.localizedDescription
        }
    }

    private func toggleSpeech() {
        if isSpeakingThisArticle {
            speechPlayer.stop()
            return
        }
        let text: String
        switch mode {
        case .aiSummary:
            text = article.aiSummary ?? article.summary ?? article.contentHtml ?? ""
        case .fullText:
            text = article.fullContentHtml ?? article.contentHtml ?? article.summary ?? ""
        case .original:
            text = article.contentHtml ?? article.aiSummary ?? article.summary ?? ""
        }
        speechPlayer.play(articleId: article.id, title: article.title, text: text)
    }

    private func runSummarize() async {
        isSummarizing = true
        actionError = nil
        defer { isSummarizing = false }
        do {
            let res = try await apiClient.summarizeArticle(id: article.id)
            if let summary = res.summary {
                article.aiSummary = summary
                if let imp = res.importance { article.importance = imp }
            } else if res.skipped == "too-short" {
                actionError = "文章正文太短，跳过摘要"
            }
        } catch {
            actionError = error.localizedDescription
        }
    }
}

/// Loads an article by ID from local SwiftData cache or fetches it directly from the backend
/// (used for deep links from widgets/push notifications and AI chat citations).
struct RemoteArticleDetailView: View {
    let articleId: String
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine

    @Environment(\.modelContext) private var modelContext
    @State private var resolvedArticle: CachedArticle?
    @State private var isLoading = true
    @State private var errorMessage: String?

    var body: some View {
        Group {
            if let article = resolvedArticle {
                ArticleDetailView(article: article, apiClient: apiClient, syncEngine: syncEngine)
            } else if isLoading {
                ProgressView("加载文章中…")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ContentUnavailableView(
                    "无法打开文章",
                    systemImage: "exclamationmark.triangle",
                    description: Text(errorMessage ?? "文章可能已被删除")
                )
            }
        }
        .task(id: articleId) {
            await resolve()
        }
    }

    private func resolve() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        let targetId = articleId
        let descriptor = FetchDescriptor<CachedArticle>(predicate: #Predicate { $0.id == targetId })
        if let local = try? modelContext.fetch(descriptor).first {
            resolvedArticle = local
            return
        }

        do {
            let detail = try await apiClient.fetchArticleDetail(id: articleId)
            let dto = MobileArticleDTO(
                seq: 0,
                id: detail.id,
                feedId: detail.feedId,
                feedTitle: detail.feedTitle,
                url: detail.url,
                title: detail.title,
                author: detail.author,
                summary: detail.summary,
                aiSummary: detail.aiSummary,
                importance: detail.importance,
                imageUrl: detail.imageUrl,
                signedImageUrl: detail.signedImageUrl,
                view: detail.view,
                publishedAt: detail.publishedAt,
                createdAt: detail.createdAt,
                fullContentStatus: detail.fullContentStatus,
                isRead: detail.isRead,
                isStarred: detail.isStarred,
                readProgress: detail.readProgress
            )
            let model = CachedArticle(from: dto)
            model.contentHtml = detail.contentHtml
            model.fullContentHtml = detail.fullContentHtml
            model.contentCachedAt = Date()
            modelContext.insert(model)
            try? modelContext.save()
            resolvedArticle = model
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
