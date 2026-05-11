import AuthenticationServices
import CryptoKit
import FacebookCore
import FacebookLogin
import Foundation
import OSLog
import Security
import UIKit

@MainActor
protocol CallbackURLAuthenticating {
    func authenticate(url: URL, callbackScheme: String) async throws -> URL
}

@MainActor
protocol SocialCallbackURLAuthenticating {
    func authenticate(url: URL, callbackScheme: String) async throws -> URL
    func handleIncomingURL(_ url: URL) -> Bool
}

@MainActor
protocol WorkOSAuthenticating {
    func authenticate(
        configuration: AppConfiguration,
        intent: AuthIntent
    ) async throws -> NativeAuthSession
}

@MainActor
protocol FacebookNativeAuthenticating {
    func authenticate(configuration: FacebookNativeConfiguration) async throws -> String
}

@MainActor
final class WorkOSAuthenticator: NSObject, WorkOSAuthenticating {
    private let apiClient: any StudioAPI
    private let callbackAuthenticator: any CallbackURLAuthenticating
    private let logger = Logger(subsystem: "com.settro.SettroStudioMobile", category: "auth")

    init(
        apiClient: any StudioAPI,
        callbackAuthenticator: any CallbackURLAuthenticating = CallbackURLAuthenticator()
    ) {
        self.apiClient = apiClient
        self.callbackAuthenticator = callbackAuthenticator
    }

    func authenticate(
        configuration: AppConfiguration,
        intent: AuthIntent
    ) async throws -> NativeAuthSession {
        let transaction = try NativeAuthorizationTransaction(callbackScheme: configuration.callbackScheme)
        let mode: String
        let restaurantName: String?
        let referralCode: String?

        switch intent {
        case .signIn:
            mode = "signin"
            restaurantName = nil
            referralCode = nil
        case .signUp(let providedRestaurantName, let providedReferralCode):
            mode = "signup"
            restaurantName = providedRestaurantName
            referralCode = providedReferralCode
        }
        logger.debug(
            "Native auth stage=authorize_request_start traceID=\(transaction.traceID, privacy: .public) callbackTarget=\(transaction.callbackTarget.absoluteString, privacy: .public) mode=\(mode, privacy: .public)"
        )
        let authorizationStart = try await apiClient.startNativeAuthorization(
            codeChallenge: transaction.codeChallenge,
            state: transaction.state,
            callbackTarget: transaction.callbackTarget.absoluteString,
            traceID: transaction.traceID,
            mode: mode,
            restaurantName: restaurantName,
            referralCode: referralCode,
            loginHint: nil
        )
        logger.debug(
            "Native auth stage=authorize_request_succeeded traceID=\(transaction.traceID, privacy: .public) authHost=\(authorizationStart.url.host() ?? "unknown", privacy: .public)"
        )
        logger.debug(
            "Native auth stage=browser_session_start traceID=\(transaction.traceID, privacy: .public) callbackScheme=\(configuration.callbackScheme, privacy: .public)"
        )
        let callbackURL = try await callbackAuthenticator.authenticate(
            url: authorizationStart.url,
            callbackScheme: configuration.callbackScheme
        )
        let callbackPayload = AuthenticationCallbackPayload(url: callbackURL)
        logger.debug(
            "Native auth stage=browser_callback_received traceID=\(transaction.traceID, privacy: .public) callbackHost=\(callbackURL.host() ?? "", privacy: .public) hasCode=\(callbackPayload.code != nil, privacy: .public) hasError=\(callbackPayload.errorDescription != nil, privacy: .public)"
        )

        if let errorDescription = callbackPayload.errorDescription {
            throw WorkOSAuthenticatorError.callbackFailure(errorDescription)
        }

        guard let code = callbackPayload.code, !code.isEmpty else {
            throw WorkOSAuthenticatorError.missingAuthorizationCode
        }

        guard callbackPayload.state == transaction.state else {
            throw WorkOSAuthenticatorError.stateMismatch
        }

        logger.debug(
            "Native auth stage=token_exchange_start traceID=\(transaction.traceID, privacy: .public) callbackTarget=\(transaction.callbackTarget.absoluteString, privacy: .public)"
        )
        let tokenResponse = try await apiClient.exchangeNativeAuthorizationCode(
            code: code,
            codeVerifier: transaction.codeVerifier,
            callbackTarget: transaction.callbackTarget.absoluteString,
            authState: callbackPayload.authState
        )
        logger.debug(
            "Native auth stage=token_exchange_succeeded traceID=\(transaction.traceID, privacy: .public) sessionIdPresent=\(!tokenResponse.sessionId.isEmpty, privacy: .public)"
        )

        return NativeAuthSession(
            accessToken: tokenResponse.accessToken,
            refreshToken: tokenResponse.refreshToken,
            sessionId: tokenResponse.sessionId
        )
    }
}

