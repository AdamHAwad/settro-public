import XCTest
@testable import SettroStudioMobile

final class GenerationProgressEstimatorTests: XCTestCase {
    func testPresentationUsesServerProvidedGenerationProgress() {
        let presentation = GenerationProgressEstimator.presentation(
            for: PreviewFixtures.generatingProject,
            now: Date(timeIntervalSince1970: 1_712_254_400)
        )

        XCTAssertEqual(presentation.stage, .generatingDeterminate)
        XCTAssertEqual(presentation.statusText, "Generating... 15%")
        XCTAssertEqual(presentation.fraction ?? 0, 0.15, accuracy: 0.0001)
        XCTAssertEqual(presentation.percentValue, 15)
        XCTAssertEqual(presentation.remainingText, "ETA: ~3 min")
        XCTAssertTrue(presentation.showsPredictiveProgress)
    }

    func testPresentationClampsPredictiveProgressBeforeRendering() {
        var project = PreviewFixtures.generatingProject
        project.generationProgress = .init(
            fraction: 1.7,
            percent: 145,
            secondsRemaining: 10,
            estimatedCompletionAt: "2026-04-04T18:00:10Z",
            source: .historicalPhaseModel,
            confidence: .high,
            sampleCount: 42,
            calculatedAt: "2026-04-04T18:00:00Z"
        )

        let presentation = GenerationProgressEstimator.presentation(for: project)

        XCTAssertEqual(presentation.stage, .generatingDeterminate)
        XCTAssertEqual(presentation.statusText, "Generating... 99%")
        XCTAssertEqual(presentation.fraction ?? 0, 0.99, accuracy: 0.0001)
        XCTAssertEqual(presentation.percentValue, 99)
        XCTAssertEqual(presentation.remainingText, "ETA: <1 min")
    }

    func testPresentationFallsBackToStatusOnlyWhenServerProgressIsMissing() {
        var project = PreviewFixtures.generatingProject
        project.generationProgress = nil
        project.lastGeneration?.storyboardPlan = .init(
            currentPhase: "assembling",
            currentShotIndex: 3,
            currentShotCount: 3
        )

        let presentation = GenerationProgressEstimator.presentation(for: project)

        XCTAssertEqual(presentation.stage, .generatingIndeterminate)
        XCTAssertEqual(
            presentation.statusText,
            "Generating..."
        )
        XCTAssertNil(presentation.fraction)
        XCTAssertNil(presentation.percentValue)
        XCTAssertNil(presentation.remainingText)
        XCTAssertFalse(presentation.showsPredictiveProgress)
    }

    func testStudioProjectEnvelopeDecodesGenerationProgressFromSnakeCaseAPIContract() throws {
        let payload = """
        {
          "project": {
            "id": "project_generating",
            "restaurant_id": "restaurant_1",
            "created_by": "owner_1",
            "title_override": "Honey Heat Wings",
            "input_image_path": "restaurant_1/project_generating/input.jpg",
            "prompt": "{\\"project_title\\":\\"Honey Heat Wings\\"}",
            "template_id": "signature-dock",
            "caption": "Sticky glaze. Fast cuts.",
            "overlay_text": "Tonight only",
            "overlay_style": {
              "position": "bottom-center",
              "font_size": 18,
              "text_color": "#111111",
              "background_color": "#ffffff",
              "background_opacity": 0.96,
              "max_width_percent": 46,
              "padding_x": 22,
              "padding_y": 14,
              "bottom_offset": 128
            },
            "selected_channels": ["instagram"],
            "status": "generating",
            "agent_status": "generating",
            "last_generation_id": "gen_1",
            "created_at": "2026-04-04T18:00:00Z",
            "updated_at": "2026-04-04T18:00:00Z",
            "last_generation": {
              "id": "gen_1",
              "status": "processing",
              "source_video_path": null,
              "source_video_url": null,
              "storyboard_plan": {
                "current_phase": "generating_multishot",
                "current_shot_index": 1,
                "current_shot_count": 3
              },
              "failure_code": null,
              "failure_message": null,
              "started_at": "2026-04-04T17:59:00Z",
              "created_at": "2026-04-04T18:00:00Z",
              "completed_at": null
            },
            "generation_progress": {
              "fraction": 0.64,
              "percent": 64,
              "seconds_remaining": 70,
              "estimated_completion_at": "2026-04-04T18:01:10Z",
              "source": "historical_phase_model",
              "confidence": "medium",
              "sample_count": 12,
              "calculated_at": "2026-04-04T18:00:00Z"
            },
            "publications": [],
            "input_image_url": "https://images.example.com/honey-heat.jpg",
            "preview_video_url": null,
            "website_candidates": [],
            "channel_connections": {
              "instagram": true,
              "facebook": false
            }
          }
        }
        """

        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase

        let envelope = try decoder.decode(
            StudioProjectEnvelope.self,
            from: Data(payload.utf8)
        )

        XCTAssertEqual(envelope.project.generationProgress?.percent, 64)
        XCTAssertEqual(envelope.project.generationProgress?.secondsRemaining, 70)
        XCTAssertEqual(
            envelope.project.generationProgress?.source,
            .historicalPhaseModel
        )
        XCTAssertEqual(
            envelope.project.generationProgress?.confidence,
            .medium
        )
        XCTAssertEqual(envelope.project.lastGeneration?.startedAt, "2026-04-04T17:59:00Z")
    }

