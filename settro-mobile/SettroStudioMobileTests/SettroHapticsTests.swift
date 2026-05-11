import XCTest
@testable import SettroStudioMobile

@MainActor
final class SettroHapticsTests: XCTestCase {
    func testGenerationReadyPatternMatchesPlan() {
        XCTAssertEqual(
            SettroHapticEvent.generationReady.customPattern,
            SettroCustomHapticPattern(events: [
                .transient(relativeTime: 0.00, intensity: 0.30, sharpness: 0.25),
                .transient(relativeTime: 0.05, intensity: 0.42, sharpness: 0.35),
                .transient(relativeTime: 0.10, intensity: 0.56, sharpness: 0.48),
                .transient(relativeTime: 0.15, intensity: 0.72, sharpness: 0.62),
                .transient(relativeTime: 0.21, intensity: 0.88, sharpness: 0.78),
                .transient(relativeTime: 0.27, intensity: 1.00, sharpness: 0.92),
                .continuous(relativeTime: 0.22, duration: 0.08, intensity: 0.18, sharpness: 0.24),
            ])
        )
    }

    func testPublishSuccessPatternMatchesPlan() {
        XCTAssertEqual(
            SettroHapticEvent.publishSuccess.customPattern,
            SettroCustomHapticPattern(events: [
                .transient(relativeTime: 0.00, intensity: 0.45, sharpness: 0.30),
                .transient(relativeTime: 0.09, intensity: 0.70, sharpness: 0.55),
                .transient(relativeTime: 0.18, intensity: 1.00, sharpness: 0.85),
                .continuous(relativeTime: 0.18, duration: 0.12, intensity: 0.20, sharpness: 0.15),
            ])
        )
    }

    func testGenerationPulsePatternStaysConsistentAcrossLongGenerations() {
        XCTAssertEqual(
            SettroHapticEvent.generationPulse(index: 0).customPattern,
            SettroHapticEvent.generationPulse(index: 12).customPattern
        )
        XCTAssertEqual(
            SettroHapticEvent.generationPulse(index: 0).customPattern,
            SettroCustomHapticPattern(events: [
                .transient(relativeTime: 0.00, intensity: 0.72, sharpness: 0.30),
                .transient(relativeTime: 0.12, intensity: 0.684, sharpness: 0.30),
                .transient(relativeTime: 0.24, intensity: 0.648, sharpness: 0.30),
                .transient(relativeTime: 0.36, intensity: 0.612, sharpness: 0.30),
                .transient(relativeTime: 0.48, intensity: 0.576, sharpness: 0.30),
            ])
        )
    }

    func testCustomPatternDoesNothingWhenCustomHapticsUnsupported() {
        var engineFactoryCallCount = 0
        let player = SystemHapticsPlayer(
            supportsCustomHaptics: { false },
            engineFactory: {
                engineFactoryCallCount += 1
                return FakeCoreHapticsPatternPlayer()
            }
        )

        player.play(.generationReady)

        XCTAssertEqual(engineFactoryCallCount, 0)
    }

    func testCustomPatternDoesNotCrashWhenEngineCreationFails() {
        let player = SystemHapticsPlayer(
            supportsCustomHaptics: { true },
            engineFactory: {
                throw FakeCoreHapticsError.creationFailed
            }
        )

        player.play(.generationReady)
    }

    func testCustomPatternDoesNotCrashWhenEngineStartFails() {
        let engine = FakeCoreHapticsPatternPlayer(startError: FakeCoreHapticsError.startFailed)
        let player = SystemHapticsPlayer(
            supportsCustomHaptics: { true },
            engineFactory: { engine }
        )

        player.play(.publishSuccess)

        XCTAssertEqual(engine.startCallCount, 1)
        XCTAssertEqual(engine.playCallCount, 0)
    }

