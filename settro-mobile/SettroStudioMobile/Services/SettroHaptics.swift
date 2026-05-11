import CoreHaptics
import SwiftUI
import UIKit

enum SettroImpactStyle: Equatable {
    case light
    case medium
    case heavy
    case rigid
    case soft
}

enum SettroNotificationStyle: Equatable {
    case success
    case warning
    case error
}

enum SettroHapticEvent: Equatable {
    case selection
    case impact(SettroImpactStyle)
    case notification(SettroNotificationStyle)
    case generationReady
    case publishSuccess
    /// Heartbeat pulse during generation — five quick taps with a gentle 5% falloff per hit
    case generationPulse(index: Int)

    var customPattern: SettroCustomHapticPattern? {
        switch self {
        case .generationReady:
            return SettroCustomHapticPattern(events: [
                .transient(relativeTime: 0.00, intensity: 0.30, sharpness: 0.25),
                .transient(relativeTime: 0.05, intensity: 0.42, sharpness: 0.35),
                .transient(relativeTime: 0.10, intensity: 0.56, sharpness: 0.48),
                .transient(relativeTime: 0.15, intensity: 0.72, sharpness: 0.62),
                .transient(relativeTime: 0.21, intensity: 0.88, sharpness: 0.78),
                .transient(relativeTime: 0.27, intensity: 1.00, sharpness: 0.92),
                .continuous(relativeTime: 0.22, duration: 0.08, intensity: 0.18, sharpness: 0.24),
            ])
        case .publishSuccess:
            return SettroCustomHapticPattern(events: [
                .transient(relativeTime: 0.00, intensity: 0.45, sharpness: 0.30),
                .transient(relativeTime: 0.09, intensity: 0.70, sharpness: 0.55),
                .transient(relativeTime: 0.18, intensity: 1.00, sharpness: 0.85),
                .continuous(
                    relativeTime: 0.18,
                    duration: 0.12,
                    intensity: 0.20,
                    sharpness: 0.15
                ),
            ])
        case .generationPulse:
            return SettroCustomHapticPattern(events: [
                .transient(relativeTime: 0.00, intensity: 0.72, sharpness: 0.30),
                .transient(relativeTime: 0.12, intensity: 0.684, sharpness: 0.30),
                .transient(relativeTime: 0.24, intensity: 0.648, sharpness: 0.30),
                .transient(relativeTime: 0.36, intensity: 0.612, sharpness: 0.30),
                .transient(relativeTime: 0.48, intensity: 0.576, sharpness: 0.30),
            ])
        case .selection, .impact, .notification:
            return nil
        }
    }

    var supplementalPattern: SettroCustomHapticPattern? {
        switch self {
        case .selection:
            return SettroCustomHapticPattern(events: [
                .transient(relativeTime: 0.00, intensity: 0.12, sharpness: 0.30),
            ])
        case .notification(let style):
            switch style {
            case .success:
                return SettroCustomHapticPattern(events: [
                    .transient(relativeTime: 0.00, intensity: 0.16, sharpness: 0.24),
                    .transient(relativeTime: 0.08, intensity: 0.26, sharpness: 0.40),
                ])
            case .warning:
                return SettroCustomHapticPattern(events: [
                    .transient(relativeTime: 0.00, intensity: 0.18, sharpness: 0.32),
                    .transient(relativeTime: 0.09, intensity: 0.24, sharpness: 0.46),
                ])
            case .error:
                return SettroCustomHapticPattern(events: [
                    .transient(relativeTime: 0.00, intensity: 0.22, sharpness: 0.40),
                    .transient(relativeTime: 0.08, intensity: 0.32, sharpness: 0.58),
                ])
            }
        case .impact, .generationReady, .publishSuccess, .generationPulse:
            return nil
        }
    }
}

struct SettroCustomHapticPattern: Equatable {
    enum Event: Equatable {
        case transient(relativeTime: TimeInterval, intensity: Float, sharpness: Float)
        case continuous(
            relativeTime: TimeInterval,
            duration: TimeInterval,
            intensity: Float,
            sharpness: Float
        )
    }

    let events: [Event]

