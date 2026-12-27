import SwiftUI

@MainActor
struct InstantPrompt: View {
    private let manager = PushNotificationManager.shared

    var body: some View {
        if manager.instant?.shouldPrompt == true {
            VStack(alignment: .leading, spacing: 8) {
                Label("启用即时提醒", systemImage: "bell.badge.fill")
                    .font(.headline)
                    .foregroundStyle(Color.accentColor)
                Text(manager.unavailableReason ?? "关注的热点有新进展、感兴趣的行情有变化时，立即收到通知。")
                    .font(.subheadline)
                if let error = manager.errorMessage {
                    Text(error).foregroundStyle(Color.fwWarning).font(.footnote)
                }
                HStack {
                    Button(manager.isWorking ? "处理中…" : "启用即时提醒") {
                        Task { await manager.updateInstant(.enable) }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(manager.unavailableReason != nil)
                    Button("忽略，不再提示") {
                        Task { await manager.updateInstant(.ignore) }
                    }
                    .buttonStyle(.bordered)
                }
                .disabled(manager.isWorking)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(Color.accentColor.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
            .padding(.horizontal)
            .padding(.vertical, 6)
        }
    }
}

struct NotificationChannelsView: View {
    let apiClient: APIClient

    @State private var channels: [NotificationChannelDTO] = []
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var statusBanner: String?
    @State private var testingChannelId: String?
    @State private var showAddSheet = false

    private var pushManager: PushNotificationManager { .shared }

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

            Section("即时提醒") {
                if let status = pushManager.instant {
                    LabeledContent("热点与行情", value: status.enabled ? "已开启" : "已关闭")
                    if status.enabled && !status.available {
                        Text("暂无可用的推送渠道，请检查设备注册和通知渠道。")
                            .font(.footnote).foregroundStyle(Color.fwWarning)
                    }
                    Button(status.enabled ? "关闭即时提醒" : "启用即时提醒") {
                        Task {
                            await pushManager.updateInstant(status.enabled ? .disable : .enable)
                            await loadChannels()
                        }
                    }
                    .disabled(pushManager.isWorking || (!status.enabled && pushManager.unavailableReason != nil))
                } else if pushManager.errorMessage == nil {
                    ProgressView("正在获取提醒状态…")
                }
                if let reason = pushManager.unavailableReason {
                    Text(reason).foregroundStyle(.secondary).font(.footnote)
                }
                if let message = pushManager.errorMessage {
                    Text(message).foregroundStyle(Color.fwWarning).font(.footnote)
                    Button("重新获取通知状态") { Task { await pushManager.refresh() } }
                }
            }
            Section("本机通知") {
                LabeledContent("通知权限", value: pushManager.statusLabel)
                Button {
                    Task {
                        await pushManager.registerDevice()
                        await loadChannels()
                    }
                } label: {
                    Label("注册本机推送", systemImage: "bell.badge.fill")
                }
                .disabled(pushManager.isWorking || pushManager.unavailableReason != nil)
            }
            Section {
                if isLoading && channels.isEmpty {
                    ProgressView("加载渠道中…")
                        .frame(maxWidth: .infinity)
                } else if channels.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("尚未配置通知渠道")
                            .font(.subheadline.weight(.medium))
                        Text("点击右上角的「+」添加通知渠道。")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                } else {
                    ForEach(channels) { channel in
                        channelRow(channel)
                    }
                    .onDelete { indexSet in
                        Task {
                            for idx in indexSet {
                                await deleteChannel(channels[idx])
                            }
                        }
                    }
                }
            } header: {
                Text("已配置渠道")
            }
        }
        .fwInsetGroupedListStyle()
        .navigationTitle("即时提醒与通知渠道")
        .fwInlineNavigationTitle()
        .toolbar {
            ToolbarItem(placement: .fwTrailing) {
                Button {
                    showAddSheet = true
                } label: {
                    Image(systemName: "plus")
                }
            }
        }
        .refreshable {
            await loadAll()
        }
        .sheet(isPresented: $showAddSheet) {
            AddChannelSheet(apiClient: apiClient) {
                Task { await loadChannels() }
            }
            #if os(macOS)
            .frame(minWidth: 480, minHeight: 400)
            #endif
        }
        .task {
            await loadAll()
        }
    }

