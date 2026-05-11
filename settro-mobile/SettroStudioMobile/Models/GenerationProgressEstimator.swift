import Foundation

enum GenerationProgressStage: Equatable {
    case processingStartFrame
    case generatingDeterminate
    case generatingIndeterminate
    case ready
}

struct GenerationProgressPresentation: Equatable {
    let stage: GenerationProgressStage
    let statusText: String
    let fraction: Double?
    let percentValue: Int?
    let remainingText: String?

    var showsPredictiveProgress: Bool {
        stage == .generatingDeterminate && fraction != nil && percentValue != nil
    }
}

enum GenerationPreviewBadgePlacement: String, Equatable {
    case topLeading
    case topTrailing
    case bottomLeading
    case bottomTrailing
}

enum GenerationPreviewBadgeTone: String, Equatable {
    case neutral
    case processing
    case generating
    case eta
}

struct GenerationPreviewBadgeModel: Equatable, Identifiable {
    let text: String
    let placement: GenerationPreviewBadgePlacement
    let tone: GenerationPreviewBadgeTone

    init(
        text: String,
        placement: GenerationPreviewBadgePlacement,
        tone: GenerationPreviewBadgeTone = .neutral
    ) {
        self.text = text
        self.placement = placement
        self.tone = tone
    }

    var id: String {
        "\(placement.rawValue):\(tone.rawValue):\(text)"
    }
}

struct GenerationPreviewBadgeLayout: Equatable {
    let topLeading: [GenerationPreviewBadgeModel]
    let topTrailing: [GenerationPreviewBadgeModel]
    let bottomLeading: [GenerationPreviewBadgeModel]
    let bottomTrailing: [GenerationPreviewBadgeModel]

    init(badges: [GenerationPreviewBadgeModel]) {
        self.topLeading = badges.filter { $0.placement == .topLeading }
        self.topTrailing = badges.filter { $0.placement == .topTrailing }
        self.bottomLeading = badges.filter { $0.placement == .bottomLeading }
        self.bottomTrailing = badges.filter { $0.placement == .bottomTrailing }
    }

    func badges(for placement: GenerationPreviewBadgePlacement) -> [GenerationPreviewBadgeModel] {
        switch placement {
        case .topLeading:
            return topLeading
        case .topTrailing:
            return topTrailing
        case .bottomLeading:
            return bottomLeading
        case .bottomTrailing:
            return bottomTrailing
        }
    }
}

private struct InterpolatedGenerationProgress {
    let fraction: Double
    let percent: Int
    let remainingText: String
}

struct GenerationPreviewPulseEnvelope: Equatable {
    let blurRadius: Double
    let imageScale: Double
    let glowOpacity: Double
    let sparkleOpacity: Double
    let ringOpacity: Double
    let ringScale: Double
    let ambientOpacity: Double

    static func presentation(
        at now: Date,
        pulseStartedAt: Date?,
        reduceMotion: Bool = false
    ) -> GenerationPreviewPulseEnvelope {
        let restingAmbient = reduceMotion ? 0.018 : 0.032
        guard let pulseStartedAt else {
            return .init(
                blurRadius: 28,
                imageScale: 1,
                glowOpacity: restingAmbient,
                sparkleOpacity: 0,
                ringOpacity: 0,
                ringScale: 0.9,
                ambientOpacity: restingAmbient
            )
        }

        let elapsed = max(0, now.timeIntervalSince(pulseStartedAt))
        let leadTap = pulseAmplitude(elapsed: elapsed, center: 0.03, width: 0.16)
        let followTap = pulseAmplitude(elapsed: elapsed, center: 0.15, width: 0.24)
        let combinedPulse = min(1, (leadTap * 0.55) + followTap)

        if reduceMotion {
            return .init(
                blurRadius: 28 - (combinedPulse * 4),
                imageScale: 1,
                glowOpacity: restingAmbient + (combinedPulse * 0.05),
                sparkleOpacity: 0,
                ringOpacity: 0,
                ringScale: 0.96 + (followTap * 0.08),
                ambientOpacity: restingAmbient + (combinedPulse * 0.02)
            )
        }

        return .init(
            blurRadius: 28 - (combinedPulse * 10),
            imageScale: 1 + (combinedPulse * 0.035),
            glowOpacity: restingAmbient + (combinedPulse * 0.12),
            sparkleOpacity: combinedPulse * 0.18,
            ringOpacity: combinedPulse * 0.22,
            ringScale: 0.88 + (followTap * 0.46),
            ambientOpacity: restingAmbient + (combinedPulse * 0.05)
        )
    }