    func testGeneratingPreviewBadgesUseDistinctCornersWithoutRepeatingStatusText() {
        let badges = GenerationProgressEstimator.generatingPreviewBadges(
            for: PreviewFixtures.generatingProject,
            now: Date(timeIntervalSince1970: 1_712_254_400)
        )

        XCTAssertEqual(
            badges,
            [
                .init(
                    text: "Generating... 15%",
                    placement: .topLeading,
                    tone: .generating
                ),
                .init(
                    text: "ETA: ~3 min",
                    placement: .topTrailing,
                    tone: .eta
                ),
                .init(
                    text: "Creating all 3 clips for your reel",
                    placement: .bottomLeading,
                    tone: .neutral
                ),
            ]
        )
    }

    func testGeneratingPreviewBadgesUseProcessingStateForStartFrameExpansion() {
        var project = PreviewFixtures.generatingProject
        project.lastGeneration?.storyboardPlan = .init(
            currentPhase: "preparing_start_frame",
            currentShotIndex: 0,
            currentShotCount: 1
        )

        let badges = GenerationProgressEstimator.generatingPreviewBadges(
            for: project,
            now: Date(timeIntervalSince1970: 1_712_254_400)
        )

        XCTAssertEqual(
            badges,
            [
                .init(
                    text: "Processing...",
                    placement: .topLeading,
                    tone: .processing
                ),
                .init(
                    text: "ETA: ~3 min",
                    placement: .topTrailing,
                    tone: .eta
                ),
                .init(
                    text: "Expanding source frame",
                    placement: .bottomLeading,
                    tone: .neutral
                ),
            ]
        )
    }

    func testGeneratingPreviewBadgesCollapseToIndeterminateGenerationWhenServerProgressIsMissing() {
        var project = PreviewFixtures.generatingProject
        project.generationProgress = nil
        project.lastGeneration?.storyboardPlan = nil

        let badges = GenerationProgressEstimator.generatingPreviewBadges(for: project)

        XCTAssertEqual(
            badges,
            [
                .init(
                    text: "Generating...",
                    placement: .topLeading,
                    tone: .generating
                ),
                .init(
                    text: "Creating your reel",
                    placement: .bottomLeading,
                    tone: .neutral
                ),
            ]
        )
    }

    func testReadyPreviewBadgesKeepStatusAndSourceOnThePreview() {
        let badges = GenerationProgressEstimator.readyPreviewBadges(
            for: PreviewFixtures.readyProject
        )

        XCTAssertEqual(
            badges,
            [
                .init(text: "Ready", placement: .topLeading),
                .init(text: "Website image", placement: .topTrailing),
            ]
        )
    }

    func testPreviewMaxHeightCapsPortraitMediaToLeaveRoomForFooter() {
        let screenSize = CGSize(width: 393, height: 760)

        let previewHeight = GenerationPreviewLayoutMetrics.previewMaxHeight(
            in: screenSize,
            footerReserve: GenerationPreviewLayoutMetrics.bottomClearance + 52
        )
        let fullWidthHeight = (screenSize.width - (SettroTheme.Spacing.lg * 2)) * (16.0 / 9.0)

        XCTAssertLessThan(previewHeight, fullWidthHeight)
        XCTAssertEqual(previewHeight, 620, accuracy: 0.001)
    }

