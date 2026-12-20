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

    @State private var mode: Mode = .original
    @State private var fontSize: Double = AppPreferences.readerFontSize
    @State private var isLoadingDetail = false
    @State private var isLoadingFullText = false
    @State private var isSummarizing = false
    @State private var actionError: String?
    @State private var browserURL: IdentifiableURL?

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

            if let actionError {
                Text(actionError)
                    .font(.caption)
                    .foregroundStyle(.red)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 6)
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
                ZStack {
                    ReaderWebView(
                        html: activeHTML,
                        baseURL: article.url.flatMap(URL.init(string:))
                    ) { tapped in
                        browserURL = IdentifiableURL(url: tapped)
                    }
                    if isLoadingDetail && article.contentHtml == nil {
                        ProgressView("加载正文中…")
                    }
                }
            }
        }
        .navigationTitle(article.feedTitle ?? "文章")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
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
                        ShareLink(item: url) {
                            Label("分享链接", systemImage: "square.and.arrow.up")
                        }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
        .sheet(item: $browserURL) { item in
            SafariView(url: item.url)
                .ignoresSafeArea()
        }
        .task {
            if !article.isRead {
                syncEngine.updateArticleState(article, isRead: true)
            }
            await loadDetail()
        }
    }

    private func loadDetail() async {
        isLoadingDetail = true
        defer { isLoadingDetail = false }
        do {
            let detail = try await apiClient.fetchArticleDetail(id: article.id)
            article.contentHtml = detail.contentHtml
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