    private static func pulseAmplitude(
        elapsed: TimeInterval,
        center: TimeInterval,
        width: TimeInterval
    ) -> Double {
        let distance = abs(elapsed - center)
        guard distance < width else { return 0 }
        let normalized = 1 - (distance / width)
        return normalized * normalized
    }
}

/// The mobile app renders progress from the server's historical phase model.
/// While the start-frame expansion is active, the UI remains indeterminate.
/// Once Seedance progress is available, the app interpolates between server
/// snapshots for smoother updates without inventing a second progress model.
enum GenerationProgressEstimator {
    private static let maximumGeneratingFraction = 0.99

    static func presentation(
        for project: StudioProject?,
        now: Date = Date(),
        minimumFraction: Double = 0
    ) -> GenerationProgressPresentation {
        let phase = normalizedPhase(project?.lastGeneration?.storyboardPlan?.currentPhase)

        if phase == "preparing_start_frame" {
            return GenerationProgressPresentation(
                stage: .processingStartFrame,
                statusText: "Processing...",
                fraction: nil,
                percentValue: nil,
                remainingText: interpolatedProgress(
                    for: project,
                    now: now,
                    minimumFraction: minimumFraction
                )?.remainingText
            )
        }

        if let progress = interpolatedProgress(
            for: project,
            now: now,
            minimumFraction: minimumFraction
        ) {
            return GenerationProgressPresentation(
                stage: .generatingDeterminate,
                statusText: "Generating... \(progress.percent)%",
                fraction: progress.fraction,
                percentValue: progress.percent,
                remainingText: progress.remainingText
            )
        }

        if project?.status == .ready {
            return GenerationProgressPresentation(
                stage: .ready,
                statusText: "Ready",
                fraction: nil,
                percentValue: nil,
                remainingText: nil
            )
        }

        return GenerationProgressPresentation(
            stage: .generatingIndeterminate,
            statusText: "Generating...",
            fraction: nil,
            percentValue: nil,
            remainingText: nil
        )
    }

    static func generatingPreviewBadges(
        for project: StudioProject?,
        now: Date = Date(),
        minimumFraction: Double = 0
    ) -> [GenerationPreviewBadgeModel] {
        let presentation = presentation(
            for: project,
            now: now,
            minimumFraction: minimumFraction
        )
        var badges: [GenerationPreviewBadgeModel] = []

        switch presentation.stage {
        case .processingStartFrame:
            badges.append(
                .init(
                    text: presentation.statusText,
                    placement: .topLeading,
                    tone: .processing
                )
            )
        case .generatingDeterminate, .generatingIndeterminate:
            badges.append(
                .init(
                    text: presentation.statusText,
                    placement: .topLeading,
                    tone: .generating
                )
            )
        case .ready:
            break
        }

        if let remainingText = normalizedBadgeText(presentation.remainingText) {
            badges.append(
                .init(
                    text: remainingText,
                    placement: .topTrailing,
                    tone: .eta
                )
            )
        }

        if let detailText = normalizedBadgeText(project?.generationStatusMessage),
           !containsBadgeText(detailText, in: badges) {
            badges.append(
                .init(
                    text: detailText,
                    placement: .bottomLeading
                )
            )
        }

        return badges
    }

    static func readyPreviewBadges(for project: StudioProject?) -> [GenerationPreviewBadgeModel] {
        previewBadges(
            primaryText: "Ready",
            sourceText: sourceTag(for: project),
            detailText: nil,
            trailingDetailText: nil
        )
    }

