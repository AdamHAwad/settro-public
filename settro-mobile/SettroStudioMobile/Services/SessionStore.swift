import Foundation
import Security

struct NativeAuthSession: Codable, Equatable {
    let version: Int
    let accessToken: String
    let refreshToken: String
    let sessionId: String
    let accessTokenExpiresAt: Date?

    init(
        version: Int = 2,
        accessToken: String,
        refreshToken: String,
        sessionId: String,
        accessTokenExpiresAt: Date? = nil
    ) {
        self.version = version
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.sessionId = sessionId
        self.accessTokenExpiresAt = accessTokenExpiresAt ?? WorkOSAccessTokenClaims(accessToken: accessToken)?.expiresAt
    }

    var isAccessTokenExpiringSoon: Bool {
        guard let accessTokenExpiresAt else {
            return false
        }

        return accessTokenExpiresAt.timeIntervalSinceNow <= 300
    }
}

struct WorkOSAccessTokenClaims: Equatable {
    let sessionId: String?
    let expiresAt: Date?

    init?(accessToken: String) {
        let segments = accessToken.split(separator: ".")
        guard segments.count >= 2 else {
            return nil
        }

        guard
            let payloadData = Data(base64URLSegment: String(segments[1])),
            let payload = try? JSONSerialization.jsonObject(with: payloadData) as? [String: Any]
        else {
            return nil
        }

        if let sessionId = payload["sid"] as? String, !sessionId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            self.sessionId = sessionId
        } else {
            self.sessionId = nil
        }

        if let timestamp = payload["exp"] as? TimeInterval {
            self.expiresAt = Date(timeIntervalSince1970: timestamp)
        } else if let timestamp = payload["exp"] as? NSNumber {
            self.expiresAt = Date(timeIntervalSince1970: timestamp.doubleValue)
        } else {
            self.expiresAt = nil
        }
    }
}

protocol SessionStoring {
    func loadSession() -> NativeAuthSession?
    func loadLegacyAccessToken() -> String?
    func saveSession(_ session: NativeAuthSession) throws
    func clear()
}

struct SessionStore: SessionStoring {
    private let service = "com.settro.studiomobile.session"
    private let sessionAccount = "native-auth-session-v2"
    private let legacyAccessTokenAccount = "access-token"
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    func loadSession() -> NativeAuthSession? {
        guard
            let data = loadData(account: sessionAccount),
            let session = try? decoder.decode(NativeAuthSession.self, from: data),
            session.version == 2
        else {
            return nil
        }

        return session
    }

    func loadLegacyAccessToken() -> String? {
        guard
            let data = loadData(account: legacyAccessTokenAccount),
            let token = String(data: data, encoding: .utf8),
            !token.isEmpty
        else {
            return nil
        }

        return token
    }

    func saveSession(_ session: NativeAuthSession) throws {
        let normalizedSession = NativeAuthSession(
            accessToken: session.accessToken,
            refreshToken: session.refreshToken,
            sessionId: session.sessionId,
            accessTokenExpiresAt: session.accessTokenExpiresAt
        )
        let data = try encoder.encode(normalizedSession)
        try upsertItem(data: data, account: sessionAccount)
        deleteItem(account: legacyAccessTokenAccount)
    }

    func clear() {
        deleteItem(account: sessionAccount)
        deleteItem(account: legacyAccessTokenAccount)
    }

    private func loadData(account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else {
            return nil
        }

        return data
    }

    private func upsertItem(data: Data, account: String) throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]

        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]

        let updateStatus = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if updateStatus == errSecItemNotFound {
            var createQuery = query
            createQuery[kSecValueData as String] = data
            createQuery[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            let createStatus = SecItemAdd(createQuery as CFDictionary, nil)
            guard createStatus == errSecSuccess else {
                throw SessionStoreError.unhandledStatus(createStatus)
            }
            return
        }

        guard updateStatus == errSecSuccess else {
            throw SessionStoreError.unhandledStatus(updateStatus)
        }
    }

    private func deleteItem(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}

final class InMemorySessionStore: SessionStoring {
    private var session: NativeAuthSession?
    private var legacyAccessToken: String?

    init(session: NativeAuthSession? = nil, legacyAccessToken: String? = nil) {
        self.session = session
        self.legacyAccessToken = legacyAccessToken
    }

    func loadSession() -> NativeAuthSession? {
        session
    }

    func loadLegacyAccessToken() -> String? {
        legacyAccessToken
    }

    func saveSession(_ session: NativeAuthSession) throws {
        self.session = session
        legacyAccessToken = nil
    }

    func clear() {
        session = nil
        legacyAccessToken = nil
    }
}

enum SessionStoreError: LocalizedError {
    case unhandledStatus(OSStatus)

    var errorDescription: String? {
        switch self {
        case .unhandledStatus(let status):
            return "Keychain failed with status \(status)."
        }
    }
}

private extension Data {
    init?(base64URLSegment: String) {
        var normalized = base64URLSegment
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")

        let remainder = normalized.count % 4
        if remainder != 0 {
            normalized.append(String(repeating: "=", count: 4 - remainder))
        }

        self.init(base64Encoded: normalized)
    }
}