@MainActor
final class FacebookNativeAuthenticator: FacebookNativeAuthenticating {
    private static let requestedPermissions = [
        "pages_show_list",
        "business_management",
        "pages_messaging",
        "pages_read_engagement",
        "pages_manage_metadata",
        "pages_manage_posts",
        "publish_video",
    ]

    private let logger = Logger(subsystem: "com.settro.SettroStudioMobile", category: "facebook-auth")

    func authenticate(configuration: FacebookNativeConfiguration) async throws -> String {
        configureSDK(using: configuration)
        guard Self.canAttemptNativeFacebookLogin else {
            throw FacebookNativeAuthenticationError.facebookAppRequired
        }

        let loginManager = LoginManager(defaultAudience: .everyone)
        guard let loginConfiguration = LoginConfiguration(
            permissions: Self.requestedPermissions,
            tracking: .enabled,
            nonce: UUID().uuidString,
            appSwitch: .enabled
        ) else {
            throw FacebookNativeAuthenticationError.invalidLoginConfiguration
        }

        logger.debug("Facebook native login starting")

        return try await withCheckedThrowingContinuation { continuation in
            loginManager.logIn(
                viewController: nil,
                configuration: loginConfiguration
            ) { result in
                switch result {
                case .cancelled:
                    continuation.resume(throwing: FacebookNativeAuthenticationError.cancelled)
                case .failed(let error):
                    continuation.resume(
                        throwing: FacebookNativeAuthenticationError.failed(error)
                    )
                case .success(let granted, let declined, let token):
                    let grantedNames = Set(granted.map(\.name))
                    let declinedNames = Set(declined.map(\.name))
                    let missingPermissions = Self.requestedPermissions.filter {
                        !grantedNames.contains($0) || declinedNames.contains($0)
                    }

                    guard let tokenString = token?.tokenString.trimmingCharacters(in: .whitespacesAndNewlines),
                          !tokenString.isEmpty else {
                        continuation.resume(
                            throwing: FacebookNativeAuthenticationError.missingAccessToken
                        )
                        return
                    }

                    guard missingPermissions.isEmpty else {
                        continuation.resume(
                            throwing: FacebookNativeAuthenticationError.permissionsDenied(
                                missingPermissions
                            )
                        )
                        return
                    }

                    continuation.resume(returning: tokenString)
                }
            }
        }
    }

    private func configureSDK(using configuration: FacebookNativeConfiguration) {
        Settings.shared.appID = configuration.appID
        Settings.shared.clientToken = configuration.clientToken

        if let displayName = Bundle.main.object(forInfoDictionaryKey: "FacebookDisplayName") as? String,
           !displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            Settings.shared.displayName = displayName
        }
    }

    private static var canAttemptNativeFacebookLogin: Bool {
        let facebookAppURL = URL(string: "fbapi://")!
        let facebookAuthURL = URL(string: "fbauth2://")!
        return UIApplication.shared.canOpenURL(facebookAppURL)
            && UIApplication.shared.canOpenURL(facebookAuthURL)
    }
}

@MainActor
final class CallbackURLAuthenticator: NSObject, CallbackURLAuthenticating {
    private var activeSession: ASWebAuthenticationSession?
    private var activeAnchorProvider: AuthenticationAnchorProvider?
    private let logger = Logger(subsystem: "com.settro.SettroStudioMobile", category: "auth")

    func authenticate(url: URL, callbackScheme: String) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(
                url: url,
                callbackURLScheme: callbackScheme
            ) { callbackURL, error in
                self.activeSession = nil
                self.activeAnchorProvider = nil

                if let error {
                    self.logger.error(
                        "Native auth stage=browser_session_completed_with_error domain=\((error as NSError).domain, privacy: .public) code=\((error as NSError).code, privacy: .public)"
                    )
                    continuation.resume(throwing: error)
                    return
                }

                guard let callbackURL else {
                    self.logger.error("Native auth stage=browser_session_completed_without_callback")
                    continuation.resume(throwing: WorkOSAuthenticatorError.missingCallbackURL)
                    return
                }

                continuation.resume(returning: callbackURL)
            }

            let anchorProvider = AuthenticationAnchorProvider()
            activeSession = session
            activeAnchorProvider = anchorProvider
            session.presentationContextProvider = anchorProvider
            session.prefersEphemeralWebBrowserSession = false
            let didStart = session.start()

            if !didStart {
                activeSession = nil
                activeAnchorProvider = nil
                logger.error("Native auth stage=browser_session_start_failed")
                continuation.resume(throwing: WorkOSAuthenticatorError.failedToStartSession)
            }
        }
    }
}

@MainActor
protocol ExternalURLOpening {
    func open(_ url: URL) async -> Bool
}