    private static func interpolatedProgress(
        for project: StudioProject?,
        now: Date,
        minimumFraction: Double
    ) -> InterpolatedGenerationProgress? {
        guard let progress = project?.generationProgress else { return nil }

        let snapshotFraction = clamp(progress.fraction, lower: 0, upper: maximumGeneratingFraction)
        let snapshotRemainingSeconds = max(0, progress.secondsRemaining)
        let calculatedAt = Date.parseSettroTimestamp(progress.calculatedAt) ?? now
        let elapsedSinceSnapshot = max(0, now.timeIntervalSince(calculatedAt))
        let rawRemainingSeconds = max(0, Double(snapshotRemainingSeconds) - elapsedSinceSnapshot)
        let remainingSeconds = Int(rawRemainingSeconds.rounded())

        let liveFraction = clamp(
            max(
                minimumFraction,
                interpolatedFraction(
                    snapshotFraction: snapshotFraction,
                    snapshotRemainingSeconds: Double(snapshotRemainingSeconds),
                    calculatedAt: calculatedAt,
                    startedAt: project?.lastGeneration?.startedAt,
                    now: now
                ) ?? snapshotFraction
            ),
            lower: 0,
            upper: maximumGeneratingFraction
        )
        let livePercent = min(99, max(0, Int((liveFraction * 100).rounded())))

        return InterpolatedGenerationProgress(
            fraction: liveFraction,
            percent: livePercent,
            remainingText: remainingText(for: remainingSeconds)
        )
    }

    private static func interpolatedFraction(
        snapshotFraction: Double,
        snapshotRemainingSeconds: Double,
        calculatedAt: Date,
        startedAt: String?,
        now: Date
    ) -> Double? {
        guard let startedAt,
              let startedDate = Date.parseSettroTimestamp(startedAt) else {
            return nil
        }

        let elapsedAtSnapshot = max(0, calculatedAt.timeIntervalSince(startedDate))
        let expectedTotalFromStartedAt = elapsedAtSnapshot + snapshotRemainingSeconds
        guard expectedTotalFromStartedAt > 0 else { return nil }

        let snapshotFractionFromTime = elapsedAtSnapshot / expectedTotalFromStartedAt
        guard abs(snapshotFractionFromTime - snapshotFraction) <= 0.08 else {
            return nil
        }

        let liveElapsed = max(0, now.timeIntervalSince(startedDate))
        return liveElapsed / expectedTotalFromStartedAt
    }

    private static func remainingText(for secondsRemaining: Int) -> String {
        if secondsRemaining < 60 {
            return "ETA: <1 min"
        }

        let minutes = Int(ceil(Double(secondsRemaining) / 60.0))
        return "ETA: ~\(minutes) min"
    }

    private static func previewBadges(
        primaryText: String,
        sourceText: String?,
        detailText: String?,
        trailingDetailText: String?
    ) -> [GenerationPreviewBadgeModel] {
        var badges: [GenerationPreviewBadgeModel] = []

        if let primaryText = normalizedBadgeText(primaryText) {
            badges.append(.init(text: primaryText, placement: .topLeading))
        }

        if let sourceText = normalizedBadgeText(sourceText),
           !containsBadgeText(sourceText, in: badges) {
            badges.append(.init(text: sourceText, placement: .topTrailing))
        }

        if let detailText = normalizedBadgeText(detailText),
           !containsBadgeText(detailText, in: badges) {
            badges.append(.init(text: detailText, placement: .bottomLeading))
        }

        if let trailingDetailText = normalizedBadgeText(trailingDetailText),
           !containsBadgeText(trailingDetailText, in: badges) {
            badges.append(.init(text: trailingDetailText, placement: .bottomTrailing))
        }

        return badges
    }

    private static func normalizedPhase(_ phase: String?) -> String {
        String(phase ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
    }

    private static func normalizedBadgeText(_ text: String?) -> String? {
        guard let text = text?.trimmingCharacters(in: .whitespacesAndNewlines),
              !text.isEmpty else {
            return nil
        }

        return text
    }

    private static func containsBadgeText(
        _ text: String,
        in badges: [GenerationPreviewBadgeModel]
    ) -> Bool {
        badges.contains {
            $0.text.compare(
                text,
                options: [.caseInsensitive, .diacriticInsensitive]
            ) == .orderedSame
        }
    }

    private static func sourceTag(for project: StudioProject?) -> String? {
        project?.tags.dropFirst().first
    }

    private static func clamp(_ value: Double, lower: Double, upper: Double) -> Double {
        min(upper, max(lower, value))
    }
}
