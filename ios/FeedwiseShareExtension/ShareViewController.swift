import SwiftUI
import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear

        let host = UIHostingController(
            rootView: ShareExtensionView(
                extensionContext: extensionContext,
                onDismiss: { [weak self] in
                    self?.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
                }
            )
        )
        addChild(host)
        host.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        host.didMove(toParent: self)
    }
}

private struct ShareExtensionView: View {
    let extensionContext: NSExtensionContext?
    let onDismiss: () -> Void

    @State private var urlText: String = ""
    @State private var isLoadingURL = true
    @State private var isSubmitting = false
    @State private var statusMessage: String?
    @State private var isSuccess = false
    @State private var isError = false

    private var hasCredentials: Bool {
        SharedStore.loadSharedCredentials() != nil
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("订阅链接") {
                    if isLoadingURL {
                        HStack {
                            ProgressView()
                            Text("正在解析分享链接…")
                                .foregroundStyle(.secondary)
                        }
                    } else {
                        TextField("https://example.com/feed.xml", text: $urlText, axis: .vertical)
                            .lineLimit(2...4)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                }

                if let statusMessage {
                    Section {
                        Label(
                            statusMessage,
                            systemImage: isSuccess ? "checkmark.circle.fill" : "exclamationmark.triangle.fill"
                        )
                        .foregroundStyle(isSuccess ? .green : .red)
                        .font(.footnote)
                    }
                }

                if !hasCredentials {
                    Section {
                        Text("未检测到主 App 登录凭据，点击「在 Feedwise 中打开」将跳转至主应用完成订阅。")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                Section {
                    Button {
                        Task { await subscribeDirectly() }
                    } label: {
                        HStack {
                            Spacer()
                            if isSubmitting {
                                ProgressView()
                                    .padding(.trailing, 6)
                            }
                            Text(isSuccess ? "已订阅" : "订阅到 Feedwise")
                                .fontWeight(.semibold)
                            Spacer()
                        }
                    }
                    .disabled(isSubmitting || isSuccess || trimmedURL.isEmpty || !hasCredentials)

                    Button {
                        openInMainApp()
                    } label: {
                        HStack {
                            Spacer()
                            Text("在 Feedwise 中打开")
                            Spacer()
                        }
                    }
                    .disabled(trimmedURL.isEmpty)
                }
            }
            .navigationTitle("添加到 Feedwise")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(isSuccess ? "完成" : "取消") { onDismiss() }
                }
            }
            .task {
                await extractSharedURL()
            }
        }
    }

    private var trimmedURL: String {
        urlText.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func extractSharedURL() async {
        defer { isLoadingURL = false }
        guard let items = extensionContext?.inputItems as? [NSExtensionItem] else { return }
        for item in items {
            for provider in item.attachments ?? [] {
                if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                   let url = await loadURL(from: provider) {
                    urlText = url.absoluteString
                    return
                }
                if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                   let text = await loadText(from: provider),
                   let detected = firstHTTPURL(in: text) {
                    urlText = detected
                    return
                }
            }
        }
    }

    private func loadURL(from provider: NSItemProvider) async -> URL? {
        await withCheckedContinuation { continuation in
            provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { item, _ in
                if let url = item as? URL {
                    continuation.resume(returning: url)
                } else if let str = item as? String, let url = URL(string: str) {
                    continuation.resume(returning: url)
                } else {
                    continuation.resume(returning: nil)
                }
            }
        }
    }

    private func loadText(from provider: NSItemProvider) async -> String? {
        await withCheckedContinuation { continuation in
            provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { item, _ in
                continuation.resume(returning: item as? String)
            }
        }
    }

    private func firstHTTPURL(in text: String) -> String? {
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else {
            return nil
        }
        let range = NSRange(text.startIndex..., in: text)
        return detector.matches(in: text, range: range)
            .compactMap(\.url)
            .first(where: { $0.scheme == "http" || $0.scheme == "https" })?
            .absoluteString
    }

    private func subscribeDirectly() async {
        guard let creds = SharedStore.loadSharedCredentials() else {
            openInMainApp()
            return
        }
        guard let endpoint = URL(string: "\(creds.serverURL)/api/feeds") else {
            showError("服务器地址无效")
            return
        }
        isSubmitting = true
        statusMessage = nil
        isError = false
        defer { isSubmitting = false }

        var req = URLRequest(url: endpoint)
        req.httpMethod = "POST"
        req.timeoutInterval = 25
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("Bearer \(creds.token)", forHTTPHeaderField: "Authorization")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["url": trimmedURL])

        struct Envelope: Decodable {
            struct DataBody: Decodable {
                struct Result: Decodable {
                    let error: String?
                }
                let results: [Result]
            }
            let success: Bool
            let data: DataBody?
            let error: String?
        }

        do {
            let (data, response) = try await URLSession.shared.data(for: req)
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            let decoded = try? JSONDecoder().decode(Envelope.self, from: data)
            if code >= 200 && code < 300, decoded?.success == true {
                if let err = decoded?.data?.results.first?.error, !err.isEmpty {
                    showError(err)
                    return
                }
                isSuccess = true
                isError = false
                statusMessage = "已成功添加到 Feedwise 订阅列表"
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) {
                    onDismiss()
                }
            } else {
                showError(decoded?.error ?? "订阅失败（HTTP \(code)）")
            }
        } catch {
            showError("网络请求失败：\(error.localizedDescription)")
        }
    }

    private func showError(_ message: String) {
        isError = true
        isSuccess = false
        statusMessage = message
    }

    private func openInMainApp() {
        let deepLink = FeedwiseDeepLink.subscribe(url: trimmedURL).url
        extensionContext?.open(deepLink) { _ in
            onDismiss()
        }
    }
}