    @ViewBuilder
    private func channelRow(_ channel: NotificationChannelDTO) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(channel.name)
                            .font(.subheadline.weight(.semibold))
                        Text(channel.typeDisplayName)
                            .font(.caption2.weight(.medium))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.fwTertiaryFill, in: Capsule())
                            .foregroundStyle(.secondary)
                    }
                    if let sentAt = channel.lastSentAt {
                        Text("最近发送：\(sentAt.formatted(date: .abbreviated, time: .shortened))")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    } else {
                        Text("尚未发送过通知")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                Toggle(
                    "",
                    isOn: Binding(
                        get: { channel.enabled },
                        set: { newValue in
                            Task { await toggleChannel(channel, enabled: newValue) }
                        }
                    )
                )
                .labelsHidden()
            }

            if let err = channel.lastError, !err.isEmpty {
                Text("上次发送失败，请检查渠道设置后重新测试。")
                    .font(.caption2)
                    .foregroundStyle(.red)
            }

            HStack {
                Button {
                    Task { await sendTest(channel) }
                } label: {
                    HStack(spacing: 4) {
                        if testingChannelId == channel.id {
                            ProgressView()
                                .controlSize(.small)
                        } else {
                            Image(systemName: "paperplane")
                        }
                        Text("发送测试")
                    }
                    .font(.caption.weight(.medium))
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(testingChannelId == channel.id)
                Spacer()
            }
        }
        .padding(.vertical, 2)
        .contextMenu {
            Button {
                Task { await sendTest(channel) }
            } label: {
                Label("发送测试通知", systemImage: "paperplane")
            }
            Button(role: .destructive) {
                Task { await deleteChannel(channel) }
            } label: {
                Label("删除渠道", systemImage: "trash")
            }
        }
    }

    private func loadAll() async {
        await pushManager.refresh()
        await loadChannels()
    }

    private func loadChannels() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            channels = try await apiClient.fetchNotificationChannels()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleChannel(_ channel: NotificationChannelDTO, enabled: Bool) async {
        errorMessage = nil
        do {
            let updated = try await apiClient.updateNotificationChannel(
                id: channel.id,
                patch: ChannelPatchRequest(enabled: enabled)
            )
            if let idx = channels.firstIndex(where: { $0.id == updated.id }) {
                channels[idx] = updated
            }
            await pushManager.refresh()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteChannel(_ channel: NotificationChannelDTO) async {
        errorMessage = nil
        do {
            try await apiClient.deleteNotificationChannel(id: channel.id)
            channels.removeAll { $0.id == channel.id }
            await pushManager.refresh()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func sendTest(_ channel: NotificationChannelDTO) async {
        testingChannelId = channel.id
        errorMessage = nil
        statusBanner = nil
        defer { testingChannelId = nil }
        do {
            try await apiClient.testNotificationChannel(id: channel.id)
            statusBanner = "已向「\(channel.name)」发送测试通知"
            await loadChannels()
        } catch {
            errorMessage = "测试通知未送达，请检查渠道设置后重试。"
            await loadChannels()
        }
    }
}

struct AddChannelSheet: View {
    let apiClient: APIClient
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var type: String = "bark"
    @State private var name: String = "我的 iPhone (Bark)"
    @State private var barkServerURL: String = "https://api.day.app"
    @State private var barkDeviceKey: String = ""
    @State private var barkOpenInApp: Bool = true
    @State private var telegramBotToken: String = ""
    @State private var telegramChatId: String = ""
    @State private var ntfyServerURL: String = "https://ntfy.sh"
    @State private var ntfyTopic: String = ""
    @State private var ntfyToken: String = ""
    @State private var webhookURL: String = ""
    @State private var webhookSecret: String = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    private let typeOptions: [(id: String, name: String, defaultName: String)] = [
        ("bark", "Bark (推荐)", "我的 iPhone (Bark)"),
        ("apns", "Apple 设备通知", "Apple 设备通知"),
        ("telegram", "Telegram Bot", "Telegram 推送"),
        ("feishu", "飞书机器人", "飞书推送"),
        ("dingtalk", "钉钉机器人", "钉钉推送"),
        ("wecom", "企业微信机器人", "企业微信推送"),
        ("ntfy", "ntfy", "ntfy 推送"),
        ("webhook", "Webhook", "自定义 Webhook"),
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section("渠道类型") {
                    Picker("类型", selection: $type) {
                        ForEach(typeOptions, id: \.id) { opt in
                            Text(opt.name).tag(opt.id)
                        }
                    }
                    .onChange(of: type) { _, newValue in
                        if let opt = typeOptions.first(where: { $0.id == newValue }) {
                            name = opt.defaultName
                        }
                    }
                    TextField("渠道名称", text: $name)
                }

                switch type {
                case "bark":
                    Section("Bark 配置") {
                        TextField("服务器地址", text: $barkServerURL)
                            .fwURLInput()
                        SecureField("Device Key", text: $barkDeviceKey)
                            .fwNoAutoCap()
                        Toggle("点击推送直达 Feedwise App", isOn: $barkOpenInApp)
                    }
                case "apns":
                    Section {
                        Text("启用即时提醒时会自动注册本机并配置 Apple 推送渠道。")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                case "telegram":
                    Section("Telegram 配置") {
                        SecureField("Bot Token", text: $telegramBotToken)
                            .fwNoAutoCap()
                        TextField("Chat ID", text: $telegramChatId)
                            .fwNoAutoCap()
                    }
                case "ntfy":
                    Section("ntfy 配置") {
                        TextField("服务器地址", text: $ntfyServerURL)
                            .fwURLInput()
                        TextField("Topic 主题名", text: $ntfyTopic)
                            .fwNoAutoCap()
                        SecureField("访问令牌（可选）", text: $ntfyToken)
                            .fwNoAutoCap()
                    }
                case "feishu", "dingtalk":
                    Section("群机器人配置") {
                        SecureField("Webhook 地址", text: $webhookURL)
                            .fwURLInput()
                        SecureField("签名密钥（可选）", text: $webhookSecret)
                            .fwNoAutoCap()
                    }
                case "wecom":
                    Section("企业微信配置") {
                        SecureField("Webhook 地址", text: $webhookURL)
                            .fwURLInput()
                    }
                default:
                    Section("Webhook 配置") {
                        SecureField("Webhook URL", text: $webhookURL)
                            .fwURLInput()
                        SecureField("HMAC 签名密钥（可选）", text: $webhookSecret)
                            .fwNoAutoCap()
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
            .navigationTitle("添加通知渠道")
            .fwInlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "保存中…" : "保存") {
                        Task { await save() }
                    }
                    .disabled(isSaving || name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }

        var config: [String: String] = [:]
        switch type {
        case "bark":
            let key = barkDeviceKey.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !key.isEmpty else {
                errorMessage = "请填写 Bark Device Key"
                return
            }
            config = [
                "serverUrl": barkServerURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    ? "https://api.day.app"
                    : barkServerURL.trimmingCharacters(in: .whitespacesAndNewlines),
                "deviceKey": key,
                "openInApp": barkOpenInApp ? "true" : "false",
            ]
        case "apns":
            config = [:]
        case "telegram":
            config = [
                "botToken": telegramBotToken.trimmingCharacters(in: .whitespacesAndNewlines),
                "chatId": telegramChatId.trimmingCharacters(in: .whitespacesAndNewlines),
            ]
        case "ntfy":
            config = [
                "serverUrl": ntfyServerURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    ? "https://ntfy.sh"
                    : ntfyServerURL.trimmingCharacters(in: .whitespacesAndNewlines),
                "topic": ntfyTopic.trimmingCharacters(in: .whitespacesAndNewlines),
            ]
            if !ntfyToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                config["token"] = ntfyToken.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        case "feishu", "dingtalk":
            config = ["webhookUrl": webhookURL.trimmingCharacters(in: .whitespacesAndNewlines)]
            if !webhookSecret.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                config["secret"] = webhookSecret.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        case "wecom":
            config = ["webhookUrl": webhookURL.trimmingCharacters(in: .whitespacesAndNewlines)]
        default:
            config = ["url": webhookURL.trimmingCharacters(in: .whitespacesAndNewlines)]
            if !webhookSecret.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                config["secret"] = webhookSecret.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        }

        do {
            _ = try await apiClient.createNotificationChannel(
                ChannelCreateRequest(
                    type: type,
                    name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                    config: config
                )
            )
            onSaved()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
