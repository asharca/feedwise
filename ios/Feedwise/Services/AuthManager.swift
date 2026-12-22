import AuthenticationServices
import Foundation
import Observation
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

@MainActor
@Observable
final class AuthManager: NSObject {
    enum State: Equatable {
        case checking
        case unauthenticated
        case authenticated(MobileUserDTO)
    }

    private(set) var state: State = .checking
    private(set) var serverURL: String = AppPreferences.serverURL
    private(set) var isBusy: Bool = false
    var errorMessage: String?

    let apiClient: APIClient
    private var webAuthSession: ASWebAuthenticationSession?

    init(apiClient: APIClient = APIClient()) {
        self.apiClient = apiClient
        super.init()
    }

    var currentUser: MobileUserDTO? {
        if case .authenticated(let user) = state { return user }
        return nil
    }

    func bootstrap() async {
        serverURL = AppPreferences.serverURL
        guard let token = KeychainStore.loadToken(), !token.isEmpty else {
            state = .unauthenticated
            return
        }
        state = AppPreferences.currentUser.map(State.authenticated) ?? .checking
        do {
            let me = try await apiClient.fetchMe()
            SharedStore.saveSharedCredentials(serverURL: serverURL, token: token)
            didAuthenticate(me.user)
        } catch APIError.unauthorized {
            KeychainStore.clearToken()
            SharedStore.clearSharedCredentials()
            AppPreferences.currentUser = nil
            state = .unauthenticated
        } catch {
            // Stay logged in offline if we have a saved token and server is temporarily unreachable.
            guard currentUser == nil else { return }
            state = .authenticated(
                MobileUserDTO(id: "offline", name: "离线模式", email: serverURL, image: nil)
            )
        }
    }

    private func didAuthenticate(_ user: MobileUserDTO) {
        AppPreferences.currentUser = user
        state = .authenticated(user)
    }

    func signInWithEmail(serverURL rawURL: String, email: String, password: String) async {
        let normalized = AppPreferences.normalizeServerURL(rawURL)
        guard !normalized.isEmpty, !email.trimmingCharacters(in: .whitespaces).isEmpty, !password.isEmpty else {
            errorMessage = "请填写服务器地址、邮箱和密码"
            return
        }

        isBusy = true
        errorMessage = nil
        defer { isBusy = false }

        do {
            let token = try await apiClient.signInWithEmail(
                serverURL: normalized,
                email: email.trimmingCharacters(in: .whitespaces),
                password: password
            )
            AppPreferences.serverURL = normalized
            self.serverURL = normalized
            KeychainStore.saveToken(token)
            SharedStore.saveSharedCredentials(serverURL: normalized, token: token)
            let me = try await apiClient.fetchMe()
            didAuthenticate(me.user)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func signInWithBrowser(serverURL rawURL: String) {
        let normalized = AppPreferences.normalizeServerURL(rawURL)
        guard let url = URL(string: "\(normalized)/api/mobile/auth/handoff?callback=feedwise://auth-callback") else {
            errorMessage = "服务器地址无效"
            return
        }

        isBusy = true
        errorMessage = nil

        let session = ASWebAuthenticationSession(
            url: url,
            callbackURLScheme: "feedwise"
        ) { [weak self] callbackURL, error in
            Task { @MainActor in
                guard let self else { return }
                self.isBusy = false
                if let error {
                    if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                        return
                    }
                    self.errorMessage = "浏览器登录失败：\(error.localizedDescription)"
                    return
                }
                guard let callbackURL,
                      let fragment = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)?.fragment,
                      let tokenItem = fragment
                          .split(separator: "&")
                          .first(where: { $0.hasPrefix("token=") }),
                      let token = tokenItem.dropFirst("token=".count).removingPercentEncoding,
                      !token.isEmpty
                else {
                    self.errorMessage = "未从登录回调中获取到 Token"
                    return
                }
                AppPreferences.serverURL = normalized
                self.serverURL = normalized
                KeychainStore.saveToken(token)
                SharedStore.saveSharedCredentials(serverURL: normalized, token: token)
                do {
                    let me = try await self.apiClient.fetchMe()
                    self.didAuthenticate(me.user)
                } catch {
                    KeychainStore.clearToken()
                    SharedStore.clearSharedCredentials()
                    self.errorMessage = error.localizedDescription
                }
            }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = false
        self.webAuthSession = session
        session.start()
    }

    func signOut() {
        KeychainStore.clearToken()
        SharedStore.clearSharedCredentials()
        AppPreferences.resetSyncState()
        AppPreferences.currentUser = nil
        state = .unauthenticated
        errorMessage = nil
    }
}

extension AuthManager: ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        #if os(iOS)
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow) ?? ASPresentationAnchor()
        #elseif os(macOS)
        NSApp?.keyWindow ?? NSApp?.windows.first ?? ASPresentationAnchor()
        #endif
    }
}