    func testSelectionUsesSupplementalPatternWhenCoreHapticsAreAvailable() {
        let engine = FakeCoreHapticsPatternPlayer()
        let player = SystemHapticsPlayer(
            supportsCustomHaptics: { true },
            engineFactory: { engine }
        )

        player.play(.selection)

        XCTAssertEqual(engine.startCallCount, 1)
        XCTAssertEqual(engine.playCallCount, 1)
        XCTAssertHapticPatternsEqual(
            engine.playedPatterns,
            [
                SettroCustomHapticPattern(events: [
                    .transient(relativeTime: 0.00, intensity: 0.15, sharpness: 0.30),
                ]),
            ]
        )
    }

    func testNotificationUsesSupplementalPatternWhenCoreHapticsAreAvailable() {
        let engine = FakeCoreHapticsPatternPlayer()
        let player = SystemHapticsPlayer(
            supportsCustomHaptics: { true },
            engineFactory: { engine }
        )

        player.play(.notification(.error))

        XCTAssertEqual(engine.startCallCount, 1)
        XCTAssertEqual(engine.playCallCount, 1)
        XCTAssertHapticPatternsEqual(
            engine.playedPatterns,
            [
                SettroCustomHapticPattern(events: [
                    .transient(relativeTime: 0.00, intensity: 0.275, sharpness: 0.40),
                    .transient(relativeTime: 0.08, intensity: 0.40, sharpness: 0.58),
                ]),
            ]
        )
    }
}

private func XCTAssertHapticPatternsEqual(
    _ lhs: [SettroCustomHapticPattern],
    _ rhs: [SettroCustomHapticPattern],
    accuracy: Float = 0.000_001,
    file: StaticString = #filePath,
    line: UInt = #line
) {
    XCTAssertEqual(lhs.count, rhs.count, file: file, line: line)

    for (leftPattern, rightPattern) in zip(lhs, rhs) {
        XCTAssertEqual(leftPattern.events.count, rightPattern.events.count, file: file, line: line)

        for (leftEvent, rightEvent) in zip(leftPattern.events, rightPattern.events) {
            switch (leftEvent, rightEvent) {
            case let (
                .transient(leftTime, leftIntensity, leftSharpness),
                .transient(rightTime, rightIntensity, rightSharpness)
            ):
                XCTAssertEqual(leftTime, rightTime, accuracy: 0.000_001, file: file, line: line)
                XCTAssertEqual(leftIntensity, rightIntensity, accuracy: accuracy, file: file, line: line)
                XCTAssertEqual(leftSharpness, rightSharpness, accuracy: accuracy, file: file, line: line)
            case let (
                .continuous(leftTime, leftDuration, leftIntensity, leftSharpness),
                .continuous(rightTime, rightDuration, rightIntensity, rightSharpness)
            ):
                XCTAssertEqual(leftTime, rightTime, accuracy: 0.000_001, file: file, line: line)
                XCTAssertEqual(leftDuration, rightDuration, accuracy: 0.000_001, file: file, line: line)
                XCTAssertEqual(leftIntensity, rightIntensity, accuracy: accuracy, file: file, line: line)
                XCTAssertEqual(leftSharpness, rightSharpness, accuracy: accuracy, file: file, line: line)
            default:
                XCTFail("Mismatched haptic event types", file: file, line: line)
            }
        }
    }
}

@MainActor
private final class FakeCoreHapticsPatternPlayer: CoreHapticsPatternPlaying {
    private let startError: Error?
    private let playError: Error?

    private(set) var startCallCount = 0
    private(set) var playCallCount = 0
    private(set) var playedPatterns: [SettroCustomHapticPattern] = []

    init(startError: Error? = nil, playError: Error? = nil) {
        self.startError = startError
        self.playError = playError
    }

    func start() throws {
        startCallCount += 1
        if let startError {
            throw startError
        }
    }

    func play(_ pattern: SettroCustomHapticPattern) throws {
        playCallCount += 1
        playedPatterns.append(pattern)
        if let playError {
            throw playError
        }
    }
}

private enum FakeCoreHapticsError: Error {
    case creationFailed
    case startFailed
}
