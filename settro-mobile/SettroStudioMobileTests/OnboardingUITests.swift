import XCTest
import UIKit
@testable import SettroStudioMobile

@MainActor
final class OnboardingFoundationTests: XCTestCase {
    func testOnboardingKeyboardDismissTapIgnoresUITextFieldHierarchy() {
        let textField = UITextField()
        let nestedView = UIView()
        textField.addSubview(nestedView)

        XCTAssertFalse(shouldHandleOnboardingKeyboardDismissTap(touchedView: textField))
        XCTAssertFalse(shouldHandleOnboardingKeyboardDismissTap(touchedView: nestedView))
    }

    func testOnboardingKeyboardDismissTapHandlesNonInputViews() {
        let container = UIView()
        let label = UILabel()
        container.addSubview(label)

        XCTAssertTrue(shouldHandleOnboardingKeyboardDismissTap(touchedView: label))
        XCTAssertTrue(shouldHandleOnboardingKeyboardDismissTap(touchedView: nil))
    }

    func testResolveOnboardingFlowScreenMapsBackendFinishStepToFinishScreen() {
        let screen = resolveOnboardingFlowScreen(
            onboarding: makeOnboarding(currentStep: 8, verification: completeVerification())
        )

        XCTAssertEqual(screen, .finish)
    }

    func testResolveOnboardingFlowScreenSplitsVerificationWithinBackendStepSeven() {
        let businessScreen = resolveOnboardingFlowScreen(
            onboarding: makeOnboarding(currentStep: 7, verification: VerificationDraft())
        )
        let representativeScreen = resolveOnboardingFlowScreen(
            onboarding: makeOnboarding(currentStep: 7, verification: businessOnlyVerification())
        )
        let addressScreen = resolveOnboardingFlowScreen(
            onboarding: makeOnboarding(currentStep: 7, verification: representativeReadyVerification())
        )

        XCTAssertEqual(businessScreen, .verificationBusiness)
        XCTAssertEqual(representativeScreen, .verificationRepresentative)
        XCTAssertEqual(addressScreen, .verificationAddress)
    }

    func testAvailableOnboardingFlowScreensExposeUnlockedHistoryForActivationRetry() {
        let screens = availableOnboardingFlowScreens(
            onboarding: makeOnboarding(currentStep: 2)
        )

        XCTAssertEqual(screens, [.websiteScan, .foodPhotoSelection])
    }

    func testResolveHostedMenuPreviewURLUsesMenuWebsiteSlug() {
        let previewURL = resolveHostedMenuPreviewURL(
            onboarding: makeOnboarding(
                currentStep: 6,
                menuWebsiteSlug: "harbor-hearth"
            ),
            appBaseURL: URL(string: "https://app.settro.net")!
        )

        XCTAssertEqual(previewURL?.absoluteString, "https://app.settro.net/m/harbor-hearth")
    }

    func testResolveHostedMenuPreviewURLFallsBackToWebsiteSlug() {
        let previewURL = resolveHostedMenuPreviewURL(
            onboarding: makeOnboarding(
                currentStep: 6,
                menuWebsiteSlug: nil,
                websiteSlug: "fallback-slug"
            ),
            appBaseURL: URL(string: "https://app.settro.net")!
        )

        XCTAssertEqual(previewURL?.absoluteString, "https://app.settro.net/m/fallback-slug")
    }

    func testAppModelCanNavigateBackwardAndForwardAcrossUnlockedOnboardingScreens() async {
        let api = MockStudioAPI(accountState: makeAccountState(currentStep: 3))
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .videoGeneration)
        XCTAssertTrue(model.canNavigateToPreviousOnboardingScreen)
        XCTAssertFalse(model.canNavigateToNextOnboardingScreen)

