import Foundation

struct PersistedAppStateSnapshot: Codable, Equatable {
    let version: Int
    let accountState: MobileAccountState
    let projects: [StudioProject]
    let quota: StudioQuota?

    init(
        version: Int = 1,
        accountState: MobileAccountState,
        projects: [StudioProject],
        quota: StudioQuota?
    ) {
        self.version = version
        self.accountState = accountState
        self.projects = projects
        self.quota = quota
    }
}

protocol AppStateStoring {
    func loadSnapshot() -> PersistedAppStateSnapshot?
    func saveSnapshot(_ snapshot: PersistedAppStateSnapshot) throws
    func clear()
}

struct AppStateStore: AppStateStoring {
    private let fileManager: FileManager
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()
    private let fileURL: URL

    init(
        fileManager: FileManager = .default,
        baseDirectoryURL: URL? = nil
    ) {
        self.fileManager = fileManager
        let rootURL = baseDirectoryURL
            ?? fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
                .appendingPathComponent("SettroStudioMobile", isDirectory: true)
        self.fileURL = rootURL.appendingPathComponent("app-state-v1.json", isDirectory: false)
    }

    func loadSnapshot() -> PersistedAppStateSnapshot? {
        guard let data = try? Data(contentsOf: fileURL) else {
            return nil
        }

        guard let snapshot = try? decoder.decode(PersistedAppStateSnapshot.self, from: data),
              snapshot.version == 1 else {
            return nil
        }

        return snapshot
    }

    func saveSnapshot(_ snapshot: PersistedAppStateSnapshot) throws {
        let directoryURL = fileURL.deletingLastPathComponent()
        try fileManager.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        let data = try encoder.encode(snapshot)
        try data.write(to: fileURL, options: [.atomic])
    }

    func clear() {
        try? fileManager.removeItem(at: fileURL)
    }
}

final class InMemoryAppStateStore: AppStateStoring {
    private var snapshot: PersistedAppStateSnapshot?

    init(snapshot: PersistedAppStateSnapshot? = nil) {
        self.snapshot = snapshot
    }

    func loadSnapshot() -> PersistedAppStateSnapshot? {
        snapshot
    }

    func saveSnapshot(_ snapshot: PersistedAppStateSnapshot) throws {
        self.snapshot = snapshot
    }

    func clear() {
        snapshot = nil
    }
}