    func scaled(intensityMultiplier: Float) -> SettroCustomHapticPattern {
        SettroCustomHapticPattern(events: events.map {
            switch $0 {
            case .transient(let relativeTime, let intensity, let sharpness):
                .transient(
                    relativeTime: relativeTime,
                    intensity: min(intensity * intensityMultiplier, 1),
                    sharpness: sharpness
                )
            case .continuous(let relativeTime, let duration, let intensity, let sharpness):
                .continuous(
                    relativeTime: relativeTime,
                    duration: duration,
                    intensity: min(intensity * intensityMultiplier, 1),
                    sharpness: sharpness
                )
            }
        })
    }
}

@MainActor
protocol HapticsPlaying {
    func play(_ event: SettroHapticEvent)
}

@MainActor
final class GenerationPulseLoop {
    private let player: any HapticsPlaying
    private let interval: Duration
    private let onFirstPulse: (() -> Void)?
    private var task: Task<Void, Never>?

    init(
        player: any HapticsPlaying,
        interval: Duration = .seconds(5),
        onFirstPulse: (() -> Void)? = nil
    ) {
        self.player = player
        self.interval = interval
        self.onFirstPulse = onFirstPulse
    }

    func start() {
        guard task == nil else { return }

        task = Task { @MainActor in
            var index = 0
            while !Task.isCancelled {
                player.play(.generationPulse(index: index))
                if index == 0 {
                    onFirstPulse?()
                }
                index += 1
                try? await Task.sleep(for: interval)
            }
        }
    }

    func stop() {
        task?.cancel()
        task = nil
    }
}

@MainActor
final class NoopHapticsPlayer: HapticsPlaying {
    func play(_ event: SettroHapticEvent) {}
}

private struct HapticsPlayerKey: EnvironmentKey {
    nonisolated(unsafe) static let defaultValue: any HapticsPlaying = NoopHapticsPlayer()
}

extension EnvironmentValues {
    var hapticsPlayer: any HapticsPlaying {
        get { self[HapticsPlayerKey.self] }
        set { self[HapticsPlayerKey.self] = newValue }
    }
}

@MainActor
protocol CoreHapticsPatternPlaying {
    func start() throws
    func play(_ pattern: SettroCustomHapticPattern) throws
}

@MainActor
final class SystemHapticsPlayer: HapticsPlaying {
    private let intensityMultiplier: Float = 1.25
    private let selectionGenerator = UISelectionFeedbackGenerator()
    private let notificationGenerator = UINotificationFeedbackGenerator()
    private let lightImpactGenerator = UIImpactFeedbackGenerator(style: .light)
    private let mediumImpactGenerator = UIImpactFeedbackGenerator(style: .medium)
    private let heavyImpactGenerator = UIImpactFeedbackGenerator(style: .heavy)
    private let rigidImpactGenerator = UIImpactFeedbackGenerator(style: .rigid)
    private let softImpactGenerator = UIImpactFeedbackGenerator(style: .soft)
    private let supportsCustomHaptics: () -> Bool
    private let engineFactory: () throws -> any CoreHapticsPatternPlaying
    private var customEngine: (any CoreHapticsPatternPlaying)?

    init(
        supportsCustomHaptics: @escaping () -> Bool = {
            CHHapticEngine.capabilitiesForHardware().supportsHaptics
        },
        engineFactory: @escaping () throws -> any CoreHapticsPatternPlaying = {
            try LiveCoreHapticsPlayer.makeDefault()
        }
    ) {
        self.supportsCustomHaptics = supportsCustomHaptics
        self.engineFactory = engineFactory
        prepareGenerators()
    }

    func play(_ event: SettroHapticEvent) {
        switch event {
        case .selection:
            selectionGenerator.selectionChanged()
            selectionGenerator.prepare()
            playSupplementalPattern(for: event)
        case .impact(let style):
            let generator = impactGenerator(for: style)
            generator.impactOccurred(intensity: impactIntensity(for: style))
            generator.prepare()
        case .notification(let style):
            notificationGenerator.notificationOccurred(notificationType(for: style))
            notificationGenerator.prepare()
            playSupplementalPattern(for: event)
        case .generationReady, .publishSuccess, .generationPulse:
            playCustomPattern(for: event)
        }
    }