        model.navigateToPreviousOnboardingScreen()

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .foodPhotoSelection)
        XCTAssertTrue(model.canNavigateToNextOnboardingScreen)

        model.navigateToPreviousOnboardingScreen()
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .websiteScan)

        model.navigateToNextOnboardingScreen()
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .foodPhotoSelection)
    }

    func testWebsiteRescanFromPreviousStepReturnsToFoodPhotoSelection() async throws {
        let accountState = makeAccountState(currentStep: 2)
        let api = MockStudioAPI(accountState: accountState)
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        model.navigateToPreviousOnboardingScreen()
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .websiteScan)

        try await model.scanOnboardingWebsite("https://retry.example")

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .foodPhotoSelection)
        XCTAssertEqual(api.lastScannedWebsiteURL, "https://retry.example")
    }

    func testScanOnboardingWebsiteExposesTransientLoadingStateWhileRequestIsInFlight() async throws {
        let api = DeferredWebsiteScanStudioAPI(
            accountState: makeAccountState(currentStep: 1),
            refreshedAccountState: makeAccountState(currentStep: 2)
        )
        let haptics = OnboardingRecordingHapticsPlayer()
        let model = makeModel(apiClient: api, haptics: haptics)
        await model.bootstrap()

        let task = Task {
            try await model.scanOnboardingWebsite(" https://restaurant.example ")
        }

        await Task.yield()
        await Task.yield()

        XCTAssertEqual(
            model.onboardingWebsiteScanTransition,
            OnboardingWebsiteScanTransition(websiteURL: "https://restaurant.example")
        )
        await waitForHapticEvents(in: haptics)
        XCTAssertEqual(haptics.events.first, .generationPulse(index: 0))

        api.resumeRefreshWebsiteAssets()
        try await task.value

        XCTAssertNil(model.onboardingWebsiteScanTransition)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .foodPhotoSelection)
    }

    func testScanOnboardingWebsiteClearsTransientLoadingStateWhenRefreshFails() async {
        let api = FailingWebsiteScanStudioAPI(
            accountState: makeAccountState(currentStep: 1),
            error: APIClientError.server(
                statusCode: 500,
                code: "crawl_failed",
                message: "Website crawl failed."
            )
        )
        let haptics = OnboardingRecordingHapticsPlayer()
        let model = makeModel(apiClient: api, haptics: haptics)
        await model.bootstrap()

        do {
            try await model.scanOnboardingWebsite("https://restaurant.example")
            XCTFail("Expected website scan to fail")
        } catch {
            XCTAssertEqual(error.localizedDescription, "Website crawl failed.")
        }

        XCTAssertNil(model.onboardingWebsiteScanTransition)
    }

    func testScanOnboardingWebsiteUsesRestaurantContextAndRefreshesAccountState() async throws {
        let accountState = makeAccountState(currentStep: 1)
        let api = ForceTrackingStudioAPI(accountState: accountState)
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        try await model.scanOnboardingWebsite("https://restaurant.example")

        XCTAssertEqual(api.lastScannedRestaurantID, accountState.restaurant.id)
        XCTAssertEqual(api.lastScannedWebsiteURL, "https://restaurant.example")
        XCTAssertEqual(api.recordedForce, true)
        XCTAssertEqual(model.accountState?.onboarding.websiteUrl, "https://restaurant.example")
        XCTAssertEqual(model.accountState?.onboarding.operations.existingWebsiteUrl, "https://restaurant.example")
        XCTAssertFalse(model.accountState?.onboarding.activation.foodImageCandidates?.isEmpty ?? true)
    }

    func testScanOnboardingWebsiteKeepsCompletedCrawlCandidatesWhenImmediateAccountRefreshIsStale() async throws {
        let scannedActivation = ActivationDraft(
            foodImageCandidates: [
                .string("https://images.example.com/food-1.jpg"),
                .string("https://images.example.com/food-2.jpg"),
            ],
            fallbackImageCandidates: [
                .string("https://images.example.com/fallback-1.jpg"),
            ],
            imageScanSummary: [
                "food_candidate_count": .number(2),
                "provider": .string("crawlee_playwright_v1"),
            ]
        )
        let api = StaleWebsiteScanRefreshStudioAPI(
            accountState: makeAccountState(currentStep: 1),
            refreshedAccountState: makeAccountState(currentStep: 2),
            scannedActivation: scannedActivation
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        try await model.scanOnboardingWebsite("https://restaurant.example")

        XCTAssertEqual(model.accountState?.onboarding.websiteUrl, "https://restaurant.example")
        XCTAssertEqual(
            model.accountState?.onboarding.operations.existingWebsiteUrl,
            "https://restaurant.example"
        )
        XCTAssertEqual(
            model.accountState?.onboarding.activation.foodImageCandidates,
            scannedActivation.foodImageCandidates
        )
        XCTAssertEqual(
            model.accountState?.onboarding.activation.fallbackImageCandidates,
            scannedActivation.fallbackImageCandidates
        )
    }

    func testDecodeOnboardingImageCandidatesAcceptsUnifiedStringArrayContract() {
        let candidates = OnboardingImageCandidateDecoder.decode(
            [
                .string("https://images.example.com/food-1.jpg"),
                .string("https://images.example.com/food-2.jpg"),
            ],
            fallbackLabel: "Food"
        )

        XCTAssertEqual(
            candidates,
            [
                OnboardingImageCandidateDecoder.Candidate(
                    url: "https://images.example.com/food-1.jpg",
                    label: "Food"
                ),
                OnboardingImageCandidateDecoder.Candidate(
                    url: "https://images.example.com/food-2.jpg",
                    label: "Food"
                ),
            ]
        )
    }

    func testStartOnboardingActivationProjectUsesSelectedImageAndQueuesBootstrap() async throws {
        let activation = ActivationDraft(
            selectedImageUrl: "https://images.example.com/plate.jpg",
            selectionMode: "food_candidate"
        )
        let api = MockStudioAPI(
            accountState: makeAccountState(currentStep: 3, activation: activation)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        try await model.startOnboardingActivationProject(
            selectedImageURL: "https://images.example.com/plate.jpg"
        )

        XCTAssertEqual(api.lastStartedActivationImageURL, "https://images.example.com/plate.jpg")
        XCTAssertEqual(model.accountState?.onboarding.activation.videoStatus, "queued")
        XCTAssertEqual(model.accountState?.onboarding.activation.selectedImageUrl, "https://images.example.com/plate.jpg")
    }

    func testPrepareOnboardingActivationProjectCreatesAndLoadsLinkedProjectForAgentChat() async throws {
        let activation = ActivationDraft(
            selectedImageUrl: "https://images.example.com/plate.jpg",
            selectionMode: "food_candidate"
        )
        let api = MockStudioAPI(
            projects: [],
            accountState: makeAccountState(currentStep: 3, activation: activation)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let project = try await model.prepareOnboardingActivationProject()

        XCTAssertEqual(project.inputImageUrl, "https://images.example.com/plate.jpg")
        XCTAssertEqual(model.accountState?.onboarding.activation.activationStudioProjectId, project.id)
        XCTAssertEqual(model.project(for: project.id)?.id, project.id)
    }

    func testPrepareOnboardingActivationProjectKeepsExistingAgentTranscriptWhenRefreshingStepThreeChat() async throws {
        var linkedProject = PreviewFixtures.draftProject
        linkedProject.id = "project-stale-onboarding"
        linkedProject.inputImageUrl = "https://images.example.com/plate.jpg"
        linkedProject.agentStatus = .readyToGenerate
        linkedProject.agentMessages = [
            .init(
                id: "assistant-stale",
                projectId: linkedProject.id,
                restaurantId: linkedProject.restaurantId,
                role: .assistant,
                messageType: .action,
                content: "Generate when you're ready.",
                chips: ["Generate"],
                questionId: nil,
                actionId: "generate",
                actionLabel: "Generate",
                metadata: nil
            ),
        ]
        linkedProject.creativePackage = .init(
            selectedCreativeMode: "Punchy Fast",
            restaurantContextSummary: "Warm neighborhood restaurant.",
            imageAnalysis: .init(
                subjectName: "Pide",
                dishType: "Pide",
                summary: "A plated hero dish."
            ),
            questionAnswers: [
                "business_objective": "Drive direct orders",
            ],
            conceptSummary: "Stale concept",
            shotPlan: nil,
            seedancePrompt: "Old prompt",
            captionDraft: nil,
            captionSuggestions: nil,
            overlayHeadlineDraft: nil,
            overlaySupportingDraft: nil,
            readyToGenerate: true,
            seedancePlanningCanon: .init(
                compilerVersion: "seedance_2_0_compiler_v3",
                plannerVersion: "seedance_creative_director_v1"
            ),
            generationPackage: .init(
                compilerVersion: "seedance_2_0_compiler_v3",
                plannerVersion: "seedance_creative_director_v1",
                renderStrategy: "agentic_production_brief",
                mainPrompt: "Old prompt"
            )
        )

        let activation = ActivationDraft(
            selectedImageUrl: linkedProject.inputImageUrl,
            selectionMode: "food_candidate",
            activationStudioProjectId: linkedProject.id,
            videoStatus: "queued"
        )
        let api = RestartTrackingOnboardingStudioAPI(
            projects: [linkedProject],
            accountState: makeAccountState(currentStep: 3, activation: activation)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let refreshedProject = try await model.prepareOnboardingActivationProject()

        XCTAssertEqual(api.restartCallCount, 0)
        XCTAssertEqual(refreshedProject.id, linkedProject.id)
        XCTAssertEqual(
            refreshedProject.agentMessages?.first?.content,
            linkedProject.agentMessages?.first?.content
        )
        XCTAssertEqual(
            refreshedProject.creativePackage?.seedancePlanningCanon?.compilerVersion,
            "seedance_2_0_compiler_v3"
        )
        XCTAssertEqual(
            refreshedProject.creativePackage?.generationPackage?.compilerVersion,
            "seedance_2_0_compiler_v3"
        )
    }

    func testPrepareOnboardingActivationProjectRecoversStuckAgentStartupBeforeShowingStepThreeChat() async throws {
        var linkedProject = PreviewFixtures.draftProject
        linkedProject.id = "project-stuck-onboarding"
        linkedProject.inputImageUrl = "https://images.example.com/plate.jpg"
        linkedProject.status = .draft
        linkedProject.agentStatus = .analyzing
        linkedProject.agentMessages = []
        linkedProject.creativePackage = nil
        linkedProject.previewVideoUrl = nil

        let activation = ActivationDraft(
            selectedImageUrl: linkedProject.inputImageUrl,
            selectionMode: "food_candidate",
            activationStudioProjectId: linkedProject.id,
            videoStatus: "queued"
        )
        let api = RestartTrackingOnboardingStudioAPI(
            projects: [linkedProject],
            accountState: makeAccountState(currentStep: 3, activation: activation)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let refreshedProject = try await model.prepareOnboardingActivationProject()

        XCTAssertEqual(api.restartCallCount, 1)
        XCTAssertEqual(refreshedProject.id, linkedProject.id)
        XCTAssertEqual(refreshedProject.agentStatus, .readyToGenerate)
        XCTAssertFalse(refreshedProject.agentMessages?.isEmpty ?? true)
    }

    func testRefreshAccountStateKeepsSucceededVideoOnStepThreeUntilExplicitContinue() async throws {
        var linkedProject = PreviewFixtures.draftProject
        linkedProject.id = "project-linked"
        linkedProject.inputImageUrl = "https://images.example.com/plate.jpg"
        linkedProject.previewVideoUrl = "https://videos.example.com/project-linked.mp4"
        linkedProject.status = .ready
        linkedProject.lastGeneration = .init(
            id: "generation-linked",
            status: .succeeded,
            sourceVideoPath: "restaurant_1/project-linked/output.mp4",
            sourceVideoUrl: "https://videos.example.com/project-linked.mp4",
            storyboardPlan: nil,
            failureCode: nil,
            failureMessage: nil,
            startedAt: "2026-04-08T12:00:00Z",
            createdAt: "2026-04-08T12:00:00Z",
            completedAt: "2026-04-08T12:01:00Z"
        )
        linkedProject.lastGenerationId = linkedProject.lastGeneration?.id

        let activation = ActivationDraft(
            selectedImageUrl: "https://images.example.com/plate.jpg",
            selectionMode: "food_candidate",
            activationStudioProjectId: linkedProject.id,
            videoStatus: "queued"
        )
        let api = MockStudioAPI(
            projects: [linkedProject],
            accountState: makeAccountState(currentStep: 3, activation: activation)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        _ = try await model.refreshAccountState()

        XCTAssertEqual(model.accountState?.onboarding.activation.videoStatus, "succeeded")
        XCTAssertEqual(model.accountState?.onboarding.currentStep, 3)
    }

    func testAcknowledgingSucceededVideoAdvancesToSocialConnectStepWithoutNetworkPatch() async throws {
        let activation = ActivationDraft(
            selectedImageUrl: "https://images.example.com/plate.jpg",
            selectionMode: "food_candidate",
            activationStudioProjectId: "project-linked",
            videoStatus: "succeeded"
        )
        let api = ActivationCountingStudioAPI(
            accountState: makeAccountState(currentStep: 3, activation: activation)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        model.acknowledgeOnboardingVideoPreview()

        XCTAssertEqual(model.accountState?.onboarding.activation.videoPreviewAcknowledged, true)
        XCTAssertEqual(model.accountState?.onboarding.currentStep, 4)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .socialConnect)
        XCTAssertEqual(api.updateOnboardingActivationCallCount, 0)
    }

    func testSocialConnectHelpersRequireAtLeastOneConnectedChannel() throws {
        let instagramOnly = makeSocialConnections(instagramConnected: true)
        let facebookOnly = makeSocialConnections(facebookConnected: true)
        let bothConnected = makeSocialConnections(
            instagramConnected: true,
            facebookConnected: true
        )

        XCTAssertFalse(onboardingHasRequiredSocialConnection(.empty))
        XCTAssertTrue(onboardingHasRequiredSocialConnection(instagramOnly))
        XCTAssertTrue(onboardingHasRequiredSocialConnection(facebookOnly))
        XCTAssertTrue(onboardingHasRequiredSocialConnection(bothConnected))
        XCTAssertNil(onboardingSocialConnectCompletionDraft(for: .empty))
    }

    func testSocialConnectCompletionDraftPreservesAllConnectedChannelIDs() throws {
        let instagramOnly = makeSocialConnections(instagramConnected: true)
        let facebookOnly = makeSocialConnections(facebookConnected: true)
        let bothConnected = makeSocialConnections(
            instagramConnected: true,
            facebookConnected: true
        )

        let instagramDraft = try XCTUnwrap(
            onboardingSocialConnectCompletionDraft(for: instagramOnly)
        )
        XCTAssertEqual(instagramDraft.publishStatus, "completed")
        XCTAssertEqual(instagramDraft.publishTargets, ["instagram"])
        XCTAssertEqual(instagramDraft.publishCompletedChannels, ["instagram"])
        XCTAssertEqual(instagramDraft.publishFailedChannels, [])
        XCTAssertNil(instagramDraft.publishSkipReason)

        let facebookDraft = try XCTUnwrap(
            onboardingSocialConnectCompletionDraft(for: facebookOnly)
        )
        XCTAssertEqual(facebookDraft.publishTargets, ["facebook"])
        XCTAssertEqual(facebookDraft.publishCompletedChannels, ["facebook"])
        XCTAssertEqual(facebookDraft.publishFailedChannels, [])

        let bothDraft = try XCTUnwrap(
            onboardingSocialConnectCompletionDraft(for: bothConnected)
        )
        XCTAssertEqual(bothDraft.publishTargets, ["instagram", "facebook"])
        XCTAssertEqual(bothDraft.publishCompletedChannels, ["instagram", "facebook"])
        XCTAssertEqual(bothDraft.publishFailedChannels, [])
    }

    func testSocialConnectCompletionAdvancesToStepFiveAfterAccountRefresh() async throws {
        let connections = makeSocialConnections(instagramConnected: true)
        let activationUpdate = try XCTUnwrap(
            onboardingSocialConnectCompletionDraft(for: connections)
        )
        let api = SocialConnectAdvancingStudioAPI(
            accountState: makeAccountState(
                currentStep: 4,
                channelConnections: connections
            ),
            refreshedAccountState: makeAccountState(
                currentStep: 5,
                activation: activationUpdate,
                channelConnections: connections
            )
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .socialConnect)

        try await model.updateOnboardingActivation(activationUpdate)

        XCTAssertEqual(api.lastActivationUpdates, activationUpdate)
        XCTAssertEqual(model.accountState?.onboarding.currentStep, 5)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .operationsIdentityPOS)
    }

    func testSocialConnectCompletionKeepsConnectedChannelAndAdvancesWhenImmediateAccountRefreshIsStale() async throws {
        let connections = makeSocialConnections(instagramConnected: true)
        let activationUpdate = try XCTUnwrap(
            onboardingSocialConnectCompletionDraft(for: connections)
        )
        let api = StaleActivationRefreshStudioAPI(
            accountState: makeAccountState(
                currentStep: 4,
                channelConnections: connections
            ),
            staleAccountState: makeAccountState(currentStep: 4)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .socialConnect)
        XCTAssertEqual(model.socialConnections.connectedChannelIDs, ["instagram"])

        try await model.updateOnboardingActivation(activationUpdate)

        XCTAssertEqual(model.socialConnections.connectedChannelIDs, ["instagram"])
        XCTAssertEqual(model.accountState?.channelConnections.connectedChannelIDs, ["instagram"])
        XCTAssertEqual(model.accountState?.onboarding.currentStep, 5)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .operationsIdentityPOS)
        XCTAssertEqual(model.accountState?.onboarding.activation.publishStatus, "completed")
        XCTAssertEqual(model.accountState?.onboarding.activation.publishTargets, ["instagram"])
        XCTAssertEqual(model.accountState?.onboarding.activation.publishCompletedChannels, ["instagram"])
    }

    func testMenuPreviewAcknowledgementAdvancesToVerificationWhenImmediateAccountRefreshIsStale() async throws {
        let api = StaleActivationRefreshStudioAPI(
            accountState: makeAccountState(
                currentStep: 6,
                activation: ActivationDraft(
                    publishStatus: "completed",
                    publishTargets: ["instagram"],
                    publishCompletedChannels: ["instagram"]
                ),
                channelConnections: makeSocialConnections(instagramConnected: true)
            ),
            staleAccountState: makeAccountState(
                currentStep: 6,
                activation: ActivationDraft(
                    publishStatus: "completed",
                    publishTargets: ["instagram"],
                    publishCompletedChannels: ["instagram"]
                ),
                channelConnections: makeSocialConnections(instagramConnected: true)
            )
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .menuPreview)

        try await model.updateOnboardingActivation(
            ActivationDraft(menuPreviewAcknowledged: true)
        )

        XCTAssertEqual(model.accountState?.onboarding.currentStep, 7)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .verificationBusiness)
        XCTAssertEqual(model.accountState?.onboarding.activation.menuPreviewAcknowledged, true)
    }

    func testMenuPreviewAcknowledgementAdvancesToVerificationWhenImmediateAccountRefreshRegressesToStepThree() async throws {
        let locallyCompletedActivation = ActivationDraft(
            selectedImageUrl: "https://images.example.com/plate.jpg",
            selectionMode: "food_candidate",
            activationStudioProjectId: "project-linked",
            videoStatus: "succeeded",
            videoPreviewAcknowledged: true,
            publishStatus: "completed",
            publishTargets: ["instagram"],
            publishCompletedChannels: ["instagram"]
        )
        let api = StaleActivationRefreshStudioAPI(
            accountState: makeAccountState(
                currentStep: 6,
                activation: locallyCompletedActivation,
                channelConnections: makeSocialConnections(instagramConnected: true)
            ),
            staleAccountState: makeAccountState(
                currentStep: 3,
                activation: ActivationDraft(
                    selectedImageUrl: "https://images.example.com/plate.jpg",
                    selectionMode: "food_candidate",
                    activationStudioProjectId: "project-linked"
                )
            )
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .menuPreview)

        try await model.updateOnboardingActivation(
            ActivationDraft(menuPreviewAcknowledged: true)
        )

        XCTAssertEqual(model.accountState?.onboarding.currentStep, 7)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .verificationBusiness)
        XCTAssertEqual(model.accountState?.onboarding.activation.publishStatus, "completed")
        XCTAssertEqual(model.accountState?.onboarding.activation.menuPreviewAcknowledged, true)
    }

    func testMobileActivationNetworkDraftOmitsLocalVideoPreviewAcknowledgedFlag() throws {
        let updates = ActivationDraft(
            selectedImageUrl: "https://example.com/food.jpg",
            selectionMode: "food_candidate",
            videoStatus: "queued",
            videoPreviewAcknowledged: true
        )

        let networkDraft = mobileActivationNetworkDraft(from: updates)
        let data = try JSONEncoder().encode(networkDraft)
        let payload = try XCTUnwrap(
            JSONSerialization.jsonObject(with: data) as? [String: Any]
        )

        XCTAssertEqual(payload["selected_image_url"] as? String, "https://example.com/food.jpg")
        XCTAssertEqual(payload["selection_mode"] as? String, "food_candidate")
        XCTAssertEqual(payload["video_status"] as? String, "queued")
        XCTAssertNil(payload["video_preview_acknowledged"])
    }

    func testSaveOnboardingPlaceIDPersistsForwardNumberAndRefreshesAccountState() async throws {
        let api = MockStudioAPI(accountState: makeAccountState(currentStep: 5))
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        try await model.saveOnboardingPlaceID(
            "ChIJ1234567890",
            clientSuggestedForwardNumber: "+15551234567"
        )

        XCTAssertEqual(api.lastSavedPlaceID, "ChIJ1234567890")
        XCTAssertEqual(api.lastSuggestedForwardNumber, "+15551234567")
        XCTAssertEqual(model.accountState?.onboarding.googlePlaceId, "ChIJ1234567890")
        XCTAssertEqual(model.accountState?.onboarding.primaryForwardNumber, "+15551234567")
    }

    func testOnboardingPlaceSearchStateStoresSelectedLabelSeparatelyFromPlaceID() {
        var state = OnboardingPlaceSearchState()

        state.selectSuggestion(
            .init(
                placeId: "place_123",
                primaryText: "Harbor Hearth",
                secondaryText: "123 Main St, Rochester, NY"
            )
        )

        XCTAssertEqual(state.searchText, "Harbor Hearth")
        XCTAssertEqual(state.resolvedPlaceID, "place_123")
        XCTAssertNotEqual(state.searchText, state.resolvedPlaceID)
        XCTAssertTrue(state.hasUnpersistedSelection)
    }

    func testOnboardingPlaceSearchStateRequiresExplicitSelectionForFreeformSearchText() {
        var state = OnboardingPlaceSearchState()

        state.updateSearchText("Harbor Hearth")

        XCTAssertTrue(state.requiresSelection)
        XCTAssertNil(state.resolvedPlaceID)
        XCTAssertTrue(state.shouldSearch)
    }

    func testOnboardingPlaceSearchStateTracksPersistedPlaceIDBehindSelectedLabel() {
        var state = OnboardingPlaceSearchState(persistedPlaceId: "place_123")

        XCTAssertEqual(state.searchText, "place_123")
        XCTAssertEqual(state.resolvedPlaceID, "place_123")

        state.selectSuggestion(
            .init(
                placeId: "place_456",
                primaryText: "Harbor Hearth",
                secondaryText: "123 Main St, Rochester, NY"
            )
        )

        XCTAssertEqual(state.resolvedPlaceID, "place_456")
        XCTAssertTrue(state.hasUnpersistedSelection)
    }

    func testOnboardingPlaceSearchStateMarksSelectionPersistedWhenAccountStateRefreshesWithSamePlaceID() {
        var state = OnboardingPlaceSearchState()
        state.selectSuggestion(
            .init(
                placeId: "place_456",
                primaryText: "Harbor Hearth",
                secondaryText: "123 Main St, Rochester, NY"
            )
        )

        state.synchronizePersistedPlaceID("place_456")

        XCTAssertEqual(state.searchText, "Harbor Hearth")
        XCTAssertEqual(state.resolvedPlaceID, "place_456")
        XCTAssertFalse(state.hasUnpersistedSelection)
    }

    func testOnboardingPlaceSearchLocationSessionCachesAuthorizedLocationForFiveMinutes() async {
        let expected = OnboardingPlaceSearchLocationContext(
            latitude: 43.1553,
            longitude: -77.609,
            accuracyMeters: 25
        )
        let provider = RecordingOnboardingPlaceSearchLocationProvider(result: expected)
        var currentTime = Date(timeIntervalSince1970: 1_713_000_000)
        let session = OnboardingPlaceSearchLocationSession(
            provider: provider,
            now: { currentTime }
        )

        let first = await session.currentFreshLocationContext()
        currentTime.addTimeInterval(60)
        let second = await session.currentFreshLocationContext()

        XCTAssertEqual(first, expected)
        XCTAssertEqual(second, expected)
        XCTAssertEqual(provider.requestCount, 1)
    }

    func testOnboardingPlaceSearchLocationSessionReturnsNilAfterDeniedLookupWithoutRetrying() async {
        let provider = RecordingOnboardingPlaceSearchLocationProvider(result: nil)
        let session = OnboardingPlaceSearchLocationSession(provider: provider)

        let first = await session.currentFreshLocationContext()
        let second = await session.currentFreshLocationContext()

        XCTAssertNil(first)
        XCTAssertNil(second)
        XCTAssertEqual(provider.requestCount, 1)
    }

    func testOnboardingPlaceSearchLocationSessionExpiresCachedLocationWithoutRefetching() async {
        let expected = OnboardingPlaceSearchLocationContext(
            latitude: 43.1553,
            longitude: -77.609,
            accuracyMeters: 25
        )
        let provider = RecordingOnboardingPlaceSearchLocationProvider(result: expected)
        var currentTime = Date(timeIntervalSince1970: 1_713_000_000)
        let session = OnboardingPlaceSearchLocationSession(
            provider: provider,
            now: { currentTime }
        )

        _ = await session.currentFreshLocationContext()
        currentTime.addTimeInterval(301)
        let expired = await session.currentFreshLocationContext()

        XCTAssertNil(expired)
        XCTAssertEqual(provider.requestCount, 1)
    }

    func testSearchOnboardingPlacesPassesOptionalLocationContextToAPI() async throws {
        let api = MockStudioAPI(accountState: makeAccountState(currentStep: 5))
        let model = makeModel(apiClient: api)
        await model.bootstrap()
        let locationContext = OnboardingPlaceSearchLocationContext(
            latitude: 43.1553,
            longitude: -77.609,
            accuracyMeters: 25
        )

        _ = try await model.searchOnboardingPlaces(
            "Harbor Hearth",
            sessionToken: "session-123",
            locationContext: locationContext
        )

        XCTAssertEqual(api.lastPlaceSearchLocationContext, locationContext)
    }

    func testCompleteOnboardingSetupGeneratesWebsiteCompletesOnboardingAndRoutesToStudio() async throws {
        let api = MockStudioAPI(
            accountState: makeAccountState(
                currentStep: 8,
                verification: completeVerification()
            )
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        try await model.completeOnboardingSetup()

        XCTAssertEqual(api.lastGeneratedWebsiteRestaurantID, api.accountState.restaurant.id)
        XCTAssertEqual(api.lastCompletedOnboardingRestaurantID, api.accountState.restaurant.id)
        XCTAssertEqual(model.accessState, .studioReady)
        XCTAssertTrue(model.accountState?.onboarding.completed ?? false)
        XCTAssertEqual(model.accountState?.redirectTarget, .dashboard)
    }

    private func makeModel(
        apiClient: any StudioAPI,
        haptics: any HapticsPlaying = NoopHapticsPlayer()
    ) -> AppModel {
        let mockCallbackAuthenticator = MockCallbackURLAuthenticator()
        return AppModel(
            sessionStore: InMemorySessionStore(
                session: NativeAuthSession(
                    accessToken: "mock-access-token",
                    refreshToken: "mock-refresh-token",
                    sessionId: "mock-session-id"
                )
            ),
            appStateStore: InMemoryAppStateStore(),
            callbackAuthenticator: mockCallbackAuthenticator,
            socialCallbackAuthenticator: mockCallbackAuthenticator,
            haptics: haptics,
            apiClientOverride: apiClient
        )
    }

    private func makeAccountState(
        currentStep: Int,
        activation: ActivationDraft = ActivationDraft(),
        channelConnections: SocialConnections = .empty,
        verification: VerificationDraft = VerificationDraft()
    ) -> MobileAccountState {
        let session = PreviewFixtures.session
        return MobileAccountState(
            user: .init(
                id: session.user.id,
                email: session.user.email,
                firstName: session.user.firstName,
                lastName: session.user.lastName,
                profilePictureUrl: session.user.profilePictureUrl
            ),
            restaurant: .init(
                id: session.restaurant.id,
                name: session.restaurant.name,
                role: session.restaurant.role,
                subscriptionStatus: session.restaurant.subscriptionStatus,
                subscriptionPlan: session.restaurant.subscriptionPlan
            ),
            redirectTarget: .onboarding,
            channelConnections: channelConnections,
            onboarding: makeOnboarding(
                currentStep: currentStep,
                activation: activation,
                verification: verification
            )
        )
    }

    private func makeSocialConnections(
        instagramConnected: Bool = false,
        facebookConnected: Bool = false
    ) -> SocialConnections {
        SocialConnections(
            instagram: .init(
                connected: instagramConnected,
                displayName: instagramConnected ? "Harbor Hearth Instagram" : nil,
                needsReconnect: false,
                accountId: instagramConnected ? "ig_business_1" : nil,
                businessAccountId: instagramConnected ? "ig_business_1" : nil,
                pageId: nil
            ),
            facebook: .init(
                connected: facebookConnected,
                displayName: facebookConnected ? "Harbor Hearth Facebook" : nil,
                needsReconnect: false,
                accountId: facebookConnected ? "facebook_page_1" : nil,
                businessAccountId: nil,
                pageId: facebookConnected ? "facebook_page_1" : nil
            )
        )
    }

    private func makeOnboarding(
        currentStep: Int,
        activation: ActivationDraft = ActivationDraft(),
        verification: VerificationDraft = VerificationDraft(),
        menuWebsiteSlug: String? = nil,
        websiteSlug: String? = nil
    ) -> MobileAccountState.Onboarding {
        MobileAccountState.Onboarding(
            totalSteps: 8,
            currentStep: currentStep,
            completed: false,
            websiteUrl: nil,
            googlePlaceId: nil,
            primaryForwardNumber: nil,
            requiresForwardNumber: true,
            verificationComplete: false,
            activation: activation,
            menu: .init(
                status: "completed",
                itemCount: 12,
                categoryCount: 4,
                error: nil,
                startedAt: nil,
                lastSyncedAt: "2026-04-07T12:00:00Z",
                websiteSlug: menuWebsiteSlug,
                unsupported: false
            ),
            pos: .init(
                connected: false,
                provider: nil,
                orderingSiteType: nil,
                installSource: nil,
                isCloverMarketplace: false
            ),
            operations: .init(),
            verification: verification,
            website: .init(slug: websiteSlug, generatedAt: nil),
            branding: .init(
                scrapedBrandData: [:],
                brandLogoPath: nil,
                brandLogoSourceUrl: nil,
                brandLogoStatus: "ready",
                brandLogoError: nil
            )
        )
    }

    private func businessOnlyVerification() -> VerificationDraft {
        VerificationDraft(
            legalBusinessName: "Harbor Hearth LLC",
            dbaName: "Harbor Hearth",
            ein: "12-3456789",
            businessType: "restaurant"
        )
    }

    private func representativeReadyVerification() -> VerificationDraft {
        VerificationDraft(
            legalBusinessName: "Harbor Hearth LLC",
            dbaName: "Harbor Hearth",
            ein: "12-3456789",
            businessType: "restaurant",
            repFirstName: "Morgan",
            repLastName: "Stone",
            repEmail: "morgan@example.com",
            repPhone: "5555550101",
            repJobTitle: "Owner",
            repJobPosition: "Owner"
        )
    }

    private func completeVerification() -> VerificationDraft {
        VerificationDraft(
            legalBusinessName: "Harbor Hearth LLC",
            dbaName: "Harbor Hearth",
            ein: "12-3456789",
            businessType: "restaurant",
            repFirstName: "Morgan",
            repLastName: "Stone",
            repEmail: "morgan@example.com",
            repPhone: "5555550101",
            repJobTitle: "Owner",
            repJobPosition: "Owner",
            streetAddress: "123 Main St",
            city: "Rochester",
            state: "NY",
            zipCode: "14604"
        )
    }

    private func waitForHapticEvents(
        in haptics: OnboardingRecordingHapticsPlayer,
        minimumCount: Int = 1
    ) async {
        for _ in 0..<10 {
            if haptics.events.count >= minimumCount {
                return
            }
            try? await Task.sleep(for: .milliseconds(10))
        }
    }

    func testUploadOnboardingActivationImageReturnsDurableURLWithoutPersistingSelection() async throws {
        let accountState = makeAccountState(currentStep: 2)
        let api = MockStudioAPI(accountState: accountState)
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let testData = Data("test-image-data".utf8)
        let imageURL = try await model.uploadOnboardingActivationImage(
            data: testData,
            mimeType: "image/jpeg"
        )

        XCTAssertEqual(api.lastOnboardingActivationUploadMimeType, "image/jpeg")
        XCTAssertEqual(api.lastOnboardingActivationUploadByteCount, testData.count)
        XCTAssertTrue(imageURL.contains("/api/mobile/onboarding/activation/image/"))
        XCTAssertNil(model.accountState?.onboarding.activation.selectedImageUrl)
        XCTAssertNil(model.accountState?.onboarding.activation.selectionMode)
    }

    func testOnboardingFoodPhotoSelectionKeepsFoodSelectionOnly() async throws {
        let activation = ActivationDraft(
            foodImageCandidates: [.string("https://example.com/food.jpg")]
        )
        let accountState = makeAccountState(currentStep: 2, activation: activation)
        let api = MockStudioAPI(accountState: accountState)
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        XCTAssertEqual(
            model.accountState?.onboarding.activation.foodImageCandidates,
            activation.foodImageCandidates
        )
    }

    func testOnboardingActivationPreservesUserUploadSelectionMode() async throws {
        let activation = ActivationDraft(
            selectedImageUrl: "https://example.com/uploaded.jpg",
            selectionMode: "user_upload"
        )
        let accountState = makeAccountState(currentStep: 2, activation: activation)
        let api = MockStudioAPI(accountState: accountState)
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        XCTAssertEqual(model.accountState?.onboarding.activation.selectedImageUrl, "https://example.com/uploaded.jpg")
        XCTAssertEqual(model.accountState?.onboarding.activation.selectionMode, "user_upload")
    }

    func testOnboardingActivationSavesWithCorrectSelectionModeForCandidate() async throws {
        let activation = ActivationDraft(
            foodImageCandidates: [.string("https://example.com/food.jpg")],
            selectedImageUrl: "https://example.com/food.jpg",
            selectionMode: "food_candidate"
        )
        let accountState = makeAccountState(currentStep: 2, activation: activation)
        let api = MockStudioAPI(accountState: accountState)
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        // When saving a food candidate, the selection mode should be preserved
        try await model.updateOnboardingActivation(
            ActivationDraft(
                selectedImageUrl: "https://example.com/food.jpg",
                selectionMode: "food_candidate"
            )
        )

        XCTAssertEqual(model.accountState?.onboarding.activation.selectedImageUrl, "https://example.com/food.jpg")
        XCTAssertEqual(model.accountState?.onboarding.activation.selectionMode, "food_candidate")
    }

    func testUpdateOnboardingActivationKeepsSelectedImageWhenImmediateAccountRefreshIsStale() async throws {
        let selectedImageURL = "https://images.example.com/plate.jpg"
        let api = StaleActivationRefreshStudioAPI(
            accountState: makeAccountState(currentStep: 2),
            staleAccountState: makeAccountState(currentStep: 3)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        try await model.updateOnboardingActivation(
            ActivationDraft(
                selectedImageUrl: selectedImageURL,
                selectionMode: "food_candidate"
            )
        )

        XCTAssertEqual(model.displayedOnboardingFlowScreen, .videoGeneration)
        XCTAssertEqual(model.accountState?.onboarding.activation.selectedImageUrl, selectedImageURL)
        XCTAssertEqual(model.accountState?.onboarding.activation.selectionMode, "food_candidate")

        let project = try await model.prepareOnboardingActivationProject()

        XCTAssertEqual(api.lastStartedActivationImageURL, selectedImageURL)
        XCTAssertEqual(project.inputImageUrl, selectedImageURL)
    }

    func testStartOnboardingActivationProjectKeepsLinkedProjectWhenImmediateAccountRefreshIsStale() async throws {
        let selectedImageURL = "https://images.example.com/plate.jpg"
        let activation = ActivationDraft(
            selectedImageUrl: selectedImageURL,
            selectionMode: "food_candidate"
        )
        let api = StaleActivationProjectRefreshStudioAPI(
            accountState: makeAccountState(currentStep: 3, activation: activation),
            staleAccountState: makeAccountState(currentStep: 3, activation: activation)
        )
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let project = try await model.prepareOnboardingActivationProject()

        XCTAssertEqual(model.accountState?.onboarding.activation.activationStudioProjectId, project.id)
        XCTAssertEqual(model.accountState?.onboarding.activation.videoStatus, "queued")
        XCTAssertEqual(model.project(for: project.id)?.id, project.id)
    }

    func testActivationDraftEncodesCanonicalSnakeCaseKeysForMobilePatch() throws {
        let activation = ActivationDraft(
            selectedImageUrl: "https://example.com/food.jpg",
            selectionMode: "food_candidate",
            activationStudioProjectId: "project-123",
            videoStatus: "queued",
            videoSkipReason: "user_skipped",
            videoPreviewAcknowledged: true,
            publishStatus: "queued",
            publishTargets: ["instagram", "facebook"],
            publishCompletedChannels: ["instagram"],
            publishFailedChannels: ["facebook"],
            publishSkipReason: "video_skipped"
        )

        let data = try JSONEncoder().encode(activation)
        let payload = try XCTUnwrap(
            JSONSerialization.jsonObject(with: data) as? [String: Any]
        )

        XCTAssertEqual(payload["selected_image_url"] as? String, "https://example.com/food.jpg")
        XCTAssertEqual(payload["selection_mode"] as? String, "food_candidate")
        XCTAssertEqual(payload["activation_studio_project_id"] as? String, "project-123")
        XCTAssertEqual(payload["video_status"] as? String, "queued")
        XCTAssertEqual(payload["video_skip_reason"] as? String, "user_skipped")
        XCTAssertEqual(payload["video_preview_acknowledged"] as? Bool, true)
        XCTAssertEqual(payload["publish_status"] as? String, "queued")
        XCTAssertEqual(payload["publish_targets"] as? [String], ["instagram", "facebook"])
        XCTAssertEqual(payload["publish_completed_channels"] as? [String], ["instagram"])
        XCTAssertEqual(payload["publish_failed_channels"] as? [String], ["facebook"])
        XCTAssertEqual(payload["publish_skip_reason"] as? String, "video_skipped")
        XCTAssertNil(payload["default_interior_image_url"])
        XCTAssertNil(payload["selected_interior_image_url"])
        XCTAssertNil(payload["interior_selection_mode"])
        XCTAssertNil(payload["selectedImageUrl"])
    }

    func testOnboardingVideoGenerationErrorMessageIgnoresCancellation() {
        XCTAssertNil(onboardingVideoGenerationErrorMessage(for: CancellationError()))

        let urlCancellation = NSError(domain: NSURLErrorDomain, code: NSURLErrorCancelled)
        XCTAssertNil(onboardingVideoGenerationErrorMessage(for: urlCancellation))
    }
}

@MainActor
private final class ForceTrackingStudioAPI: MockStudioAPI {
    private(set) var recordedForce: Bool?

    override func refreshWebsiteAssets(
        restaurantID: String,
        websiteURL: String,
        purpose: String,
        force: Bool,
        accessToken: String
    ) async throws -> ActivationDraft {
        recordedForce = force
        return try await super.refreshWebsiteAssets(
            restaurantID: restaurantID,
            websiteURL: websiteURL,
            purpose: purpose,
            force: force,
            accessToken: accessToken
        )
    }
}

@MainActor
private final class DeferredWebsiteScanStudioAPI: MockStudioAPI {
    private var refreshContinuation: CheckedContinuation<Void, Never>?
    private let refreshedAccountState: MobileAccountState?
    private var shouldReturnRefreshedAccountState = false

    init(
        accountState: MobileAccountState,
        refreshedAccountState: MobileAccountState? = nil
    ) {
        self.refreshedAccountState = refreshedAccountState
        super.init(accountState: accountState)
    }

    override func refreshWebsiteAssets(
        restaurantID: String,
        websiteURL: String,
        purpose: String,
        force: Bool,
        accessToken: String
    ) async throws -> ActivationDraft {
        await withCheckedContinuation { continuation in
            refreshContinuation = continuation
        }
        let activation = try await super.refreshWebsiteAssets(
            restaurantID: restaurantID,
            websiteURL: websiteURL,
            purpose: purpose,
            force: force,
            accessToken: accessToken
        )
        shouldReturnRefreshedAccountState = refreshedAccountState != nil
        return activation
    }

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        if shouldReturnRefreshedAccountState, let refreshedAccountState {
            shouldReturnRefreshedAccountState = false
            return refreshedAccountState
        }

        return try await super.fetchAccountState(accessToken: accessToken)
    }

    func resumeRefreshWebsiteAssets() {
        refreshContinuation?.resume()
        refreshContinuation = nil
    }
}

@MainActor
private final class FailingWebsiteScanStudioAPI: MockStudioAPI {
    let error: APIClientError

    init(accountState: MobileAccountState, error: APIClientError) {
        self.error = error
        super.init(accountState: accountState)
    }

    override func refreshWebsiteAssets(
        restaurantID: String,
        websiteURL: String,
        purpose: String,
        force: Bool,
        accessToken: String
    ) async throws -> ActivationDraft {
        throw error
    }
}

@MainActor
private final class RecordingOnboardingPlaceSearchLocationProvider: OnboardingPlaceSearchLocationProviding {
    private let result: OnboardingPlaceSearchLocationContext?
    private(set) var requestCount = 0

    init(result: OnboardingPlaceSearchLocationContext?) {
        self.result = result
    }

    func requestLocationContext() async -> OnboardingPlaceSearchLocationContext? {
        requestCount += 1
        return result
    }
}

@MainActor
private final class StaleWebsiteScanRefreshStudioAPI: MockStudioAPI {
    private let refreshedAccountState: MobileAccountState
    private let scannedActivation: ActivationDraft

    init(
        accountState: MobileAccountState,
        refreshedAccountState: MobileAccountState,
        scannedActivation: ActivationDraft
    ) {
        self.refreshedAccountState = refreshedAccountState
        self.scannedActivation = scannedActivation
        super.init(accountState: accountState)
    }

    override func refreshWebsiteAssets(
        restaurantID: String,
        websiteURL: String,
        purpose: String,
        force: Bool,
        accessToken: String
    ) async throws -> ActivationDraft {
        return scannedActivation
    }

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        refreshedAccountState
    }
}

@MainActor
private final class StaleActivationRefreshStudioAPI: MockStudioAPI {
    private let staleAccountState: MobileAccountState
    private var shouldReturnStaleAccountState = false

    init(accountState: MobileAccountState, staleAccountState: MobileAccountState) {
        self.staleAccountState = staleAccountState
        super.init(accountState: accountState)
    }

    override func updateOnboardingActivation(
        accessToken: String,
        updates: ActivationDraft
    ) async throws {
        try await super.updateOnboardingActivation(accessToken: accessToken, updates: updates)
        shouldReturnStaleAccountState = true
    }

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        if shouldReturnStaleAccountState {
            shouldReturnStaleAccountState = false
            return staleAccountState
        }
        return try await super.fetchAccountState(accessToken: accessToken)
    }
}

