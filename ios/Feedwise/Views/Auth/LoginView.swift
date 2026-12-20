import SwiftUI

struct LoginView: View {
    @Bindable var authManager: AuthManager
    @State private var serverURL: String = AppPreferences.serverURL
    @State private var email: String = ""
    @State private var password: String = ""
    @State private var showPassword: Bool = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 28) {
                    VStack(spacing: 12) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 20, style: .continuous)
                                .fill(
                                    LinearGradient(
                                        colors: [Color(red: 0.0, green: 0.47, blue: 0.93), Color(red: 0.03, green: 0.30, blue: 0.72)],
                                        startPoint: .topLeading,
                                        endPoint: .bottomTrailing
                                    )
                                )
                                .frame(width: 76, height: 76)
                                .shadow(color: Color.accentColor.opacity(0.28), radius: 14, y: 8)
                            Image(systemName: "dot.radiowaves.left.and.right")
                                .font(.system(size: 36, weight: .bold))
                                .foregroundStyle(.white)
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
                            TextField("https://feedwise.ashark.top", text: $serverURL)
                                .keyboardType(.URL)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(12)
                                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            Label("邮箱", systemImage: "envelope")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                            TextField("name@example.com", text: $email)
                                .keyboardType(.emailAddress)
                                .textContentType(.username)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(12)
                                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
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
                                .textInputAutocapitalization(.never)
                                Button {
                                    showPassword.toggle()
                                } label: {
                                    Image(systemName: showPassword ? "eye.slash" : "eye")
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .padding(12)
                            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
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
                        Button {
                            Task {
                                await authManager.signInWithEmail(
                                    serverURL: serverURL,
                                    email: email,
                                    password: password
                                )
                            }
                        } label: {
                            HStack {
                                if authManager.isBusy {
                                    ProgressView()
                                        .tint(.white)
                                }
                                Text("登录")
                                    .fontWeight(.semibold)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                        .disabled(authManager.isBusy)

                        Button {
                            authManager.signInWithBrowser(serverURL: serverURL)
                        } label: {
                            Label("使用浏览器 / Google 登录", systemImage: "globe")
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.large)
                        .disabled(authManager.isBusy)
                    }

                    Text("登录后会话 Token 安全存储在系统 Keychain 中")
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 32)
            }
            .navigationBarHidden(true)
        }
    }
}
