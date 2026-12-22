import SwiftData
import SwiftUI

struct SubscribeSheet: View {
    let workspace: ReadingWorkspace
    @State var url: String
    @Query(sort: \CachedFolder.position) private var folders: [CachedFolder]
    @State private var folderId: String?
    @State private var isSubmitting = false
    @State private var errorMessage: String?
    @FocusState private var isEditing: Bool
    @Environment(\.dismiss) private var dismiss

    private var trimmed: String { url.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("RSS、Atom 或 RSSHub 地址", text: $url)
                        .fwURLInput()
                        .focused($isEditing)
                        .submitLabel(.done)
                        .onSubmit { submit() }
                    if !folders.isEmpty {
                        Picker("分组", selection: $folderId) {
                            Text("不分组").tag(String?.none)
                            ForEach(folders) { Text($0.name).tag(String?.some($0.id)) }
                        }
                    }
                } footer: {
                    if let errorMessage { Text(errorMessage).foregroundStyle(.red) }
                }
            }
            .navigationTitle("添加订阅")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if isSubmitting {
                        ProgressView()
                    } else {
                        Button("订阅") { submit() }.disabled(trimmed.isEmpty)
                    }
                }
            }
            .onAppear { isEditing = url.isEmpty }
        }
        .presentationDetents([.medium, .large])
    }

    private func submit() {
        guard !isSubmitting, !trimmed.isEmpty else { return }
        isSubmitting = true
        errorMessage = nil
        Task {
            defer { isSubmitting = false }
            do {
                let result = try await workspace.apiClient.subscribeFeed(url: trimmed, folderId: folderId).results.first
                if let error = result?.error {
                    errorMessage = error
                    return
                }
                dismiss()
                await workspace.syncEngine.sync()
            } catch {
                errorMessage = error.localizedDescription
            }
        }
    }
}