@MainActor
private final class ActivationCountingStudioAPI: MockStudioAPI {
    private(set) var updateOnboardingActivationCallCount = 0

    override func updateOnboardingActivation(
        accessToken: String,
        updates: ActivationDraft
    ) async throws {
        updateOnboardingActivationCallCount += 1
        try await super.updateOnboardingActivation(accessToken: accessToken, updates: updates)
    }
}

@MainActor
private final class SocialConnectAdvancingStudioAPI: MockStudioAPI {
    private let refreshedAccountState: MobileAccountState
    private var shouldReturnRefreshedAccountState = false
    private(set) var lastActivationUpdates: ActivationDraft?

    init(accountState: MobileAccountState, refreshedAccountState: MobileAccountState) {
        self.refreshedAccountState = refreshedAccountState
        super.init(accountState: accountState)
    }

    override func updateOnboardingActivation(
        accessToken: String,
        updates: ActivationDraft
    ) async throws {
        lastActivationUpdates = updates
        try await super.updateOnboardingActivation(accessToken: accessToken, updates: updates)
        shouldReturnRefreshedAccountState = true
    }

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        if shouldReturnRefreshedAccountState {
            shouldReturnRefreshedAccountState = false
            return refreshedAccountState
        }

        return try await super.fetchAccountState(accessToken: accessToken)
    }
}