@MainActor
struct SystemExternalURLOpener: ExternalURLOpening {
    func open(_ url: URL) async -> Bool {
        await withCheckedContinuation { continuation in
            UIApplication.shared.open(url, options: [:]) { success in
                continuation.resume(returning: success)
            }
        }
    }
}

@MainActor
final class MockFacebookNativeAuthenticator: FacebookNativeAuthenticating {
    private let userAccessToken: String

    init(userAccessToken: String = "mock-facebook-user-token") {
        self.userAccessToken = userAccessToken
    }

    func authenticate(configuration: FacebookNativeConfiguration) async throws -> String {
        userAccessToken
    }
}

@MainActor
final class SocialCallbackURLAuthenticator: SocialCallbackURLAuthenticating {
    private let externalURLOpener: any ExternalURLOpening
    private let logger = Logger(subsystem: "com.settro.SettroStudioMobile", category: "social-auth")
    private var pendingCallbackScheme: String?
    private var pendingContinuation: CheckedContinuation<URL, Error>?

    init(externalURLOpener: any ExternalURLOpening = SystemExternalURLOpener()) {
        self.externalURLOpener = externalURLOpener
    }

    func authenticate(url: URL, callbackScheme: String) async throws -> URL {
        if pendingContinuation != nil {
            throw SocialCallbackAuthenticatorError.callbackAlreadyInProgress
        }

        pendingCallbackScheme = callbackScheme.lowercased()

        return try await withCheckedThrowingContinuation { continuation in
            pendingContinuation = continuation

            Task {
                let didOpen = await externalURLOpener.open(url)
                guard didOpen else {
                    logger.error("Social auth stage=browser_open_failed url=\(url.absoluteString, privacy: .public)")
                    finish(throwing: SocialCallbackAuthenticatorError.failedToOpenBrowser)
                    return
                }

                logger.debug(
                    "Social auth stage=browser_open_succeeded callbackScheme=\(callbackScheme, privacy: .public)"
                )
            }
        }
    }

    func handleIncomingURL(_ url: URL) -> Bool {
        guard
            let expectedCallbackScheme = pendingCallbackScheme,
            let continuation = pendingContinuation
        else {
            return false
        }

        guard
            url.scheme?.lowercased() == expectedCallbackScheme,
            url.host?.lowercased() == "social"
        else {
            return false
        }

        pendingCallbackScheme = nil
        pendingContinuation = nil
        continuation.resume(returning: url)
        return true
    }

    private func finish(throwing error: Error) {
        guard let continuation = pendingContinuation else {
            return
        }

        pendingCallbackScheme = nil
        pendingContinuation = nil
        continuation.resume(throwing: error)
    }
}

@MainActor
final class MockCallbackURLAuthenticator: CallbackURLAuthenticating, SocialCallbackURLAuthenticating, CloverPOSCallbackURLAuthenticating {
    func authenticate(url: URL, callbackScheme: String) async throws -> URL {
        let absolute = url.absoluteString.lowercased()
        if absolute.contains("/api/social/facebook/connect") || absolute.contains("facebook.com") {
            return URL(
                string: "\(callbackScheme)://social/facebook?social=facebook_select_page&pendingSessionId=pending_facebook_session"
            )!
        }
        if absolute.contains("/api/social/instagram/connect") || absolute.contains("instagram.com") {
            return URL(
                string: "\(callbackScheme)://social/instagram?social=instagram_connected"
            )!
        }
        if absolute.contains("billing.example.com") {
            return URL(
                string: "\(callbackScheme)://billing?billing=success"
            )!
        }
        if absolute.contains("connect.example.com/square") {
            return URL(
                string: "\(callbackScheme)://pos/square?provider=square&flow=onboarding"
            )!
        }
        if absolute.contains("connect.example.com/clover") {
            return URL(
                string: "\(callbackScheme)://pos/clover?provider=clover&flow=onboarding"
            )!
        }
        let state = URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?
            .first(where: { $0.name == "state" })?
            .value ?? "mock-state"
        return URL(
            string: "\(callbackScheme)://auth?code=mock-authorization-code&state=\(state)&auth_state=\(state)"
        )!
    }

    func authenticate(
        url: URL,
        redirectURL: URL,
        expectedState: String
    ) async throws -> URL {
        var components = URLComponents(
            url: redirectURL,
            resolvingAgainstBaseURL: false
        )!
        components.queryItems = [
            URLQueryItem(name: "merchant_id", value: "merchant_123"),
            URLQueryItem(name: "client_id", value: "clover-app-id"),
            URLQueryItem(name: "code", value: "mock-clover-authorization-code"),
            URLQueryItem(name: "state", value: expectedState),
        ]
        return components.url!
    }

    func handleIncomingURL(_ url: URL) -> Bool {
        false
    }
}

