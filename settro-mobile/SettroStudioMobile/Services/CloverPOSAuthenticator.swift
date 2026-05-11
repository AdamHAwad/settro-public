import CryptoKit
import Foundation
import OSLog
import Security
import UIKit

@MainActor
protocol CloverPOSCallbackURLAuthenticating {
    func authenticate(
        url: URL,
        redirectURL: URL,
        expectedState: String
    ) async throws -> URL
    func handleIncomingURL(_ url: URL) -> Bool
}

@MainActor
final class CloverPOSCallbackURLAuthenticator: CloverPOSCallbackURLAuthenticating {
    private struct PendingCallbackContext {
        let redirectURL: URL
        let expectedState: String
    }

    private let externalURLOpener: any ExternalURLOpening
    private let logger = Logger(
        subsystem: "com.settro.SettroStudioMobile",
        category: "clover-pos-auth"
    )
    private var pendingContext: PendingCallbackContext?
    private var pendingContinuation: CheckedContinuation<URL, Error>?

    init(externalURLOpener: any ExternalURLOpening = SystemExternalURLOpener()) {
        self.externalURLOpener = externalURLOpener
    }

    func authenticate(
        url: URL,
        redirectURL: URL,
        expectedState: String
    ) async throws -> URL {
        if pendingContinuation != nil {
            throw CloverPOSCallbackAuthenticatorError.callbackAlreadyInProgress
        }

        let normalizedExpectedState = expectedState.trimmingCharacters(
            in: .whitespacesAndNewlines
        )
        guard !normalizedExpectedState.isEmpty else {
            throw CloverPOSCallbackAuthenticatorError.stateMismatch
        }

        pendingContext = PendingCallbackContext(
            redirectURL: redirectURL,
            expectedState: normalizedExpectedState
        )

        return try await withCheckedThrowingContinuation { continuation in
            pendingContinuation = continuation

            Task {
                let didOpen = await externalURLOpener.open(url)
                guard didOpen else {
                    logger.error(
                        "Clover POS auth stage=browser_open_failed url=\(url.absoluteString, privacy: .public)"
                    )
                    finish(throwing: CloverPOSCallbackAuthenticatorError.failedToOpenBrowser)
                    return
                }

                logger.debug(
                    "Clover POS auth stage=browser_open_succeeded redirectURL=\(redirectURL.absoluteString, privacy: .public)"
                )
            }
        }
    }

    func handleIncomingURL(_ url: URL) -> Bool {
        guard let context = pendingContext else {
            return false
        }

        let normalizedCallback = CloverPOSAuthenticationCallbackPayload(url: url)
        guard matchesExpectedRedirect(url: url, redirectURL: context.redirectURL) else {
            finish(throwing: CloverPOSCallbackAuthenticatorError.invalidRedirect)
            return true
        }

        if let errorDescription = normalizedCallback.errorDescription {
            finish(
                throwing: CloverPOSCallbackAuthenticatorError.callbackFailure(
                    errorDescription
                )
            )
            return true
        }

        guard let state = normalizedCallback.state, state == context.expectedState else {
            finish(throwing: CloverPOSCallbackAuthenticatorError.stateMismatch)
            return true
        }

        guard let code = normalizedCallback.code, !code.isEmpty else {
            finish(throwing: CloverPOSCallbackAuthenticatorError.missingAuthorizationCode)
            return true
        }

        logger.debug(
            "Clover POS auth stage=callback_received host=\(url.host() ?? "", privacy: .public) path=\(url.path, privacy: .public) hasCode=\(!code.isEmpty, privacy: .public)"
        )
        finish(returning: url)
        return true
    }

    private func matchesExpectedRedirect(url: URL, redirectURL: URL) -> Bool {
        guard
            url.scheme?.lowercased() == redirectURL.scheme?.lowercased(),
            url.host?.lowercased() == redirectURL.host?.lowercased()
        else {
            return false
        }

        return url.path == redirectURL.path
    }

    private func finish(returning url: URL) {
        guard let continuation = pendingContinuation else {
            return
        }

        pendingContext = nil
        pendingContinuation = nil
        continuation.resume(returning: url)
    }

    private func finish(throwing error: Error) {
        guard let continuation = pendingContinuation else {
            return
        }

        pendingContext = nil
        pendingContinuation = nil
        continuation.resume(throwing: error)
    }
}

struct CloverPOSAuthorizationTransaction {
    let codeVerifier: String
    let codeChallenge: String

    init() {
        let codeVerifier = Self.randomURLSafeString(byteCount: 32)
        self.codeVerifier = codeVerifier
        self.codeChallenge = Self.codeChallenge(for: codeVerifier)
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

struct CloverPOSAuthenticationCallbackPayload {
    let code: String?
    let state: String?
    let merchantID: String?
    let clientID: String?
    let errorDescription: String?

    init(url: URL) {
        let queryItems = url.settroQueryItems
        code = queryItems.first(where: { $0.name == "code" })?.value
        state = queryItems.first(where: { $0.name == "state" })?.value
        merchantID =
            queryItems.first(where: { $0.name == "merchant_id" })?.value ??
            queryItems.first(where: { $0.name == "merchantId" })?.value
        clientID =
            queryItems.first(where: { $0.name == "client_id" })?.value ??
            queryItems.first(where: { $0.name == "clientId" })?.value

        if let description = queryItems.first(where: { $0.name == "error_description" })?.value,
           !description.isEmpty {
            errorDescription = description
        } else {
            errorDescription = queryItems.first(where: { $0.name == "error" })?.value
        }
    }
}

enum CloverPOSCallbackAuthenticatorError: LocalizedError {
    case callbackAlreadyInProgress
    case failedToOpenBrowser
    case invalidRedirect
    case missingAuthorizationCode
    case stateMismatch
    case callbackFailure(String)

    var errorDescription: String? {
        switch self {
        case .callbackAlreadyInProgress:
            return "Finish the current Clover connection before starting another one."
        case .failedToOpenBrowser:
            return "Settro could not open Clover in Safari."
        case .invalidRedirect:
            return "Clover returned to an unexpected Settro link."
        case .missingAuthorizationCode:
            return "Clover did not return an authorization code."
        case .stateMismatch:
            return "Clover returned an invalid state value."
        case .callbackFailure(let description):
            return description
        }
    }
}
