import Foundation

struct FacebookNativeConfiguration: Equatable {
    let appID: String
    let clientToken: String
}

struct AppConfiguration: Equatable {
    let apiBaseURL: URL
    let authStartURL: URL
    let callbackScheme: String
    let facebookNativeConfiguration: FacebookNativeConfiguration?
    let cloverRedirectURL: URL?

    static func load(from bundle: Bundle = .main) -> Result<AppConfiguration, AppConfigurationError> {
        guard
            let apiBaseURLString = bundle.object(forInfoDictionaryKey: "SETTRO_API_BASE_URL") as? String,
            let apiBaseURL = URL(string: apiBaseURLString),
            let authStartURLString = bundle.object(forInfoDictionaryKey: "SETTRO_AUTH_START_URL") as? String,
            let authStartURL = URL(string: authStartURLString),
            let callbackScheme = bundle.object(forInfoDictionaryKey: "SETTRO_CALLBACK_SCHEME") as? String,
            !callbackScheme.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else {
            return .failure(.missingRequiredKeys)
        }

        return .success(
            AppConfiguration(
                apiBaseURL: apiBaseURL,
                authStartURL: authStartURL,
                callbackScheme: callbackScheme,
                facebookNativeConfiguration: loadFacebookNativeConfiguration(from: bundle),
                cloverRedirectURL: loadCloverRedirectURL(from: bundle)
            )
        )
    }

    private static func loadFacebookNativeConfiguration(
        from bundle: Bundle
    ) -> FacebookNativeConfiguration? {
        let appID = normalizedInfoDictionaryString("FacebookAppID", bundle: bundle)
        let clientToken = normalizedInfoDictionaryString("FacebookClientToken", bundle: bundle)

        guard let appID, let clientToken else {
            return nil
        }

        return FacebookNativeConfiguration(
            appID: appID,
            clientToken: clientToken
        )
    }

    private static func normalizedInfoDictionaryString(
        _ key: String,
        bundle: Bundle
    ) -> String? {
        guard let rawValue = bundle.object(forInfoDictionaryKey: key) as? String else {
            return nil
        }

        let trimmedValue = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmedValue.isEmpty ? nil : trimmedValue
    }

    private static func loadCloverRedirectURL(from bundle: Bundle) -> URL? {
        guard let rawValue = normalizedInfoDictionaryString(
            "SETTRO_CLOVER_REDIRECT_URL",
            bundle: bundle
        ) else {
            return nil
        }

        guard let url = URL(string: rawValue), url.scheme?.lowercased() == "https" else {
            return nil
        }

        return url
    }
}

enum AppConfigurationError: LocalizedError, Equatable {
    case missingRequiredKeys

    var errorDescription: String? {
        switch self {
        case .missingRequiredKeys:
            return "Add SETTRO_API_BASE_URL, SETTRO_AUTH_START_URL, and SETTRO_CALLBACK_SCHEME to Info.plist before enabling native sign-in."
        }
    }
}