enum WorkOSAuthenticatorError: LocalizedError {
    case missingCallbackURL
    case missingAuthorizationCode
    case callbackFailure(String)
    case failedToStartSession
    case stateMismatch

    var errorDescription: String? {
        switch self {
        case .missingCallbackURL:
            return "The authentication session finished without returning to the app."
        case .missingAuthorizationCode:
            return "The callback URL did not include an authorization code."
        case .callbackFailure(let description):
            return description
        case .failedToStartSession:
            return "The authentication session could not be started."
        case .stateMismatch:
            return "The authentication session returned an invalid state value."
        }
    }
}

enum SocialCallbackAuthenticatorError: LocalizedError {
    case callbackAlreadyInProgress
    case failedToOpenBrowser

    var errorDescription: String? {
        switch self {
        case .callbackAlreadyInProgress:
            return "Finish the current social connection before starting another one."
        case .failedToOpenBrowser:
            return "Settro could not open Safari for the social connection."
        }
    }
}

enum FacebookNativeAuthenticationError: LocalizedError {
    case facebookAppRequired
    case invalidLoginConfiguration
    case cancelled
    case missingAccessToken
    case permissionsDenied([String])
    case failed(Error)

    var errorDescription: String? {
        switch self {
        case .facebookAppRequired:
            return "Install the Facebook app on this iPhone to connect Facebook in Settro."
        case .invalidLoginConfiguration:
            return "Settro is missing the Facebook iOS configuration required for native connection."
        case .cancelled:
            return "Facebook connection was cancelled before Settro received access."
        case .missingAccessToken:
            return "Facebook did not return a usable access token to Settro."
        case .permissionsDenied(let permissions):
            return "Approve all requested Facebook Page permissions and try again. Missing: \(permissions.joined(separator: ", "))."
        case .failed:
            return "Settro couldn’t finish the native Facebook sign-in."
        }
    }
}

struct AuthenticationCallbackPayload {
    let code: String?
    let state: String?
    let authState: String?
    let errorDescription: String?

    init(url: URL) {
        let queryItems = url.settroQueryItems
        code = queryItems.first(where: { $0.name == "code" })?.value
        state = queryItems.first(where: { $0.name == "state" })?.value
        authState = queryItems.first(where: { $0.name == "auth_state" })?.value

        if let description = queryItems.first(where: { $0.name == "error_description" })?.value,
           !description.isEmpty {
            errorDescription = description
        } else {
            errorDescription = queryItems.first(where: { $0.name == "error" })?.value
        }
    }
}

private struct NativeAuthorizationTransaction {
    let state: String
    let traceID: String
    let codeVerifier: String
    let codeChallenge: String
    let callbackTarget: URL

    init(callbackScheme: String) throws {
        let normalizedScheme = callbackScheme.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let callbackTarget = URL(string: "\(normalizedScheme)://auth") else {
            throw WorkOSAuthenticatorError.missingCallbackURL
        }

        let codeVerifier = Self.randomURLSafeString(byteCount: 32)
        self.state = Self.randomURLSafeString(byteCount: 16)
        self.traceID = UUID().uuidString.lowercased()
        self.codeVerifier = codeVerifier
        self.codeChallenge = Self.codeChallenge(for: codeVerifier)
        self.callbackTarget = callbackTarget
    }

    private static func randomURLSafeString(byteCount: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: byteCount)
        let status = SecRandomCopyBytes(kSecRandomDefault, byteCount, &bytes)
        guard status == errSecSuccess else {
            fatalError("SecRandomCopyBytes failed with status \(status)")
        }

        return Data(bytes)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func codeChallenge(for codeVerifier: String) -> String {
        let digest = SHA256.hash(data: Data(codeVerifier.utf8))
        return Data(digest)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

struct SocialAuthenticationCallbackPayload {
    let social: String?
    let pendingSessionID: String?
    let errorCode: String?
    let details: String?

    init(url: URL) {
        let queryItems = url.settroQueryItems
        social = queryItems.first(where: { $0.name == "social" })?.value
        pendingSessionID = queryItems.first(where: { $0.name == "pendingSessionId" })?.value
        errorCode = queryItems.first(where: { $0.name == "error" })?.value
        details = queryItems.first(where: { $0.name == "details" })?.value
    }
}

private final class AuthenticationAnchorProvider: NSObject, ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared
            .connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }
}

extension URL {
    var settroQueryItems: [URLQueryItem] {
        var combinedItems = URLComponents(
            url: self,
            resolvingAgainstBaseURL: false
        )?.queryItems ?? []

        if let fragment = URLComponents(
            string: "https://settro.local?\(fragment ?? "")"
        )?.queryItems {
            combinedItems.append(contentsOf: fragment)
        }

        return combinedItems
    }
}
