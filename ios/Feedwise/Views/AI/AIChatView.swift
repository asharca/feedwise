import SwiftUI

struct AIChatMessageItem: Identifiable {
    let id = UUID()
    let role: String
    let content: String
    let articles: [AiChatCitedArticleDTO]
    let activities: [AiChatToolActivityDTO]
}

struct AIChatView: View {
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine
    /// Opens a cited article in place; without it the citation is shown in a sheet.
    var onOpenArticle: ((String) -> Void)? = nil

    @State private var messages: [AIChatMessageItem] = []
    @State private var draft: String = ""
    @State private var isSending = false
    @State private var errorMessage: String?
    @State private var selectedArticleId: IdentifiableString?

    private let starterPrompts = [
        "总结我今天最值得看的未读文章",
        "现在跨平台最火的话题有哪些？",
        "帮我搜索 GitHub Trending 相关的 RSSHub 路由",
        "最近有哪些关于 AI Agent 的订阅文章？",
    ]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 14) {
                            if messages.isEmpty {
                                welcomeCard
                            } else {
                                ForEach(messages) { msg in
                                    messageBubble(msg)
                                        .id(msg.id)
                                }
                            }
                            if isSending {
                                HStack(spacing: 8) {
                                    ProgressView()
                                        .controlSize(.small)
                                    Text("思考并调用工具中…")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .background(Color.fwSecondaryBackground, in: RoundedRectangle(cornerRadius: 12))
                                .id("loading")
                            }
                            if let errorMessage {
                                Text(errorMessage)
                                    .font(.caption)
                                    .foregroundStyle(.red)
                                    .padding(10)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(Color.red.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                            }
                        }
                        .padding(16)
                        .frame(maxWidth: 760)
                        .frame(maxWidth: .infinity)
                    }
                    .onChange(of: messages.count) { _, _ in
                        if let last = messages.last {
                            withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                        }
                    }
                }

                Divider()
                HStack(alignment: .bottom, spacing: 10) {
                    TextField("问问订阅内容、热榜或添加新订阅…", text: $draft, axis: .vertical)
                        .lineLimit(1...4)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(Color.fwSecondaryBackground, in: RoundedRectangle(cornerRadius: 18))
                        .submitLabel(.send)
                        .onSubmit {
                            Task { await send() }
                        }

                    Button {
                        Task { await send() }
                    } label: {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.system(size: 30))
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(Color.accentColor)
                    .disabled(isSending || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(maxWidth: 760)
                .frame(maxWidth: .infinity)
                .background(.bar)
            }
            .navigationTitle("AI 助手")
            .toolbar {
                if !messages.isEmpty {
                    ToolbarItem(placement: .fwTrailing) {
                        Button("清空") {
                            messages.removeAll()
                            errorMessage = nil
                        }
                    }
                }
            }
            #if os(iOS)
            .sheet(item: $selectedArticleId) { item in
                NavigationStack {
                    RemoteArticleDetailView(
                        articleId: item.value,
                        apiClient: apiClient,
                        syncEngine: syncEngine
                    )
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("关闭") { selectedArticleId = nil }
                        }
                    }
                }
            }
            #endif
        }
    }

    private var welcomeCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 10) {
                Image(systemName: "sparkles")
                    .font(.title2)
                    .foregroundStyle(Color.accentColor)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Feedwise AI 助手")
                        .font(.headline)
                    Text("检索订阅、总结热点、一键查找并添加 RSSHub 源")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            ForEach(starterPrompts, id: \.self) { prompt in
                Button {
                    draft = prompt
                    Task { await send() }
                } label: {
                    HStack {
                        Text(prompt)
                            .font(.subheadline)
                            .foregroundStyle(.primary)
                            .multilineTextAlignment(.leading)
                        Spacer()
                        Image(systemName: "arrow.up.right")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(12)
                    .background(Color.fwSecondaryBackground, in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.top, 12)
    }

    @ViewBuilder
    private func messageBubble(_ msg: AIChatMessageItem) -> some View {
        let isUser = msg.role == "user"
        VStack(alignment: isUser ? .trailing : .leading, spacing: 8) {
            if !msg.activities.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(msg.activities) { act in
                            Label(act.label, systemImage: act.status == "ok" ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                                .font(.caption2)
                                .foregroundStyle(act.status == "ok" ? Color.secondary : Color.orange)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(Color.fwTertiaryFill, in: Capsule())
                        }
                    }
                }
            }

            Text(msg.content)
                .font(.body)
                .textSelection(.enabled)
                .foregroundStyle(isUser ? Color.white : Color.primary)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(
                    isUser ? Color.accentColor : Color.fwSecondaryBackground,
                    in: RoundedRectangle(cornerRadius: 16)
                )

            if !msg.articles.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(msg.articles) { cited in
                        Button {
                            if let onOpenArticle {
                                onOpenArticle(cited.id)
                            } else {
                                selectedArticleId = IdentifiableString(value: cited.id)
                            }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(cited.title)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.primary)
                                    .lineLimit(1)
                                Text(cited.feedTitle)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.fwTertiaryBackground, in: RoundedRectangle(cornerRadius: 10))
                            .overlay(
                                RoundedRectangle(cornerRadius: 10)
                                    .stroke(Color.fwSeparator.opacity(0.3), lineWidth: 0.5)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: isUser ? .trailing : .leading)
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !isSending else { return }

        draft = ""
        errorMessage = nil
        messages.append(AIChatMessageItem(role: "user", content: text, articles: [], activities: []))
        isSending = true
        defer { isSending = false }

        let history = messages.suffix(20).map { AiChatTurnDTO(role: $0.role, content: $0.content) }
        do {
            let res = try await apiClient.sendAiChat(messages: history)
            messages.append(
                AIChatMessageItem(
                    role: "assistant",
                    content: res.reply,
                    articles: res.articles,
                    activities: res.activities
                )
            )
            if res.mutatedDomains.contains("feeds") || res.mutatedDomains.contains("articles") {
                await syncEngine.sync()
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct IdentifiableString: Identifiable {
    var id: String { value }
    let value: String
}
