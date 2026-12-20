import SwiftUI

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

            // Native APNs section
            Section {
                LabeledContent("系统通知权限", value: pushManager.statusLabel)
                LabeledContent(
                    "服务端 APNs 配置",
                    value: pushManager.apnsServerConfigured ? "已配置" : "未配置"
                )
                LabeledContent("已注册 iOS 设备", value: "\(pushManager.registeredDevices.count) 台")
                if let token = pushManager.apnsTokenHex {
                    LabeledContent("本机 Token", value: "\(token.prefix(8))…\(token.suffix(6))")
                }
                if let regErr = pushManager.apnsRegistrationError {
                    Text(regErr)
                        .font(.caption)
                        .foregroundStyle(.orange)
                }
                Button {
                    Task {
                        await pushManager.requestAuthorizationAndRegister(apiClient: apiClient)
                        await loadChannels()
                    }
                } label: {
                    HStack {
                        Label(
                            pushManager.isWorking ? "正在申请与注册…" : "开启本机 iOS 推送",
                            systemImage: "bell.badge.fill"
                        )
                        if pushManager.isWorking {
                            Spacer()
                            ProgressView()
                        }
                    }
                }
                .disabled(pushManager.isWorking)
            } header: {
                Text("iOS 原生推送（APNs）")
            } footer: {
                Text("真机签名构建且服务端配置 APNS_KEY_ID / APNS_TEAM_ID / APNS_PRIVATE_KEY 后，可直接接收系统级推送；未配置时推荐使用 Bark（支持点击直达 App）或本地后台热点提醒。")
            }

            // Channels list
            Section {
                if isLoading && channels.isEmpty {
                    ProgressView("加载渠道中…")
                        .frame(maxWidth: .infinity)
                } else if channels.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("尚未配置通知渠道")
                            .font(.subheadline.weight(.medium))
                        Text("点击右上角「+」添加 Bark、Telegram、飞书、钉钉或 iOS 原生推送。")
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
        .listStyle(.insetGrouped)
        .navigationTitle("通知渠道")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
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
                            .background(Color(.tertiarySystemFill), in: Capsule())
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
                Text("最近错误：\(err)")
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
    }

    private func loadAll() async {
        await pushManager.refreshStatus()
        await pushManager.refreshServerDevices(apiClient: apiClient)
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
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteChannel(_ channel: NotificationChannelDTO) async {
        errorMessage = nil
        do {
            try await apiClient.deleteNotificationChannel(id: channel.id)
            channels.removeAll { $0.id == channel.id }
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
            errorMessage = "测试失败：\(error.localizedDescription)"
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
        ("apns", "iOS 原生推送 (APNs)", "iOS 推送"),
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
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        SecureField("Device Key", text: $barkDeviceKey)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Toggle("点击推送直达 Feedwise App", isOn: $barkOpenInApp)
                    }
                case "apns":
                    Section {
                        Text("iOS 原生推送无需填写字段，创建后在热点推送规则中勾选此渠道，并确保已在真机注册 Device Token。")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                case "telegram":
                    Section("Telegram 配置") {
                        SecureField("Bot Token", text: $telegramBotToken)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        TextField("Chat ID", text: $telegramChatId)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                case "ntfy":
                    Section("ntfy 配置") {
                        TextField("服务器地址", text: $ntfyServerURL)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        TextField("Topic 主题名", text: $ntfyTopic)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        SecureField("访问令牌（可选）", text: $ntfyToken)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                case "feishu", "dingtalk":
                    Section("群机器人配置") {
                        SecureField("Webhook 地址", text: $webhookURL)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        SecureField("签名密钥（可选）", text: $webhookSecret)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                case "wecom":
                    Section("企业微信配置") {
                        SecureField("Webhook 地址", text: $webhookURL)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                default:
                    Section("Webhook 配置") {
                        SecureField("Webhook URL", text: $webhookURL)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        SecureField("HMAC 签名密钥（可选）", text: $webhookSecret)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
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
            .navigationBarTitleDisplayMode(.inline)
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
