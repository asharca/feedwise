import SwiftUI

struct HotRuleDraftSeed: Identifiable {
    let id = UUID()
    let name: String
    let keyword: String
    let sourceKey: String?
}

struct HotPushRulesView: View {
    let apiClient: APIClient
    var initialSeed: HotRuleDraftSeed?

    @State private var rules: [RuleDTO] = []
    @State private var channels: [NotificationChannelDTO] = []
    @State private var hotSources: [HotSourceDTO] = []
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var statusBanner: String?

    @State private var editingRule: RuleDTO?
    @State private var showEditor = false
    @State private var pendingSeed: HotRuleDraftSeed?

    @State private var localEnabled: Bool = AppPreferences.localHotPushEnabled
    @State private var localKeywordText: String = ""
    @State private var localKeywords: [String] = AppPreferences.localHotKeywords
    @State private var isCheckingLocal = false

    private var hotRules: [RuleDTO] {
        rules.filter { $0.scope == "hot" }
    }

    var body: some View {
        List {
            if let statusBanner {
                Section {
                    Label(statusBanner, systemImage: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                        .font(.footnote)
                }
            }
            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                        .font(.footnote)
                }
            }

            // Notification channel entry
            Section("推送渠道") {
                NavigationLink {
                    NotificationChannelsView(apiClient: apiClient)
                } label: {
                    HStack {
                        Label("管理通知渠道", systemImage: "bell.and.waves.left.and.right")
                        Spacer()
                        Text("\(channels.filter(\.enabled).count) 个已启用")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }

            // Server hot rules
            Section {
                if isLoading && rules.isEmpty {
                    ProgressView("加载热点规则中…")
                        .frame(maxWidth: .infinity)
                } else if hotRules.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("还没有服务端热点推送规则")
                            .font(.subheadline.weight(.medium))
                        Text("后端每次抓取 22 个热榜源时会自动匹配规则并去重推送。")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                templateButton(title: "AI 大模型", keyword: "AI")
                                templateButton(title: "显卡 / 数码", keyword: "RTX")
                                templateButton(title: "开源热门", keyword: "GitHub")
                            }
                        }
                    }
                    .padding(.vertical, 4)
                } else {
                    ForEach(hotRules) { rule in
                        hotRuleRow(rule)
                    }
                    .onDelete { indexSet in
                        Task {
                            for idx in indexSet {
                                await deleteRule(hotRules[idx])
                            }
                        }
                    }
                }
            } header: {
                Text("服务端热点规则")
            } footer: {
                Text("命中新上榜条目后自动通过 Bark / iOS APNs / Telegram / 飞书等渠道推送，且自动去重不重复打扰。")
            }

            // Local background hot monitor fallback
            Section {
                Toggle("开启本机后台热点提醒", isOn: $localEnabled)
                    .onChange(of: localEnabled) { _, newValue in
                        AppPreferences.localHotPushEnabled = newValue
                        if newValue {
                            BackgroundHotMonitor.scheduleNextRefresh()
                            Task {
                                await PushNotificationManager.shared.requestAuthorizationAndRegister(apiClient: apiClient)
                            }
                        }
                    }

                HStack {
                    TextField("输入关键词，例如：大模型", text: $localKeywordText)
                        .submitLabel(.done)
                        .onSubmit { addLocalKeyword() }
                    Button("添加") { addLocalKeyword() }
                        .disabled(localKeywordText.trimmingCharacters(in: .whitespaces).isEmpty)
                }

                if !localKeywords.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(localKeywords, id: \.self) { kw in
                                HStack(spacing: 4) {
                                    Text(kw)
                                        .font(.caption)
                                    Button {
                                        removeLocalKeyword(kw)
                                    } label: {
                                        Image(systemName: "xmark.circle.fill")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    .buttonStyle(.plain)
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(Color.fwTertiaryFill, in: Capsule())
                            }
                        }
                    }
                }

                Button {
                    Task { await runLocalCheckNow() }
                } label: {
                    HStack {
                        Label(
                            isCheckingLocal ? "正在扫描热榜…" : "立即扫描并推送命中热点",
                            systemImage: "sparkles"
                        )
                        if isCheckingLocal {
                            Spacer()
                            ProgressView()
                        }
                    }
                }
                .disabled(isCheckingLocal)
            } header: {
                Text("本机后台兜底提醒")
            } footer: {
                Text("无需服务端配置 APNs 证书，iOS 定期在后台拉取热榜并匹配关键词发送本地通知。")
            }
        }
        .fwInsetGroupedListStyle()
        .navigationTitle("热点推送")
        .fwInlineNavigationTitle()
        .toolbar {
            ToolbarItem(placement: .fwTrailing) {
                Button {
                    editingRule = nil
                    pendingSeed = nil
                    showEditor = true
                } label: {
                    Image(systemName: "plus")
                }
            }
        }
        .refreshable {
            await loadData()
        }
        .sheet(isPresented: $showEditor) {
            HotRuleEditorSheet(
                apiClient: apiClient,
                existingRule: editingRule,
                seed: pendingSeed,
                channels: channels,
                hotSources: hotSources
            ) {
                Task { await loadData() }
            }
            #if os(macOS)
            .frame(minWidth: 480, minHeight: 420)
            #endif
        }
        .task {
            await loadData()
            if let initialSeed {
                editingRule = nil
                pendingSeed = initialSeed
                showEditor = true
            }
        }
    }

    @ViewBuilder
    private func templateButton(title: String, keyword: String) -> some View {
        Button("+ \(title)") {
            editingRule = nil
            pendingSeed = HotRuleDraftSeed(name: title, keyword: keyword, sourceKey: nil)
            showEditor = true
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
    }

    @ViewBuilder
    private func hotRuleRow(_ rule: RuleDTO) -> some View {
        Button {
            editingRule = rule
            pendingSeed = nil
            showEditor = true
        } label: {
            HStack(alignment: .center, spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(rule.name)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                    Text(ruleSummary(rule))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                    let targetNames = rule.notifyChannelIds.compactMap { cid in
                        channels.first(where: { $0.id == cid })?.name
                    }
                    if !targetNames.isEmpty {
                        Text("推送至：\(targetNames.joined(separator: "、"))")
                            .font(.caption2)
                            .foregroundStyle(.blue)
                            .lineLimit(1)
                    }
                }
                Spacer()
                Toggle(
                    "",
                    isOn: Binding(
                        get: { rule.enabled },
                        set: { newValue in
                            Task { await toggleRule(rule, enabled: newValue) }
                        }
                    )
                )
                .labelsHidden()
            }
            .padding(.vertical, 2)
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button {
                editingRule = rule
                pendingSeed = nil
                showEditor = true
            } label: {
                Label("编辑规则", systemImage: "pencil")
            }
            Button(role: .destructive) {
                Task { await deleteRule(rule) }
            } label: {
                Label("删除规则", systemImage: "trash")
            }
        }
    }

    private func ruleSummary(_ rule: RuleDTO) -> String {
        let mode = rule.matchMode == "all" ? "满足全部" : "任一命中"
        let conds = rule.conditions.map { cond -> String in
            let fieldLabel: String
            switch cond.field {
            case "hotSource": fieldLabel = "榜单"
            case "content": fieldLabel = "摘要"
            case "url": fieldLabel = "链接"
            default: fieldLabel = "标题"
            }
            return "\(fieldLabel) \(cond.op == "regex" ? "正则" : cond.op == "equals" ? "=" : "含")「\(cond.value)」"
        }
        return "\(mode)：\(conds.joined(separator: " · "))"
    }

    private func addLocalKeyword() {
        let parts = localKeywordText
            .split(whereSeparator: { $0 == "," || $0 == "，" || $0 == "\n" })
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        guard !parts.isEmpty else { return }
        localKeywords = Array(Set(localKeywords + parts)).sorted()
        AppPreferences.localHotKeywords = localKeywords
        localKeywordText = ""
    }

    private func removeLocalKeyword(_ keyword: String) {
        localKeywords.removeAll { $0 == keyword }
        AppPreferences.localHotKeywords = localKeywords
    }

    private func runLocalCheckNow() async {
        isCheckingLocal = true
        statusBanner = nil
        errorMessage = nil
        defer { isCheckingLocal = false }
        await PushNotificationManager.shared.requestAuthorizationAndRegister(apiClient: apiClient)
        let matched = await BackgroundHotMonitor.checkForMatchingHotItems(apiClient: apiClient)
        if matched < 0 {
            errorMessage = "热榜拉取失败，请检查网络连接"
        } else if matched == 0 {
            statusBanner = "扫描完成，暂无新的命中热点（请确认已添加关键词或启用热点规则）"
        } else {
            statusBanner = "命中 \(matched) 条新热点，已发送本地通知"
        }
    }

    private func loadData() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            async let rulesReq = apiClient.fetchRules()
            async let channelsReq = apiClient.fetchNotificationChannels()
            async let boardsReq = apiClient.fetchHotBoards(category: "all")
            let (r, c, b) = try await (rulesReq, channelsReq, boardsReq)
            rules = r
            channels = c
            hotSources = b.boards.map(\.source)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleRule(_ rule: RuleDTO, enabled: Bool) async {
        errorMessage = nil
        do {
            let updated = try await apiClient.updateRule(
                id: rule.id,
                patch: RulePatchRequest(enabled: enabled)
            )
            if let idx = rules.firstIndex(where: { $0.id == updated.id }) {
                rules[idx] = updated
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteRule(_ rule: RuleDTO) async {
        errorMessage = nil
        do {
            try await apiClient.deleteRule(id: rule.id)
            rules.removeAll { $0.id == rule.id }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct HotRuleEditorSheet: View {
    let apiClient: APIClient
    let existingRule: RuleDTO?
    let seed: HotRuleDraftSeed?
    let channels: [NotificationChannelDTO]
    let hotSources: [HotSourceDTO]
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var name: String = ""
    @State private var matchMode: String = "any"
    @State private var keywordsText: String = ""
    @State private var useRegex: Bool = false
    @State private var selectedSourceKey: String = ""
    @State private var selectedChannelIds: Set<String> = []
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("规则信息") {
                    TextField("规则名称，例如：AI 热点速递", text: $name)
                    Picker("匹配模式", selection: $matchMode) {
                        Text("任一条件命中").tag("any")
                        Text("满足全部条件").tag("all")
                    }
                }

                Section {
                    TextField("多个关键词用逗号分隔", text: $keywordsText, axis: .vertical)
                        .lineLimit(2...4)
                    Toggle("作为正则表达式匹配", isOn: $useRegex)
                    Picker("限定热榜平台（可选）", selection: $selectedSourceKey) {
                        Text("全部平台").tag("")
                        ForEach(hotSources) { src in
                            Text(src.name).tag(src.key)
                        }
                    }
                } header: {
                    Text("匹配条件")
                }

                Section("推送渠道") {
                    if channels.isEmpty {
                        Text("暂无可用通知渠道，请先在「通知渠道」中添加 Bark、APNs 或机器人。")
                            .font(.footnote)
                            .foregroundStyle(.orange)
                    } else {
                        ForEach(channels) { ch in
                            Button {
                                if selectedChannelIds.contains(ch.id) {
                                    selectedChannelIds.remove(ch.id)
                                } else {
                                    selectedChannelIds.insert(ch.id)
                                }
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(ch.name)
                                            .foregroundStyle(.primary)
                                        Text(ch.typeDisplayName)
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    if selectedChannelIds.contains(ch.id) {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundStyle(Color.accentColor)
                                    } else {
                                        Image(systemName: "circle")
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }
                    }
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle(existingRule == nil ? "新建热点推送" : "编辑热点规则")
            .fwInlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "保存中…" : "保存") {
                        Task { await save() }
                    }
                    .disabled(isSaving)
                }
            }
            .onAppear {
                hydrate()
            }
        }
    }

    private func hydrate() {
        if let rule = existingRule {
            name = rule.name
            matchMode = rule.matchMode
            let titleConds = rule.conditions.filter { $0.field != "hotSource" }
            useRegex = titleConds.contains(where: { $0.op == "regex" })
            keywordsText = titleConds.map(\.value).joined(separator: ", ")
            selectedSourceKey = rule.conditions.first(where: { $0.field == "hotSource" })?.value ?? ""
            selectedChannelIds = Set(rule.notifyChannelIds)
        } else if let seed {
            name = seed.name
            keywordsText = seed.keyword
            selectedSourceKey = seed.sourceKey ?? ""
            if let first = channels.first(where: \.enabled) ?? channels.first {
                selectedChannelIds = [first.id]
            }
        } else if let first = channels.first(where: \.enabled) ?? channels.first {
            selectedChannelIds = [first.id]
        }
    }

    private func save() async {
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty else {
            errorMessage = "请输入规则名称"
            return
        }
        guard !selectedChannelIds.isEmpty else {
            errorMessage = "请至少选择一个推送渠道"
            return
        }

        var conditions: [RuleConditionDTO] = []
        if useRegex {
            let trimmed = keywordsText.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                conditions.append(RuleConditionDTO(field: "title", op: "regex", value: trimmed))
            }
        } else {
            let parts = keywordsText
                .split(whereSeparator: { $0 == "," || $0 == "，" || $0 == "\n" })
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
            for part in parts {
                conditions.append(RuleConditionDTO(field: "title", op: "contains", value: part))
            }
        }
        if !selectedSourceKey.isEmpty {
            conditions.append(RuleConditionDTO(field: "hotSource", op: "equals", value: selectedSourceKey))
        }
        guard !conditions.isEmpty else {
            errorMessage = "请填写至少一个关键词或限定热榜平台"
            return
        }

        let actions: [RuleActionDTO] = [.notify(channelIds: Array(selectedChannelIds))]

        isSaving = true
        errorMessage = nil
        defer { isSaving = false }

        do {
            if let rule = existingRule {
                _ = try await apiClient.updateRule(
                    id: rule.id,
                    patch: RulePatchRequest(
                        name: trimmedName,
                        matchMode: matchMode,
                        conditions: conditions,
                        actions: actions
                    )
                )
            } else {
                _ = try await apiClient.createRule(
                    RuleCreateRequest(
                        name: trimmedName,
                        enabled: true,
                        scope: "hot",
                        matchMode: matchMode,
                        conditions: conditions,
                        actions: actions
                    )
                )
            }
            onSaved()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