    private func prepareGenerators() {
        selectionGenerator.prepare()
        notificationGenerator.prepare()
        lightImpactGenerator.prepare()
        mediumImpactGenerator.prepare()
        heavyImpactGenerator.prepare()
        rigidImpactGenerator.prepare()
        softImpactGenerator.prepare()
    }

    private func impactGenerator(for style: SettroImpactStyle) -> UIImpactFeedbackGenerator {
        switch style {
        case .light:
            lightImpactGenerator
        case .medium:
            mediumImpactGenerator
        case .heavy:
            heavyImpactGenerator
        case .rigid:
            rigidImpactGenerator
        case .soft:
            softImpactGenerator
        }
    }

    private func notificationType(
        for style: SettroNotificationStyle
    ) -> UINotificationFeedbackGenerator.FeedbackType {
        switch style {
        case .success:
            .success
        case .warning:
            .warning
        case .error:
            .error
        }
    }

    private func playCustomPattern(for event: SettroHapticEvent) {
        guard supportsCustomHaptics(),
              let pattern = event.customPattern?.scaled(intensityMultiplier: intensityMultiplier) else {
            return
        }

        do {
            let engine = try resolveCustomEngine()
            try engine.start()
            try engine.play(pattern)
        } catch {
            return
        }
    }

    private func playSupplementalPattern(for event: SettroHapticEvent) {
        guard supportsCustomHaptics(),
              let pattern = event.supplementalPattern?.scaled(intensityMultiplier: intensityMultiplier) else {
            return
        }

        do {
            let engine = try resolveCustomEngine()
            try engine.start()
            try engine.play(pattern)
        } catch {
            return
        }
    }

    private func impactIntensity(for style: SettroImpactStyle) -> CGFloat {
        let baseIntensity: Float
        switch style {
        case .light:
            baseIntensity = 0.50
        case .medium:
            baseIntensity = 0.65
        case .heavy:
            baseIntensity = 0.80
        case .rigid:
            baseIntensity = 0.85
        case .soft:
            baseIntensity = 0.45
        }

        return CGFloat(min(baseIntensity * intensityMultiplier, 1))
    }

    private func resolveCustomEngine() throws -> any CoreHapticsPatternPlaying {
        if let customEngine {
            return customEngine
        }

        let engine = try engineFactory()
        customEngine = engine
        return engine
    }
}

@MainActor
private final class LiveCoreHapticsPlayer: CoreHapticsPatternPlaying {
    private let engine: CHHapticEngine

    init(engine: CHHapticEngine) {
        self.engine = engine
        configureLifecycleHandlers()
    }

    static func makeDefault() throws -> any CoreHapticsPatternPlaying {
        try LiveCoreHapticsPlayer(engine: CHHapticEngine())
    }

    func start() throws {
        try engine.start()
    }

    func play(_ pattern: SettroCustomHapticPattern) throws {
        let hapticPattern = try CHHapticPattern(
            events: pattern.events.map(\.chEvent),
            parameters: []
        )
        let player = try engine.makePlayer(with: hapticPattern)
        try player.start(atTime: CHHapticTimeImmediate)
    }

    private func configureLifecycleHandlers() {
        engine.stoppedHandler = { [weak self] _ in
            self?.restartIfPossible()
        }
        engine.resetHandler = { [weak self] in
            self?.restartIfPossible()
        }
    }

    private func restartIfPossible() {
        try? engine.start()
    }
}

private extension SettroCustomHapticPattern.Event {
    var chEvent: CHHapticEvent {
        switch self {
        case .transient(let relativeTime, let intensity, let sharpness):
            CHHapticEvent(
                eventType: .hapticTransient,
                parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
                ],
                relativeTime: relativeTime
            )
        case .continuous(let relativeTime, let duration, let intensity, let sharpness):
            CHHapticEvent(
                eventType: .hapticContinuous,
                parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
                ],
                relativeTime: relativeTime,
                duration: duration
            )
        }
    }
}