@MainActor
private final class StaleActivationProjectRefreshStudioAPI: MockStudioAPI {
    private let staleAccountState: MobileAccountState
    private var shouldReturnStaleAccountState = false

    init(accountState: MobileAccountState, staleAccountState: MobileAccountState) {
        self.staleAccountState = staleAccountState
        super.init(accountState: accountState)
    }

    override func startOnboardingActivationProject(
        selectedImageURL: String,
        accessToken: String
    ) async throws -> ActivationProjectStartResponse {
        let response = try await super.startOnboardingActivationProject(
            selectedImageURL: selectedImageURL,
            accessToken: accessToken
        )
        shouldReturnStaleAccountState = true
        return response
    }

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        if shouldReturnStaleAccountState {
            shouldReturnStaleAccountState = false
            return staleAccountState
        }
        return try await super.fetchAccountState(accessToken: accessToken)
    }
}

@MainActor
private final class RestartTrackingOnboardingStudioAPI: MockStudioAPI {
    private(set) var restartCallCount = 0

    override func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        if restart {
            restartCallCount += 1
        }
        return try await super.startAgent(
            projectID: projectID,
            accessToken: accessToken,
            brief: brief,
            restart: restart
        )
    }
}

@MainActor
private final class OnboardingRecordingHapticsPlayer: HapticsPlaying {
    private(set) var events: [SettroHapticEvent] = []

    func play(_ event: SettroHapticEvent) {
        events.append(event)
    }
}
