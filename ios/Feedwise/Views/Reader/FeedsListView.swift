import SwiftData
import SwiftUI

enum FeedDestination: Hashable {
    case all
    case unread
    case starred
    case view(String)
    case folder(String, String)
    case feed(String, String)
}

struct FeedsListView: View {
    let apiClient: APIClient
    @Bindable var syncEngine: SyncEngine

    @Query(sort: \CachedFolder.position) private var folders: [CachedFolder]
    @Query(sort: \CachedFeed.position) private var feeds: [CachedFeed]
    @Query(filter: #Predicate<CachedArticle> { !$0.isHidden }) private var articles: [CachedArticle]

    @State private var showSubscribeSheet = false
    @State private var newFeedURL = ""
    @State private var subscribeError: String?
    @State private var isSubscribing = false

    private var router: DeepLinkRouter { .shared }

    private var totalUnread: Int {
        feeds.reduce(0) { $0 + max(0, $1.unreadCount) }
    }

    private var totalStarred: Int {
        articles.filter(\.isStarred).count
    }

    private let viewOptions: [(id: String, label: String, icon: String)] = [
        ("article", "文章", "doc.text"),
        ("social", "社交", "bubble.left.and.bubble.right"),
        ("picture", "图片", "photo"),
        ("video", "视频", "play.rectangle"),
        ("audio", "音频", "headphones"),
    ]

    var body: some View {
        NavigationStack {
            List {
                if let err = syncEngine.lastError {
                    Section {
                        HStack(spacing: 8) {
                            Image(systemName: "wifi.exclamationmark")
                                .foregroundStyle(.orange)
                            Text(err)
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                    }
                }

                Section {
                    NavigationLink(value: FeedDestination.unread) {
                        HStack {
                            Label("未读", systemImage: "tray.full")
                            Spacer()
                            Text("\(totalUnread)")
                                .font(.subheadline.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    }
                    NavigationLink(value: FeedDestination.all) {
                        HStack {
                            Label("全部文章", systemImage: "list.bullet")
                            Spacer()
                            Text("\(articles.count)")
                                .font(.subheadline.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    }
                    NavigationLink(value: FeedDestination.starred) {
                        HStack {
                            Label("星标收藏", systemImage: "star.fill")
                                .foregroundStyle(.orange)
                            Spacer()
                            Text("\(totalStarred)")
                                .font(.subheadline.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    }
                }

                Section("视图") {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(viewOptions, id: \.id) { opt in
                                NavigationLink(value: FeedDestination.view(opt.id)) {
                                    HStack(spacing: 5) {
                                        Image(systemName: opt.icon)
                                            .font(.caption)
                                        Text(opt.label)
                                            .font(.subheadline)
                                    }
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(Color(.tertiarySystemFill), in: Capsule())
                                    .foregroundStyle(.primary)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.vertical, 2)
                    }
                    .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                }

                ForEach(folders) { folder in
                    let folderFeeds = feeds.filter { $0.folderId == folder.id }
                    if !folderFeeds.isEmpty {
                        Section(folder.name) {
                            ForEach(folderFeeds) { feed in
                                feedRow(feed)
                            }
                        }
                    }
                }

                let uncategorized = feeds.filter { feed in
                    guard let folderId = feed.folderId else { return true }
                    return !folders.contains(where: { $0.id == folderId })
                }
                if !uncategorized.isEmpty {
                    Section(folders.isEmpty ? "订阅源" : "未分组") {
                        ForEach(uncategorized) { feed in
                            feedRow(feed)
                        }
                    }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("Feedwise")
            .navigationDestination(for: FeedDestination.self) { dest in
                ArticleListView(destination: dest, apiClient: apiClient, syncEngine: syncEngine)
            }
            .refreshable {
                await syncEngine.sync()
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if syncEngine.isSyncing {
                        ProgressView()
                    }
                }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    NavigationLink {
                        SearchView(apiClient: apiClient, syncEngine: syncEngine)
                    } label: {
                        Image(systemName: "magnifyingglass")
                    }
                    Button {
                        subscribeError = nil
                        newFeedURL = ""
                        showSubscribeSheet = true
                    } label: {
                        Image(systemName: "plus")
                    }
                }
            }
            .task {
                consumePendingSubscribe()
            }
            .onChange(of: router.pendingSubscribeURL) { _, _ in
                consumePendingSubscribe()
            }
            .sheet(isPresented: $showSubscribeSheet) {
                NavigationStack {
                    Form {
                        Section("订阅 RSS / Atom / RSSHub 链接") {
                            TextField("https://example.com/feed.xml", text: $newFeedURL)
                                .keyboardType(.URL)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        }
                        if let subscribeError {
                            Section {
                                Text(subscribeError)
                                    .font(.footnote)
                                    .foregroundStyle(.red)
                            }
                        }
                    }
                    .navigationTitle("添加订阅")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("取消") { showSubscribeSheet = false }
                        }
                        ToolbarItem(placement: .confirmationAction) {
                            Button(isSubscribing ? "添加中…" : "订阅") {
                                Task { await submitSubscribe() }
                            }
                            .disabled(isSubscribing || newFeedURL.trimmingCharacters(in: .whitespaces).isEmpty)
                        }
                    }
                }
                .presentationDetents([.medium])
            }
        }
    }

    @ViewBuilder
    private func feedRow(_ feed: CachedFeed) -> some View {
        NavigationLink(value: FeedDestination.feed(feed.feedId, feed.title)) {
            HStack(spacing: 10) {
                feedIcon(feed)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 5) {
                        Text(feed.title)
                            .lineLimit(1)
                        if feed.consecutiveFailures > 0 {
                            Image(systemName: "exclamationmark.circle.fill")
                                .font(.caption2)
                                .foregroundStyle(.orange)
                        }
                    }
                    if let err = feed.lastFetchError, feed.consecutiveFailures > 0 {
                        Text(err)
                            .font(.caption2)
                            .foregroundStyle(.orange)
                            .lineLimit(1)
                    }
                }
                Spacer()
                if feed.unreadCount > 0 {
                    Text("\(feed.unreadCount)")
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Color(.tertiarySystemFill), in: Capsule())
                }
            }
        }
    }

    @ViewBuilder
    private func feedIcon(_ feed: CachedFeed) -> some View {
        if let raw = feed.signedIconUrl ?? feed.iconUrl, let url = URL(string: raw) {
            AsyncImage(url: url) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFill()
                } else {
                    Image(systemName: "dot.radiowaves.left.and.right")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .frame(width: 24, height: 24)
            .clipShape(RoundedRectangle(cornerRadius: 6))
        } else {
            Image(systemName: "dot.radiowaves.left.and.right")
                .font(.caption)
                .foregroundStyle(.secondary)
                .frame(width: 24, height: 24)
        }
    }

    private func consumePendingSubscribe() {
        if let pending = router.pendingSubscribeURL, !pending.isEmpty {
            router.pendingSubscribeURL = nil
            subscribeError = nil
            newFeedURL = pending
            showSubscribeSheet = true
        }
    }

    private func submitSubscribe() async {
        let trimmed = newFeedURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        isSubscribing = true
        subscribeError = nil
        defer { isSubscribing = false }
        do {
            let res = try await apiClient.subscribeFeed(url: trimmed)
            if let err = res.results.first?.error {
                subscribeError = err
                return
            }
            showSubscribeSheet = false
            await syncEngine.sync()
        } catch {
            subscribeError = error.localizedDescription
        }
    }
}