    func testBadgeLayoutGroupsBadgesByCornerWithoutDroppingOrder() {
        let badges: [GenerationPreviewBadgeModel] = [
            .init(text: "Processing...", placement: .topLeading, tone: .processing),
            .init(text: "ETA: ~2 min", placement: .topTrailing, tone: .eta),
            .init(text: "Generating... 35%", placement: .topLeading, tone: .generating),
            .init(text: "Sauce reveal", placement: .bottomLeading, tone: .neutral),
            .init(text: "Final pass", placement: .bottomTrailing, tone: .neutral),
        ]

        let layout = GenerationPreviewBadgeLayout(badges: badges)

        XCTAssertEqual(
            layout.topLeading,
            [
                .init(text: "Processing...", placement: .topLeading, tone: .processing),
                .init(text: "Generating... 35%", placement: .topLeading, tone: .generating),
            ]
        )
        XCTAssertEqual(
            layout.topTrailing,
            [
                .init(text: "ETA: ~2 min", placement: .topTrailing, tone: .eta),
            ]
        )
        XCTAssertEqual(
            layout.bottomLeading,
            [
                .init(text: "Sauce reveal", placement: .bottomLeading, tone: .neutral),
            ]
        )
        XCTAssertEqual(
            layout.bottomTrailing,
            [
                .init(text: "Final pass", placement: .bottomTrailing, tone: .neutral),
            ]
        )
    }

    func testPresentationUsesMinimumFractionToAvoidBackwardJumpsBetweenPolls() {
        var project = PreviewFixtures.generatingProject
        project.generationProgress = .init(
            fraction: 0.49,
            percent: 49,
            secondsRemaining: 120,
            estimatedCompletionAt: "2026-04-04T18:02:00Z",
            source: .historicalPhaseModel,
            confidence: .medium,
            sampleCount: 12,
            calculatedAt: "2026-04-04T18:00:00Z"
        )

        let presentation = GenerationProgressEstimator.presentation(
            for: project,
            now: Date(timeIntervalSince1970: 1_712_254_410),
            minimumFraction: 0.52
        )

        XCTAssertEqual(presentation.fraction ?? 0, 0.52, accuracy: 0.0001)
        XCTAssertEqual(presentation.percentValue, 52)
    }

    func testPulseEnvelopeReturnsRestingStateWithoutPulse() {
        let envelope = GenerationPreviewPulseEnvelope.presentation(
            at: Date(timeIntervalSince1970: 1_712_254_400),
            pulseStartedAt: nil
        )

        XCTAssertEqual(envelope.blurRadius, 28, accuracy: 0.0001)
        XCTAssertEqual(envelope.imageScale, 1, accuracy: 0.0001)
        XCTAssertEqual(envelope.sparkleOpacity, 0, accuracy: 0.0001)
        XCTAssertEqual(envelope.ringOpacity, 0, accuracy: 0.0001)
        XCTAssertGreaterThan(envelope.ambientOpacity, 0)
    }

    func testPulseEnvelopeBuildsTowardTheSecondHeartbeatTap() {
        let pulseStartedAt = Date(timeIntervalSince1970: 1_712_254_400)
        let firstTap = GenerationPreviewPulseEnvelope.presentation(
            at: pulseStartedAt.addingTimeInterval(0.03),
            pulseStartedAt: pulseStartedAt
        )
        let secondTap = GenerationPreviewPulseEnvelope.presentation(
            at: pulseStartedAt.addingTimeInterval(0.15),
            pulseStartedAt: pulseStartedAt
        )

        XCTAssertLessThan(secondTap.blurRadius, firstTap.blurRadius)
        XCTAssertGreaterThan(secondTap.glowOpacity, firstTap.glowOpacity)
        XCTAssertGreaterThan(secondTap.sparkleOpacity, firstTap.sparkleOpacity)
        XCTAssertGreaterThan(secondTap.ringScale, firstTap.ringScale)
    }

    func testPulseEnvelopeRespectsReduceMotion() {
        let pulseStartedAt = Date(timeIntervalSince1970: 1_712_254_400)
        let envelope = GenerationPreviewPulseEnvelope.presentation(
            at: pulseStartedAt.addingTimeInterval(0.15),
            pulseStartedAt: pulseStartedAt,
            reduceMotion: true
        )

        XCTAssertEqual(envelope.imageScale, 1, accuracy: 0.0001)
        XCTAssertEqual(envelope.sparkleOpacity, 0, accuracy: 0.0001)
        XCTAssertEqual(envelope.ringOpacity, 0, accuracy: 0.0001)
        XCTAssertLessThan(envelope.blurRadius, 28)
    }
}
