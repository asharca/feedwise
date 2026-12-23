import SwiftUI

struct LoginView: View {
    @Bindable var authManager: AuthManager
    @State private var serverURL: String = AppPreferences.serverURL
    @State private var email: String = ""
    @State private var password: String = ""
    @State private var showPassword: Bool = false
    @FocusState private var focus: Field?

    private enum Field { case server, email, password }

    private func signIn() {
        guard !authManager.isBusy else { return }
        focus = nil
        Task { await authManager.signInWithEmail(serverURL: serverURL, email: email, password: password) }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 28) {
                    VStack(spacing: 12) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 20, style: .continuous)
                                .fill(
                                    LinearGradient(
                                        colors: [Color(red: 0.04, green: 0.52, blue: 0.93), Color(red: 0.01, green: 0.38, blue: 0.72)],
                                        startPoint: .top,
                                        endPoint: .bottom
                                    )
                                )
                                .frame(width: 76, height: 76)
                                .shadow(color: Color.accentColor.opacity(0.28), radius: 14, y: 8)
                            BrandMark()
                                .fill(.white)
                                .frame(width: 42, height: 42)
                        }
                        Text("Feedwise")
                            .font(.largeTitle.bold())
                        Text("自托管全网信息聚合与阅读平台")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.top, 28)

                    VStack(spacing: 14) {
                        VStack(alignment: .leading, spacing: 6) {
                            Label("服务器地址", systemImage: "server.rack")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                            // Verbatim: SwiftUI would turn an address in a placeholder into a link.
                            TextField("服务器地址", text: $serverURL, prompt: Text(verbatim: AppPreferences.defaultServerURL))
                                .fwURLInput()
                                .focused($focus, equals: .server)
                                .submitLabel(.next)
                                .onSubmit { focus = .email }
                                .fwField()
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            Label("邮箱", systemImage: "envelope")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                            TextField("邮箱", text: $email, prompt: Text(verbatim: "name@example.com"))
                                .fwEmailInput()
                                .textContentType(.username)
                                .focused($focus, equals: .email)
                                .submitLabel(.next)
                                .onSubmit { focus = .password }
                                .fwField()
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            Label("密码", systemImage: "lock")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                            HStack {
                                Group {
                                    if showPassword {
                                        TextField("输入密码", text: $password)
                                    } else {
                                        SecureField("输入密码", text: $password)
                                    }
                                }
                                .textContentType(.password)
                                .fwNoAutoCap()
                                .focused($focus, equals: .password)
                                .submitLabel(.go)
                                .onSubmit { signIn() }
                                Button {
                                    showPassword.toggle()
                                } label: {
                                    Image(systemName: showPassword ? "eye.slash" : "eye")
                                        .foregroundStyle(.secondary)
                                        .contentShape(Rectangle().inset(by: -12))
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(showPassword ? "隐藏密码" : "显示密码")
                            }
                            .fwField()
                        }
                    }

                    if let error = authManager.errorMessage {
                        HStack(alignment: .top, spacing: 8) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .foregroundStyle(.red)
                            Text(error)
                                .font(.footnote)
                                .foregroundStyle(.red)
                            Spacer()
                        }
                        .padding(12)
                        .background(Color.red.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                    }

                    VStack(spacing: 12) {
                        Button(action: signIn) {
                            HStack {
                                if authManager.isBusy {
                                    ProgressView()
                                        .tint(.white)
                                }
                                Text("登录")
                                    .fontWeight(.semibold)
                            }
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                        .disabled(authManager.isBusy)

                        Button {
                            authManager.signInWithBrowser(serverURL: serverURL)
                        } label: {
                            Label("使用浏览器 / Google 登录", systemImage: "globe")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.large)
                        .disabled(authManager.isBusy)
                    }

                    Text("登录信息保存在系统钥匙串中")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: 420)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 24)
                .padding(.bottom, 32)
            }
            .fwNavigationBarHidden(true)
        }
    }
}
