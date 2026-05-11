import AVFoundation
import XCTest
import UIKit
@testable import SettroStudioMobile

@MainActor
final class AppModelTests: XCTestCase {
    func testGenerationNavigationTitleChangesToGeneratedAfterReadyTransition() {
        XCTAssertEqual(
            generationNavigationTitle(projectStatus: .generating, hasTransitionedToReady: false),
            "Generating"
        )
        XCTAssertEqual(
            generationNavigationTitle(projectStatus: .ready, hasTransitionedToReady: false),
            "Generated"
        )
        XCTAssertEqual(
            generationNavigationTitle(projectStatus: .generating, hasTransitionedToReady: true),
            "Generated"
        )
    }

    func testGenerationReadyPlaybackConfigurationStartsUnmutedInPlaybackMode() {
        let configuration = GenerationReadyPlaybackConfiguration.initial(isMuted: false)

        XCTAssertFalse(configuration.isMuted)
        XCTAssertEqual(configuration.audioSessionCategory, .playback)
        XCTAssertEqual(configuration.audioSessionMode, .moviePlayback)
        XCTAssertEqual(configuration.audioSessionOptions, [])
    }

    func testGenerationReadyPlaybackControllerAppliesConfigurationToPlayer() {
        let audioSessionConfigurator = RecordingGenerationReadyAudioSessionConfigurator()
        let controller = GenerationReadyPlaybackController(
            audioSessionConfigurator: audioSessionConfigurator
        )
        let configuration = GenerationReadyPlaybackConfiguration.initial(isMuted: false)

        let player = controller.makePlayer(
            for: URL(string: "https://videos.example.com/reel.mp4")!,
            configuration: configuration
        )

        XCTAssertFalse(player.isMuted)
        XCTAssertEqual(audioSessionConfigurator.recordedCategory, .playback)
        XCTAssertEqual(audioSessionConfigurator.recordedMode, .moviePlayback)
        XCTAssertEqual(audioSessionConfigurator.recordedOptions, [])
    }

    func testGenerationReadyPlaybackControllerMuteToggleKeepsPlayerInSync() {
        let controller = GenerationReadyPlaybackController(
            audioSessionConfigurator: RecordingGenerationReadyAudioSessionConfigurator()
        )
        let player = AVPlayer(url: URL(string: "https://videos.example.com/reel.mp4")!)

        controller.applyMuteState(true, to: player)
        XCTAssertTrue(player.isMuted)

        controller.applyMuteState(false, to: player)
        XCTAssertFalse(player.isMuted)
    }

    func testStudioHomeHeroUsesStretchModeWhenProjectHasSourceImage() {
        XCTAssertEqual(
            StudioProjectImageLayout.heroImageScalingMode(for: PreviewFixtures.readyProject),
            .stretch
        )
    }

    func testStudioHomeHeroKeepsStretchModeForEmptyDraftPlaceholder() {
        var emptyDraft = PreviewFixtures.draftProject
        emptyDraft.inputImageUrl = nil

        XCTAssertEqual(
            StudioProjectImageLayout.heroImageScalingMode(for: emptyDraft),
            .stretch
        )
    }

    func testProjectHeroKeepsStretchModeWhenProjectIsUnavailable() {
        XCTAssertEqual(
            StudioProjectImageLayout.heroImageScalingMode(for: nil),
            .stretch
        )
    }

    func testBootstrapLoadsSessionAndProjectsFromMockAPI() async {
        let model = makeModel()

        await model.bootstrap()

        XCTAssertEqual(model.authState, .signedIn)
        XCTAssertEqual(model.session?.user.email, PreviewFixtures.session.user.email)
        XCTAssertEqual(model.session?.restaurant.id, PreviewFixtures.session.restaurant.id)
        XCTAssertFalse(model.projects.isEmpty)
        XCTAssertEqual(model.projects.first?.id, PreviewFixtures.draftProject.id)
    }

    func testBootstrapDoesNotClearStoredCredentialsOnTransientSessionFailure() async {
        let sessionStore = InMemorySessionStore(legacyAccessToken: "legacy-access-token")
        let api = FailingSessionStudioAPI(
            error: APIClientError.server(
                statusCode: 503,
                code: "mobile_session_unavailable",
                message: "Try again later."
            )
        )
        let model = AppModel(
            sessionStore: sessionStore,
            apiClientOverride: api
        )

        await model.bootstrap()

        XCTAssertEqual(
            sessionStore.loadLegacyAccessToken(),
            "legacy-access-token",
            "Transient session failures should not wipe stored credentials."
        )
        XCTAssertNotEqual(
            model.authState,
            .signedOut,
            "Transient bootstrap failures should not force a logout."
        )
    }

    func testBootstrapRefreshesExpiredNativeSessionBeforeFetchingSession() async {
        let expiredAccessToken = makeUnsignedJWT(
            sessionID: "expired_session",
            expiration: Date().addingTimeInterval(-600)
        )
        let refreshedAccessToken = makeUnsignedJWT(
            sessionID: "refreshed_session",
            expiration: Date().addingTimeInterval(3600)
        )
        let api = RefreshingStudioAPI(refreshedAccessToken: refreshedAccessToken)
        let model = AppModel(
            sessionStore: InMemorySessionStore(
                session: NativeAuthSession(
                    accessToken: expiredAccessToken,
                    refreshToken: "refresh_token_123",
                    sessionId: "expired_session"
                )
            ),
            apiClientOverride: api
        )

        await model.bootstrap()

        XCTAssertEqual(api.refreshCallCount, 1)
        XCTAssertEqual(api.lastFetchSessionAccessToken, refreshedAccessToken)
        XCTAssertEqual(model.authState, .signedIn)
    }

    func testRefreshFailureSignsOutOnInvalidGrant() async {
        let expiredAccessToken = makeUnsignedJWT(
            sessionID: "expired_session",
            expiration: Date().addingTimeInterval(-600)
        )
        let api = InvalidGrantRefreshStudioAPI()
        let sessionStore = InMemorySessionStore(
            session: NativeAuthSession(
                accessToken: expiredAccessToken,
                refreshToken: "refresh_token_123",
                sessionId: "expired_session"
            )
        )
        let model = AppModel(
            sessionStore: sessionStore,
            apiClientOverride: api
        )

        await model.bootstrap()

        XCTAssertEqual(model.authState, .signedOut)
        XCTAssertNil(sessionStore.loadSession())
    }

    func testAuthenticatedRequestRetriesOnceAfterUnauthorized() async throws {
        let initialAccessToken = makeUnsignedJWT(
            sessionID: "session_initial",
            expiration: Date().addingTimeInterval(3600)
        )
        let refreshedAccessToken = makeUnsignedJWT(
            sessionID: "session_refreshed",
            expiration: Date().addingTimeInterval(7200)
        )
        let api = UnauthorizedThenRefreshStudioAPI(refreshedAccessToken: refreshedAccessToken)
        let model = AppModel(
            sessionStore: InMemorySessionStore(
                session: NativeAuthSession(
                    accessToken: initialAccessToken,
                    refreshToken: "refresh_token_123",
                    sessionId: "session_initial"
                )
            ),
            apiClientOverride: api
        )

        try await model.refreshProjects()

        XCTAssertEqual(api.fetchProjectsCallCount, 2)
        XCTAssertEqual(api.refreshCallCount, 1)
        XCTAssertEqual(api.lastFetchProjectsAccessToken, refreshedAccessToken)
    }

    func testSignInStoresFullNativeSessionAfterAuthenticatorExchange() async {
        let expectedSession = NativeAuthSession(
            accessToken: makeUnsignedJWT(
                sessionID: "session_signed_in",
                expiration: Date().addingTimeInterval(3600)
            ),
            refreshToken: "refresh_token_123",
            sessionId: "session_signed_in"
        )
        let sessionStore = InMemorySessionStore()
        let model = AppModel(
            sessionStore: sessionStore,
            authenticatorOverride: MockWorkOSAuthenticator(session: expectedSession),
            apiClientOverride: MockStudioAPI()
        )

        await model.signIn()

        XCTAssertEqual(sessionStore.loadSession(), expectedSession)
        XCTAssertEqual(model.authState, .signedIn)
    }

    func testSignUpPassesRestaurantDetailsIntoAuthenticatorIntent() async {
        let expectedSession = NativeAuthSession(
            accessToken: makeUnsignedJWT(
                sessionID: "session_signed_up",
                expiration: Date().addingTimeInterval(3600)
            ),
            refreshToken: "refresh_token_123",
            sessionId: "session_signed_up"
        )
        let authenticator = RecordingWorkOSAuthenticator(session: expectedSession)
        let sessionStore = InMemorySessionStore()
        let model = AppModel(
            sessionStore: sessionStore,
            authenticatorOverride: authenticator,
            apiClientOverride: MockStudioAPI()
        )

        await model.signUp(
            restaurantName: "Harbor Hearth",
            referralCode: "CHEF42"
        )

        XCTAssertEqual(
            authenticator.lastIntent,
            .signUp(restaurantName: "Harbor Hearth", referralCode: "CHEF42")
        )
        XCTAssertEqual(sessionStore.loadSession(), expectedSession)
    }

    func testBootstrapRoutesToOnboardingWithoutFetchingStudioSession() async {
        let api = OnboardingRequiredStudioAPI()
        let model = makeModel(apiClient: api)

        await model.bootstrap()

        XCTAssertEqual(model.authState, .signedIn)
        XCTAssertEqual(model.accessState, .onboardingRequired)
        XCTAssertNotNil(model.accountState)
        XCTAssertNil(model.session)
        XCTAssertEqual(api.fetchSessionCallCount, 0)
    }

    func testBootstrapRestoresPersistedOnboardingActivationWhenServerStateLags() async {
        let sessionStore = InMemorySessionStore(
            session: NativeAuthSession(
                accessToken: "mock-access-token",
                refreshToken: "mock-refresh-token",
                sessionId: "mock-session-id"
            )
        )
        let appStateStore = InMemoryAppStateStore()
        let cachedAccountState = makeOnboardingAccountState(
            currentStep: 2,
            activation: ActivationDraft(
                foodImageCandidates: [
                    .object([
                        "url": .string("https://images.example.com/cached-food-1.jpg"),
                        "label": .string("Food"),
                    ]),
                    .object([
                        "url": .string("https://images.example.com/cached-food-2.jpg"),
                        "label": .string("Food"),
                    ]),
                ],
                imageScanSummary: ["status": .string("ready")]
            )
        )

        let cachingModel = AppModel(
            sessionStore: sessionStore,
            appStateStore: appStateStore,
            apiClientOverride: MockStudioAPI(accountState: cachedAccountState)
        )
        await cachingModel.bootstrap()

        let staleAccountState = makeOnboardingAccountState(currentStep: 1)
        let restoredModel = AppModel(
            sessionStore: sessionStore,
            appStateStore: appStateStore,
            apiClientOverride: MockStudioAPI(accountState: staleAccountState)
        )

        XCTAssertEqual(restoredModel.accountState?.onboarding.currentStep, 2)
        XCTAssertEqual(restoredModel.accountState?.onboarding.activation.foodImageCandidates?.count, 2)

        await restoredModel.bootstrap()

        XCTAssertEqual(restoredModel.accountState?.onboarding.currentStep, 2)
        XCTAssertEqual(restoredModel.accountState?.onboarding.activation.foodImageCandidates?.count, 2)
    }

    func testBootstrapRestoresPersistedOnboardingLinkedProjectWhenServerStateLags() async throws {
        let sessionStore = InMemorySessionStore(
            session: NativeAuthSession(
                accessToken: "mock-access-token",
                refreshToken: "mock-refresh-token",
                sessionId: "mock-session-id"
            )
        )
        let appStateStore = InMemoryAppStateStore()
        var linkedProject = PreviewFixtures.generatingProject
        linkedProject.id = "project-cached-onboarding"
        linkedProject.inputImageUrl = "https://images.example.com/cached-plate.jpg"
        linkedProject.agentStatus = .readyToGenerate
        linkedProject.agentMessages = [
            .init(
                id: "assistant-message-1",
                projectId: linkedProject.id,
                restaurantId: linkedProject.restaurantId,
                role: .assistant,
                messageType: .action,
                content: "The concept is locked. Generate when you’re ready.",
                chips: ["Generate"],
                questionId: nil,
                actionId: "generate",
                actionLabel: "Generate",
                metadata: nil
            ),
        ]
        let cachedAccountState = makeOnboardingAccountState(
            currentStep: 3,
            activation: ActivationDraft(
                selectedImageUrl: linkedProject.inputImageUrl,
                selectionMode: "food_candidate",
                activationStudioProjectId: linkedProject.id,
                videoStatus: "queued"
            )
        )

        let cachingModel = AppModel(
            sessionStore: sessionStore,
            appStateStore: appStateStore,
            apiClientOverride: MockStudioAPI(
                projects: [linkedProject],
                accountState: cachedAccountState
            )
        )
        await cachingModel.bootstrap()
        _ = try await cachingModel.refreshProject(projectID: linkedProject.id)

        let staleAccountState = makeOnboardingAccountState(currentStep: 1)
        let restoredModel = AppModel(
            sessionStore: sessionStore,
            appStateStore: appStateStore,
            apiClientOverride: MockStudioAPI(accountState: staleAccountState)
        )

        XCTAssertEqual(restoredModel.accountState?.onboarding.currentStep, 3)
        XCTAssertEqual(
            restoredModel.accountState?.onboarding.activation.activationStudioProjectId,
            linkedProject.id
        )
        XCTAssertEqual(restoredModel.project(for: linkedProject.id)?.id, linkedProject.id)

        await restoredModel.bootstrap()

        XCTAssertEqual(restoredModel.accountState?.onboarding.currentStep, 3)
        XCTAssertEqual(
            restoredModel.accountState?.onboarding.activation.activationStudioProjectId,
            linkedProject.id
        )
        XCTAssertEqual(restoredModel.project(for: linkedProject.id)?.id, linkedProject.id)
    }

    func testBootstrapRestoresPersistedLaterOnboardingStepWhenServerStateLags() async {
        let sessionStore = InMemorySessionStore(
            session: NativeAuthSession(
                accessToken: "mock-access-token",
                refreshToken: "mock-refresh-token",
                sessionId: "mock-session-id"
            )
        )
        let appStateStore = InMemoryAppStateStore()
        let cachedAccountState = makeOnboardingAccountState(
            currentStep: 6,
            activation: ActivationDraft(
                selectedImageUrl: "https://images.example.com/cached-food.jpg",
                selectionMode: "food_candidate",
                activationStudioProjectId: "project-step-6",
                videoStatus: "succeeded",
                publishStatus: "queued"
            )
        )

        let cachingModel = AppModel(
            sessionStore: sessionStore,
            appStateStore: appStateStore,
            apiClientOverride: MockStudioAPI(accountState: cachedAccountState)
        )
        await cachingModel.bootstrap()

        let staleAccountState = makeOnboardingAccountState(currentStep: 2)
        let restoredModel = AppModel(
            sessionStore: sessionStore,
            appStateStore: appStateStore,
            apiClientOverride: MockStudioAPI(accountState: staleAccountState)
        )

        XCTAssertEqual(restoredModel.accountState?.onboarding.currentStep, 6)
        XCTAssertEqual(restoredModel.accountState?.onboarding.activation.publishStatus, "queued")

        await restoredModel.bootstrap()

        XCTAssertEqual(restoredModel.accountState?.onboarding.currentStep, 6)
        XCTAssertEqual(restoredModel.accountState?.onboarding.activation.publishStatus, "queued")
    }

    func testBillingCheckoutReturnsSuccessStatus() async throws {
        let model = makeModel()

        let result = try await model.startBillingCheckout(plan: "growth")

        XCTAssertEqual(result.status, .success)
    }

    func testPOSConnectParsesProviderAndFlowFromCallback() async throws {
        let model = makeModel()

        let result = try await model.connectPOS(provider: .square)

        XCTAssertEqual(result.provider, .square)
        XCTAssertEqual(result.flow, "onboarding")
    }

    func testSquarePOSConnectKeepsGenericConnectRoute() async throws {
        let api = MockStudioAPI(accountState: makeOnboardingAccountState(currentStep: 5))
        let model = makeModel(apiClient: api)

        let result = try await model.connectPOS(provider: .square)

        XCTAssertEqual(result.provider, .square)
        XCTAssertEqual(api.requestPOSConnectURLCallCount, 1)
        XCTAssertEqual(api.startCloverPOSConnectionCallCount, 0)
        XCTAssertEqual(api.completeCloverPOSConnectionCallCount, 0)
    }

    func testCloverPOSConnectKeepsGenericConnectRoute() async throws {
        let api = MockStudioAPI(accountState: makeOnboardingAccountState(currentStep: 5))
        let model = makeModel(apiClient: api)

        let result = try await model.connectPOS(provider: .clover)

        XCTAssertEqual(result.provider, .clover)
        XCTAssertEqual(result.flow, "onboarding")
        XCTAssertEqual(api.requestPOSConnectURLCallCount, 1)
        XCTAssertEqual(api.startCloverPOSConnectionCallCount, 0)
        XCTAssertEqual(api.completeCloverPOSConnectionCallCount, 0)
        XCTAssertEqual(model.accountState?.onboarding.pos.provider, "clover")
    }

    func testCloverPOSConnectDoesNotRequireDedicatedRedirectURL() async throws {
        let api = MockStudioAPI(accountState: makeOnboardingAccountState(currentStep: 5))
        let configuration = AppConfiguration(
            apiBaseURL: URL(string: "https://app.settro.net")!,
            authStartURL: URL(string: "https://app.settro.net/auth/start?mode=signin")!,
            callbackScheme: "settrostudio",
            facebookNativeConfiguration: nil,
            cloverRedirectURL: nil
        )
        let model = makeModel(
            configurationResult: .success(configuration),
            apiClient: api
        )

        let result = try await model.connectPOS(provider: .clover)

        XCTAssertEqual(result.provider, .clover)
        XCTAssertEqual(api.requestPOSConnectURLCallCount, 1)
        XCTAssertEqual(api.startCloverPOSConnectionCallCount, 0)
        XCTAssertEqual(api.completeCloverPOSConnectionCallCount, 0)
    }

    func testPOSConnectPreservesConnectedStateWhenImmediateAccountRefreshIsStale() async throws {
        let staleAccountState = makeOnboardingAccountState(
            currentStep: 3,
            pos: .init(
                connected: true,
                provider: "clover",
                orderingSiteType: "clover",
                installSource: nil,
                isCloverMarketplace: false
            ),
            operations: .init(
                existingWebsiteUrl: "https://restaurant.example.com",
                orderingSiteType: "clover"
            )
        )
        let api = StalePOSRefreshStudioAPI(
            initialAccountState: makeOnboardingAccountState(currentStep: 5),
            refreshedAccountState: staleAccountState
        )
        let model = makeModel(apiClient: api)

        let result = try await model.connectPOS(provider: .clover)

        XCTAssertEqual(result.provider, .clover)
        XCTAssertEqual(api.lastRequestedProvider, .clover)
        XCTAssertTrue(model.accountState?.onboarding.pos.connected ?? false)
        XCTAssertEqual(model.accountState?.onboarding.pos.provider, "clover")
        XCTAssertEqual(model.accountState?.onboarding.operations.orderingSiteType, "clover")
    }

    func testSaveOnboardingPlaceIDAdvancesToMenuPreviewWhenImmediateAccountRefreshIsStale() async throws {
        let staleAccountState = makeOnboardingAccountState(
            currentStep: 5,
            pos: .init(
                connected: true,
                provider: "clover",
                orderingSiteType: "clover",
                installSource: nil,
                isCloverMarketplace: false
            ),
            operations: .init(
                existingWebsiteUrl: "https://restaurant.example.com",
                orderingSiteType: "clover"
            )
        )
        let api = StaleOperationsRefreshStudioAPI(
            initialAccountState: staleAccountState,
            refreshedAccountState: staleAccountState
        )
        let model = makeModel(apiClient: api)

        await model.bootstrap()

        try await model.saveOnboardingPlaceID(
            "ChIJ1234567890",
            clientSuggestedForwardNumber: "+15551234567"
        )

        XCTAssertEqual(api.lastSavedPlaceID, "ChIJ1234567890")
        XCTAssertEqual(model.accountState?.onboarding.googlePlaceId, "ChIJ1234567890")
        XCTAssertEqual(model.accountState?.onboarding.primaryForwardNumber, "+15551234567")
        XCTAssertEqual(model.accountState?.onboarding.currentStep, 6)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .menuPreview)
    }

    func testUpdateOnboardingOperationsAdvancesToMenuPreviewWhenImmediateAccountRefreshIsStale() async throws {
        let staleAccountState = makeOnboardingAccountState(
            currentStep: 5,
            pos: .init(
                connected: true,
                provider: "clover",
                orderingSiteType: "clover",
                installSource: nil,
                isCloverMarketplace: false
            ),
            operations: .init(
                existingWebsiteUrl: "https://restaurant.example.com",
                googlePlaceId: "ChIJ1234567890",
                primaryForwardNumber: "+15551234567",
                normalizedForwardNumber: "+15551234567"
            )
        )
        let api = StaleOperationsRefreshStudioAPI(
            initialAccountState: staleAccountState,
            refreshedAccountState: staleAccountState
        )
        let model = makeModel(apiClient: api)

        await model.bootstrap()

        try await model.updateOnboardingOperations(
            OperationsDraft(orderingSiteType: "clover")
        )

        XCTAssertEqual(api.lastOperationsUpdates, OperationsDraft(orderingSiteType: "clover"))
        XCTAssertEqual(model.accountState?.onboarding.operations.orderingSiteType, "clover")
        XCTAssertEqual(model.accountState?.onboarding.currentStep, 6)
        XCTAssertEqual(model.displayedOnboardingFlowScreen, .menuPreview)
    }

    func testEnsureHostedMenuPreviewSlugRequestsSlugAndRefreshesAccountState() async throws {
        let initialAccountState = makeOnboardingAccountState(
            currentStep: 6,
            pos: .init(
                connected: true,
                provider: "clover",
                orderingSiteType: "clover",
                installSource: nil,
                isCloverMarketplace: false
            ),
            operations: .init(orderingSiteType: "clover"),
            menuStatus: "completed"
        )
        let refreshedAccountState = makeOnboardingAccountState(
            currentStep: 6,
            pos: .init(
                connected: true,
                provider: "clover",
                orderingSiteType: "clover",
                installSource: nil,
                isCloverMarketplace: false
            ),
            operations: .init(orderingSiteType: "clover"),
            menuStatus: "completed",
            menuWebsiteSlug: "roc-local",
            websiteSlug: "roc-local"
        )
        let api = SlugRecoveryStudioAPI(
            initialAccountState: initialAccountState,
            refreshedAccountState: refreshedAccountState
        )
        let model = makeModel(apiClient: api)

        await model.bootstrap()
        XCTAssertNil(model.hostedMenuPreviewURL)

        try await model.ensureHostedMenuPreviewSlug()

        XCTAssertEqual(api.ensureHostedMenuSlugCallCount, 1)
        XCTAssertEqual(api.lastEnsuredHostedMenuSlugRestaurantID, initialAccountState.restaurant.id)
        XCTAssertEqual(
            model.hostedMenuPreviewURL?.absoluteString,
            "https://app.settro.net/m/roc-local"
        )
    }

    func testEnsureHostedMenuPreviewSlugSkipsNetworkWhenPreviewAlreadyExists() async throws {
        let api = SlugRecoveryStudioAPI(
            initialAccountState: makeOnboardingAccountState(
                currentStep: 6,
                menuStatus: "completed",
                menuWebsiteSlug: "roc-local",
                websiteSlug: "roc-local"
            ),
            refreshedAccountState: makeOnboardingAccountState(
                currentStep: 6,
                menuStatus: "completed",
                menuWebsiteSlug: "roc-local",
                websiteSlug: "roc-local"
            )
        )
        let model = makeModel(apiClient: api)

        await model.bootstrap()

        try await model.ensureHostedMenuPreviewSlug()

        XCTAssertEqual(api.ensureHostedMenuSlugCallCount, 0)
        XCTAssertEqual(
            model.hostedMenuPreviewURL?.absoluteString,
            "https://app.settro.net/m/roc-local"
        )
    }

    func testEnsureHostedMenuPreviewSlugPropagatesRecoveryFailure() async {
        let api = FailingSlugRecoveryStudioAPI(
            accountState: makeOnboardingAccountState(
                currentStep: 6,
                pos: .init(
                    connected: true,
                    provider: "clover",
                    orderingSiteType: "clover",
                    installSource: nil,
                    isCloverMarketplace: false
                ),
                operations: .init(orderingSiteType: "clover"),
                menuStatus: "completed"
            )
        )
        let model = makeModel(apiClient: api)

        await model.bootstrap()

        do {
            try await model.ensureHostedMenuPreviewSlug()
            XCTFail("Expected hosted menu slug recovery to fail")
        } catch {
            XCTAssertEqual(error.localizedDescription, "Failed to generate slug")
        }

        XCTAssertEqual(api.ensureHostedMenuSlugCallCount, 1)
        XCTAssertNil(model.hostedMenuPreviewURL)
    }

    func testBundleBrandingUsesNewDisplayNameAndLogoAsset() {
        let bundle = Bundle(for: AppModel.self)

        XCTAssertEqual(
            bundle.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String,
            "Settro AI"
        )
        XCTAssertNotNil(
            UIImage(
                named: "SettroBrandMark",
                in: bundle,
                compatibleWith: nil
            ),
            "The packaged brand logo should be available to SwiftUI screens."
        )
    }

    func testCreateProjectAndSourceFlowStayProjectScoped() async throws {
        let model = makeModel()
        await model.bootstrap()

        let project = try await model.createProject()
        model.beginSourceFlow(for: project.id, opening: .restaurantAssets(projectID: project.id))

        XCTAssertEqual(model.studioPath.last, .sourcePicker(project.id))
        XCTAssertEqual(model.activeSheet, .restaurantAssets(projectID: project.id))
    }

    func testRenameDeleteAndWebsiteRefreshUpdateLiveProjectState() async throws {
        let model = makeModel()
        await model.bootstrap()

        let renamed = try await model.renameProject(
            projectID: PreviewFixtures.draftProject.id,
            title: "Friday Steak Feature"
        )
        XCTAssertEqual(renamed.displayTitle, "Friday Steak Feature")

        let refreshed = try await model.refreshWebsiteAssets(
            projectID: PreviewFixtures.draftProject.id
        )
        XCTAssertEqual(refreshed.websiteCandidates?.count, 2)
        XCTAssertEqual(refreshed.websiteCandidates?.first?.label, "Food")

        try await model.deleteProject(projectID: PreviewFixtures.generatingProject.id)
        XCTAssertNil(model.project(for: PreviewFixtures.generatingProject.id))
    }

    func testWebsiteImportStartsAgentWithoutIntermediateRefresh() async throws {
        let api = TrackingStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let project = try await model.importWebsiteAsset(
            projectID: PreviewFixtures.draftProject.id,
            imageUrl: "https://images.example.com/website-hero.jpg",
            websiteUrl: "https://restaurant.example.com"
        )

        XCTAssertEqual(api.importWebsiteAssetCallCount, 1)
        XCTAssertEqual(api.startAgentCallCount, 1)
        XCTAssertEqual(api.fetchProjectCallCount, 0)
        XCTAssertEqual(project.agentStatus, .readyToGenerate)
        XCTAssertFalse(project.agentMessages?.isEmpty ?? true)
    }

    func testPhotoUploadStartsAgentWithoutIntermediateRefresh() async throws {
        let api = TrackingStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let project = try await model.uploadInputImage(
            projectID: PreviewFixtures.draftProject.id,
            data: Data([0xFF, 0xD8, 0xFF]),
            mimeType: "image/jpeg"
        )

        XCTAssertEqual(api.prepareInputUploadCallCount, 1)
        XCTAssertEqual(api.startAgentCallCount, 1)
        XCTAssertEqual(api.fetchProjectCallCount, 0)
        XCTAssertEqual(project.agentStatus, .readyToGenerate)
        XCTAssertFalse(project.agentMessages?.isEmpty ?? true)
    }

    func testOnboardingActivationImageUploadReturnsDurableImageURLWithoutPersistingSelection() async throws {
        let api = TrackingStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let imageURL = try await model.uploadOnboardingActivationImage(
            data: Data([0xFF, 0xD8, 0xFF]),
            mimeType: "image/jpeg"
        )

        XCTAssertEqual(api.onboardingActivationUploadCallCount, 1)
        XCTAssertEqual(api.lastOnboardingActivationUploadMimeType, "image/jpeg")
        XCTAssertEqual(api.lastOnboardingActivationUploadByteCount, 3)
        XCTAssertTrue(
            imageURL.contains("/api/mobile/onboarding/activation/image/"),
            "Expected onboarding uploads to resolve to the durable activation image route."
        )
        XCTAssertNil(
            model.accountState?.onboarding.activation.selectedImageUrl,
            "Uploading a local onboarding image should not persist the activation selection before Continue."
        )
    }

    func testBackgroundUploadFlowNavigatesImmediatelyWhileAgentStartupFinishesAsync() async {
        let api = DeferredStartAgentStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let task = model.beginAgentFlowForUploadedImage(
            projectID: PreviewFixtures.draftProject.id,
            data: Data([0xFF, 0xD8, 0xFF]),
            mimeType: "image/jpeg"
        )

        await Task.yield()
        await Task.yield()

        XCTAssertEqual(model.studioPath.last, .agentChat(PreviewFixtures.draftProject.id))
        XCTAssertEqual(
            model.pendingAgentResponse(for: PreviewFixtures.draftProject.id),
            AgentPendingResponse(kind: .startup, phrase: "Starting Studio Agent…")
        )
        XCTAssertEqual(api.startAgentCallCount, 1)

        api.resumeStartAgent()
        _ = await task.value

        XCTAssertNil(model.pendingAgentResponse(for: PreviewFixtures.draftProject.id))
        XCTAssertEqual(
            model.project(for: PreviewFixtures.draftProject.id)?.agentStatus,
            .readyToGenerate
        )
    }

    func testCancelledAgentStartupDoesNotSurfaceCancelledProjectError() async {
        let api = CancellableStartAgentStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let task = Task {
            try await model.startAgent(
                projectID: PreviewFixtures.draftProject.id,
                brief: PreviewFixtures.briefSeed
            )
        }

        while api.startAgentCallCount == 0 {
            await Task.yield()
        }

        task.cancel()

        do {
            _ = try await task.value
            XCTFail("Expected the cancelled startAgent task to throw")
        } catch is CancellationError {
            XCTAssertNil(model.projectError(for: PreviewFixtures.draftProject.id))
            XCTAssertNil(model.pendingAgentResponse(for: PreviewFixtures.draftProject.id))
        } catch {
            XCTFail("Expected CancellationError, got \(error)")
        }
    }

    func testRetryableStudioTransportErrorMapsToConnectionMessageDuringAgentStartup() async {
        let api = StartupTransportFailingStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        do {
            _ = try await model.startAgent(
                projectID: PreviewFixtures.draftProject.id,
                brief: PreviewFixtures.briefSeed
            )
            XCTFail("Expected startAgent to fail")
        } catch {
            XCTAssertEqual(
                model.projectError(for: PreviewFixtures.draftProject.id),
                studioAgentAutomaticRecoveryConnectionIssueMessage
            )
        }
    }

    func testRetryableStudioPlanningErrorMapsToAutomaticRecoveryMessageDuringAgentStartup() async {
        let api = AlwaysFailingStartupPlanningStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        do {
            _ = try await model.startAgent(
                projectID: PreviewFixtures.draftProject.id,
                brief: PreviewFixtures.briefSeed
            )
            XCTFail("Expected startAgent to fail")
        } catch {
            XCTAssertEqual(
                model.projectError(for: PreviewFixtures.draftProject.id),
                studioAgentAutomaticRecoveryPlanningIssueMessage
            )
        }
    }

    func testRetryAgentStartupAutomaticallyRecoversAfterSinglePlanningFailure() async throws {
        var projectNeedingStartup = PreviewFixtures.draftProject
        projectNeedingStartup.agentStatus = .idle
        projectNeedingStartup.agentMessages = []
        projectNeedingStartup.creativePackage = nil
        let api = FailsFirstStartupAttemptStudioAPI(projects: [projectNeedingStartup])
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        let recoveredProject = try await model.retryAgentStartup(projectID: PreviewFixtures.draftProject.id)

        XCTAssertEqual(api.startAgentCallCount, 2)
        XCTAssertEqual(recoveredProject.agentStatus, .readyToGenerate)
        XCTAssertFalse(recoveredProject.agentMessages?.isEmpty ?? true)
        XCTAssertNil(model.projectError(for: PreviewFixtures.draftProject.id))
    }

    func testRefreshAuthSessionIfNeededSuppressesRetryableTransportBanner() async {
        let expiredAccessToken = makeUnsignedJWT(
            sessionID: "expired_session",
            expiration: Date().addingTimeInterval(-600)
        )
        let sessionStore = InMemorySessionStore(
            session: NativeAuthSession(
                accessToken: expiredAccessToken,
                refreshToken: "refresh_token_123",
                sessionId: "expired_session"
            )
        )
        let model = AppModel(
            sessionStore: sessionStore,
            apiClientOverride: TransientRefreshFailureStudioAPI(),
            previewSession: PreviewFixtures.session
        )

        await model.refreshAuthSessionIfNeeded()

        XCTAssertEqual(model.authState, .signedIn)
        XCTAssertNil(model.authError)
        XCTAssertNotNil(sessionStore.loadSession())
    }

    func testBackgroundUploadFlowShowsImmediateLocalPreviewBeforeServerImageArrives() async throws {
        let api = DeferredStartAgentStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()
        let project = try await model.createProject()
        let imageData = Data([0xFF, 0xD8, 0xFF])

        let task = model.beginAgentFlowForUploadedImage(
            projectID: project.id,
            data: imageData,
            mimeType: "image/jpeg"
        )

        await Task.yield()
        await Task.yield()

        XCTAssertNil(
            model.project(for: project.id)?.inputImageUrl,
            "The local project should still be waiting on the server-backed image URL at this point."
        )
        XCTAssertEqual(
            model.pendingSourcePreview(for: project.id),
            PendingSourcePreview(source: .localImageData(imageData))
        )

        api.resumeStartAgent()
        _ = await task.value

        XCTAssertNil(model.pendingSourcePreview(for: project.id))
        XCTAssertNotNil(model.project(for: project.id)?.inputImageUrl)
    }

    func testBackgroundWebsiteImportShowsImmediateRemotePreviewBeforeServerProjectRefresh() async throws {
        let api = DeferredStartAgentStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()
        let project = try await model.createProject()
        let imageURL = "https://images.example.com/website-picked.jpg"

        let task = model.beginAgentFlowForWebsiteAsset(
            projectID: project.id,
            imageUrl: imageURL,
            websiteUrl: "https://restaurant.example.com"
        )

        await Task.yield()
        await Task.yield()

        XCTAssertNil(
            model.project(for: project.id)?.inputImageUrl,
            "The local project should not depend on a server refresh before showing the selected website image."
        )
        XCTAssertEqual(
            model.pendingSourcePreview(for: project.id),
            PendingSourcePreview(source: .remoteURL(imageURL))
        )

        api.resumeStartAgent()
        _ = await task.value

        XCTAssertNil(model.pendingSourcePreview(for: project.id))
        XCTAssertEqual(model.project(for: project.id)?.inputImageUrl, imageURL)
    }

    func testSendAgentMessageExposesPendingReplyUntilAssistantResponds() async throws {
        let api = DeferredSendAgentMessageStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )

        let sendTask = Task {
            try await model.sendAgentMessage(
                projectID: PreviewFixtures.draftProject.id,
                text: "Make it feel more late-night."
            )
        }

        await Task.yield()
        await Task.yield()

        XCTAssertEqual(
            model.pendingAgentResponse(for: PreviewFixtures.draftProject.id),
            AgentPendingResponse(kind: .reply, phrase: "Cooking up a sharper take…")
        )
        XCTAssertEqual(
            model.project(for: PreviewFixtures.draftProject.id)?.agentMessages?.last?.content,
            "Make it feel more late-night."
        )

        api.resumeSendAgentMessage()
        _ = try await sendTask.value

        XCTAssertNil(model.pendingAgentResponse(for: PreviewFixtures.draftProject.id))
        XCTAssertEqual(
            model.project(for: PreviewFixtures.draftProject.id)?.agentMessages?.last?.role,
            .assistant
        )
    }

    func testGenerateAndPublishFlowRefreshesProjectState() async throws {
        let model = makeModel()
        await model.bootstrap()

        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )

        let generating = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
        XCTAssertEqual(generating.status, .generating)

        let readyAfterFirstPoll = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        XCTAssertEqual(readyAfterFirstPoll.status, .generating)

        let readyAfterSecondPoll = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        XCTAssertEqual(readyAfterSecondPoll.status, .ready)

        let queuedForPublish = try await model.publishProject(
            projectID: PreviewFixtures.draftProject.id,
            channels: [.instagram]
        )
        XCTAssertEqual(queuedForPublish.status, .publishing)

        let published = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        XCTAssertEqual(published.status, .published)
        XCTAssertEqual(published.publicationState, .success)
    }

    func testRefreshProjectKeepsLinkedOnboardingActivationOnStepThreeUntilExplicitContinue() async throws {
        var linkedProject = PreviewFixtures.generatingProject
        linkedProject.id = "project-linked-onboarding"
        linkedProject.inputImageUrl = "https://images.example.com/plate.jpg"
        linkedProject.previewVideoUrl = "https://videos.example.com/project-linked-onboarding.mp4"
        linkedProject.status = .ready
        linkedProject.lastGeneration = .init(
            id: "generation-linked-onboarding",
            status: .succeeded,
            sourceVideoPath: "restaurant_1/project-linked-onboarding/output.mp4",
            sourceVideoUrl: "https://videos.example.com/project-linked-onboarding.mp4",
            storyboardPlan: nil,
            failureCode: nil,
            failureMessage: nil,
            startedAt: "2026-04-08T12:00:00Z",
            createdAt: "2026-04-08T12:00:00Z",
            completedAt: "2026-04-08T12:01:00Z"
        )
        linkedProject.lastGenerationId = linkedProject.lastGeneration?.id

        let onboardingState = MobileAccountState(
            user: .init(
                id: PreviewFixtures.session.user.id,
                email: PreviewFixtures.session.user.email,
                firstName: PreviewFixtures.session.user.firstName,
                lastName: PreviewFixtures.session.user.lastName,
                profilePictureUrl: PreviewFixtures.session.user.profilePictureUrl
            ),
            restaurant: .init(
                id: PreviewFixtures.session.restaurant.id,
                name: PreviewFixtures.session.restaurant.name,
                role: PreviewFixtures.session.restaurant.role,
                subscriptionStatus: PreviewFixtures.session.restaurant.subscriptionStatus,
                subscriptionPlan: PreviewFixtures.session.restaurant.subscriptionPlan
            ),
            redirectTarget: .onboarding,
            channelConnections: .empty,
            onboarding: MobileAccountState.Onboarding(
                totalSteps: 8,
                currentStep: 3,
                completed: false,
                websiteUrl: "https://restaurant.example.com",
                googlePlaceId: nil,
                primaryForwardNumber: nil,
                requiresForwardNumber: true,
                verificationComplete: false,
                activation: ActivationDraft(
                    selectedImageUrl: linkedProject.inputImageUrl,
                    selectionMode: "food_candidate",
                    activationStudioProjectId: linkedProject.id,
                    videoStatus: "queued"
                ),
                menu: .init(
                    status: "completed",
                    itemCount: 8,
                    categoryCount: 3,
                    error: nil,
                    startedAt: nil,
                    lastSyncedAt: "2026-04-08T12:00:00Z",
                    websiteSlug: nil,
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
                verification: .init(),
                website: .init(slug: nil, generatedAt: nil),
                branding: .init(
                    scrapedBrandData: [:],
                    brandLogoPath: nil,
                    brandLogoSourceUrl: nil,
                    brandLogoStatus: nil,
                    brandLogoError: nil
                )
            )
        )
        let api = MockStudioAPI(projects: [linkedProject], accountState: onboardingState)
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        _ = try await model.refreshProject(projectID: linkedProject.id)

        XCTAssertEqual(model.accountState?.onboarding.activation.videoStatus, "succeeded")
        XCTAssertEqual(model.accountState?.onboarding.currentStep, 3)
    }

    func testCreateProjectPlaysMediumImpactHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()

        _ = try await model.createProject()

        XCTAssertEqual(haptics.events, [.impact(.medium)])
    }

    func testUpdateProjectCaptionPlaysLightImpactHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()

        _ = try await model.updateProjectCaption(
            projectID: PreviewFixtures.draftProject.id,
            caption: "A sharper late-night caption."
        )

        XCTAssertEqual(haptics.events, [.impact(.light)])
    }

    func testDeleteProjectPlaysHeavyImpactHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()

        try await model.deleteProject(projectID: PreviewFixtures.generatingProject.id)

        XCTAssertEqual(haptics.events, [.impact(.heavy)])
    }

    func testConnectSocialSuccessPlaysNotificationHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(
            callbackAuthenticator: MockCallbackURLAuthenticator(),
            haptics: haptics
        )
        await model.bootstrap()

        try await model.connectSocial(channel: .instagram)

        XCTAssertEqual(haptics.events, [.notification(.success)])
    }

    func testConnectSocialUsesDedicatedSocialCallbackAuthenticator() async throws {
        let model = makeModel(
            callbackAuthenticator: FailingCallbackURLAuthenticator(),
            socialCallbackAuthenticator: MockCallbackURLAuthenticator()
        )
        await model.bootstrap()

        try await model.connectSocial(
            channel: .facebook,
            projectID: PreviewFixtures.draftProject.id
        )

        XCTAssertEqual(
            model.activeSheet,
            .facebookPageSelection(
                projectID: PreviewFixtures.draftProject.id,
                pendingSessionID: "pending_facebook_session"
            )
        )
    }

    func testConnectFacebookUsesNativeSDKAndCompletesThroughBackendRoute() async throws {
        let api = RecordingFacebookNativeStudioAPI()
        let facebookAuthenticator = RecordingFacebookNativeAuthenticator(
            result: .success("mock-facebook-page-token")
        )
        let model = makeModel(
            callbackAuthenticator: FailingCallbackURLAuthenticator(),
            facebookAuthenticator: facebookAuthenticator,
            apiClient: api
        )
        await model.bootstrap()

        try await model.connectSocial(
            channel: .facebook,
            projectID: PreviewFixtures.draftProject.id
        )

        XCTAssertEqual(facebookAuthenticator.authenticateCallCount, 1)
        XCTAssertEqual(api.nativeFacebookCompletionCallCount, 1)
        XCTAssertEqual(api.lastNativeFacebookUserAccessToken, "mock-facebook-page-token")
        XCTAssertEqual(api.socialConnectURLRequestCount, 0)
        XCTAssertEqual(
            model.activeSheet,
            .facebookPageSelection(
                projectID: PreviewFixtures.draftProject.id,
                pendingSessionID: "pending_facebook_session"
            )
        )
    }

    func testConnectFacebookDoesNotRequestTrackingAuthorizationBeforeNativeLogin() async throws {
        let api = RecordingFacebookNativeStudioAPI()
        let facebookAuthenticator = RecordingFacebookNativeAuthenticator(
            result: .success("mock-facebook-page-token")
        )
        let trackingAuthorizationController = RecordingTrackingAuthorizationController(
            status: .denied
        )
        let model = makeModel(
            callbackAuthenticator: FailingCallbackURLAuthenticator(),
            facebookAuthenticator: facebookAuthenticator,
            apiClient: api,
            trackingAuthorizationController: trackingAuthorizationController
        )
        await model.bootstrap()

        try await model.connectSocial(channel: .facebook)

        XCTAssertEqual(trackingAuthorizationController.requestCallCount, 0)
        XCTAssertEqual(facebookAuthenticator.authenticateCallCount, 1)
        XCTAssertEqual(api.nativeFacebookCompletionCallCount, 1)
        XCTAssertEqual(api.socialConnectURLRequestCount, 0)
    }

    func testConnectFacebookRefreshesSocialStateAfterSuccessfulNativeCompletion() async throws {
        let api = RecordingFacebookNativeStudioAPI()
        let model = makeModel(
            callbackAuthenticator: FailingCallbackURLAuthenticator(),
            facebookAuthenticator: RecordingFacebookNativeAuthenticator(
                result: .success("mock-facebook-connected-token")
            ),
            apiClient: api
        )
        await model.bootstrap()

        try await model.connectSocial(channel: .facebook)

        XCTAssertEqual(api.nativeFacebookCompletionCallCount, 1)
        XCTAssertEqual(api.socialConnectURLRequestCount, 0)
        XCTAssertTrue(model.socialConnections.facebook.connected)
        XCTAssertEqual(model.socialConnections.facebook.pageId, "facebook_page_1")
        XCTAssertNil(model.activeSheet)
    }

    func testConnectFacebookReusesExistingPagePickerFlowForMultipleManagedPages() async throws {
        let api = RecordingFacebookNativeStudioAPI()
        let model = makeModel(
            callbackAuthenticator: FailingCallbackURLAuthenticator(),
            facebookAuthenticator: MockFacebookNativeAuthenticator(),
            apiClient: api
        )
        await model.bootstrap()

        try await model.connectSocial(
            channel: .facebook,
            projectID: PreviewFixtures.draftProject.id
        )

        XCTAssertEqual(api.nativeFacebookCompletionCallCount, 1)
        XCTAssertEqual(api.socialConnectURLRequestCount, 0)
        XCTAssertEqual(
            model.activeSheet,
            .facebookPageSelection(
                projectID: PreviewFixtures.draftProject.id,
                pendingSessionID: "pending_facebook_session"
            )
        )
    }

    func testConnectFacebookCancellationDoesNotMutateConnectionState() async {
        let api = RecordingFacebookNativeStudioAPI()
        let model = makeModel(
            facebookAuthenticator: RecordingFacebookNativeAuthenticator(
                result: .failure(FacebookNativeAuthenticationError.cancelled)
            ),
            apiClient: api
        )
        await model.bootstrap()

        do {
            try await model.connectSocial(channel: .facebook)
            XCTFail("Expected Facebook connect to be cancelled")
        } catch {
            XCTAssertEqual(
                socialConnectErrorMessage(for: error, channel: .facebook),
                "Facebook connection was cancelled before Settro received access."
            )
        }

        XCTAssertEqual(api.nativeFacebookCompletionCallCount, 0)
        XCTAssertEqual(api.socialConnectURLRequestCount, 0)
        XCTAssertFalse(model.socialConnections.facebook.connected)
        XCTAssertNil(model.activeSheet)
    }

    func testConnectSocialMapsCallbackErrorsToExplicitMessages() async {
        let model = makeModel(
            socialCallbackAuthenticator: StaticSocialCallbackURLAuthenticator(
                callbackURL: URL(
                    string: "settrostudio://social/instagram?error=pending_session_expired"
                )!
            )
        )
        await model.bootstrap()

        do {
            try await model.connectSocial(channel: .instagram)
            XCTFail("Expected Instagram connect to fail")
        } catch {
            XCTAssertEqual(
                socialConnectErrorMessage(for: error, channel: .instagram),
                "Instagram connection expired before Settro could finish. Connect Instagram again."
            )
        }
    }

    func testSelectFacebookPageSuccessPlaysNotificationHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(
            callbackAuthenticator: MockCallbackURLAuthenticator(),
            haptics: haptics
        )
        await model.bootstrap()

        try await model.connectSocial(
            channel: .facebook,
            projectID: PreviewFixtures.draftProject.id
        )
        _ = try await model.fetchPendingFacebookPages(
            pendingSessionID: "pending_facebook_session"
        )
        haptics.reset()

        try await model.selectFacebookPage(
            pendingSessionID: "pending_facebook_session",
            pageID: "page_1",
            projectID: PreviewFixtures.draftProject.id
        )

        XCTAssertEqual(haptics.events, [.notification(.success)])
    }

    func testGenerateProjectPlaysSoftImpactWhenQueued() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )

        let project = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)

        XCTAssertEqual(project.status, .generating)
        XCTAssertEqual(haptics.events, [.impact(.soft)])
    }

    func testGenerateProjectSurfacesBackendFailuresInsteadOfSilentlyLeavingTheChatStuck() async {
        let api = FailingGenerateStudioAPI()
        let model = makeModel(apiClient: api)
        await model.bootstrap()

        do {
            _ = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
            XCTFail("Expected generation to fail")
        } catch {
            XCTAssertEqual(error.localizedDescription, "The Studio agent is not ready to generate yet.")
        }

        XCTAssertEqual(
            model.projectError(for: PreviewFixtures.draftProject.id),
            "The Studio agent is not ready to generate yet."
        )
    }

    func testGenerationCompletionPlaysCustomHapticOnlyOnce() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )

        _ = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)

        XCTAssertEqual(
            haptics.events.filter { $0 == .generationReady }.count,
            1
        )
    }

    func testPublishProjectPlaysMediumImpactWhenQueueRemainsPublishing() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )
        _ = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        haptics.reset()

        let project = try await model.publishProject(
            projectID: PreviewFixtures.draftProject.id,
            channels: [.instagram]
        )

        XCTAssertEqual(project.status, .publishing)
        XCTAssertEqual(haptics.events, [.impact(.medium)])
    }

    func testPublicationSummaryStaysInProgressWhileChannelsAreStillPublishing() {
        var project = PreviewFixtures.readyProject
        project.status = .publishing
        project.selectedChannels = [.facebook, .instagram]
        project.publications = [
            .init(
                id: "pub_pending_facebook",
                channel: .facebook,
                status: .queued,
                platformPermalink: nil,
                failureCode: nil,
                failureMessage: nil,
                createdAt: "2026-04-17T21:57:00Z",
                completedAt: nil
            ),
            .init(
                id: "pub_pending_instagram",
                channel: .instagram,
                status: .processing,
                platformPermalink: nil,
                failureCode: nil,
                failureMessage: nil,
                createdAt: "2026-04-17T21:57:00Z",
                completedAt: nil
            ),
        ]

        XCTAssertEqual(project.publicationState, .queued)
        XCTAssertEqual(project.publicationSummary, "Publishing to Facebook and Instagram.")
    }

    func testPublicationDisplayStateTreatsQueuedAndProcessingStatusesAsPending() {
        let queued = StudioPublication(
            id: "pub_queued",
            channel: .facebook,
            status: .queued,
            platformPermalink: nil,
            failureCode: nil,
            failureMessage: nil,
            createdAt: "2026-04-17T21:57:00Z",
            completedAt: nil
        )
        let processing = StudioPublication(
            id: "pub_processing",
            channel: .instagram,
            status: .processing,
            platformPermalink: nil,
            failureCode: nil,
            failureMessage: nil,
            createdAt: "2026-04-17T21:57:00Z",
            completedAt: nil
        )

        XCTAssertEqual(queued.displayState, .pending)
        XCTAssertEqual(processing.displayState, .pending)
    }

    func testPublishSuccessPlaysCustomCompletionHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )
        _ = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.publishProject(
            projectID: PreviewFixtures.draftProject.id,
            channels: [.instagram]
        )
        haptics.reset()

        let project = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)

        XCTAssertEqual(project.status, .published)
        XCTAssertEqual(haptics.events, [.publishSuccess])
    }

    func testPublishSuccessHapticDoesNotRepeatAcrossRepeatedTerminalPolls() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )
        _ = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.publishProject(
            projectID: PreviewFixtures.draftProject.id,
            channels: [.instagram]
        )
        haptics.reset()

        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)

        XCTAssertEqual(
            haptics.events.filter { $0 == .publishSuccess }.count,
            1
        )
    }

    func testPublishPartialFailurePlaysWarningNotificationHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(haptics: haptics)
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )
        _ = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.publishProject(
            projectID: PreviewFixtures.draftProject.id,
            channels: [.instagram, .facebook]
        )
        haptics.reset()

        let project = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)

        XCTAssertEqual(project.status, .published)
        XCTAssertEqual(project.publicationState, .partialFailure)
        XCTAssertEqual(haptics.events, [.notification(.warning)])
    }

    func testFailedProjectTransitionPlaysErrorNotificationHaptic() async throws {
        let haptics = RecordingHapticsPlayer()
        let model = makeModel(
            apiClient: FailedGenerationStudioAPI(),
            haptics: haptics
        )
        await model.bootstrap()
        _ = try await model.startAgent(
            projectID: PreviewFixtures.draftProject.id,
            brief: PreviewFixtures.briefSeed
        )
        _ = try await model.generateProject(projectID: PreviewFixtures.draftProject.id)
        _ = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)
        haptics.reset()

        let project = try await model.refreshProject(projectID: PreviewFixtures.draftProject.id)

        XCTAssertEqual(project.status, .failed)
        XCTAssertEqual(haptics.events, [.notification(.error)])
    }

    func testRestartAgentAndFacebookRecoveryRefreshSocialState() async throws {
        let model = makeModel(callbackAuthenticator: MockCallbackURLAuthenticator())
        await model.bootstrap()

        let restarted = try await model.restartAgent(projectID: PreviewFixtures.draftProject.id)
        XCTAssertEqual(restarted.agentMessages?.first?.content, "Concept restarted")

        try await model.connectSocial(
            channel: .facebook,
            projectID: PreviewFixtures.draftProject.id
        )
        XCTAssertEqual(
            model.activeSheet,
            .facebookPageSelection(
                projectID: PreviewFixtures.draftProject.id,
                pendingSessionID: "pending_facebook_session"
            )
        )

        let pending = try await model.fetchPendingFacebookPages(
            pendingSessionID: "pending_facebook_session"
        )
        XCTAssertEqual(pending.candidatePages.count, 2)

        try await model.selectFacebookPage(
            pendingSessionID: "pending_facebook_session",
            pageID: "page_1",
            projectID: PreviewFixtures.draftProject.id
        )

        XCTAssertNil(model.activeSheet)
        XCTAssertTrue(model.socialConnections.facebook.connected)
        XCTAssertFalse(model.socialConnections.facebook.needsReconnect)
        XCTAssertEqual(model.socialConnections.facebook.pageId, "page_1")
    }

    func testCloverPOSConnectFailsExplicitlyWhenBrowserSessionCannotStart() async {
        let api = MockStudioAPI(accountState: makeOnboardingAccountState(currentStep: 5))
        let model = makeModel(
            callbackAuthenticator: FailingCallbackURLAuthenticator(),
            apiClient: api
        )

        do {
            _ = try await model.connectPOS(provider: .clover)
            XCTFail("Expected Clover connect to fail when the browser session cannot start.")
        } catch {
            XCTAssertEqual(
                error.localizedDescription,
                "The authentication session could not be started."
            )
            XCTAssertEqual(api.requestPOSConnectURLCallCount, 1)
            XCTAssertEqual(api.completeCloverPOSConnectionCallCount, 0)
            XCTAssertFalse(model.accountState?.onboarding.pos.connected ?? false)
        }
    }

    func testSignOutClearsSessionAndNavigationState() async {
        let appStateStore = InMemoryAppStateStore()
        let model = makeModel(appStateStore: appStateStore)
        await model.bootstrap()
        model.openProjectsHome()
        model.continueToAgent(for: PreviewFixtures.draftProject.id)

        XCTAssertNotNil(appStateStore.loadSnapshot())

        await model.signOut()

        XCTAssertEqual(model.authState, .signedOut)
        XCTAssertNil(model.session)
        XCTAssertTrue(model.projects.isEmpty)
        XCTAssertTrue(model.studioPath.isEmpty)
        XCTAssertNil(model.activeSheet)
        XCTAssertNil(appStateStore.loadSnapshot())
    }


    private func makeModel(
        configurationResult: Result<AppConfiguration, AppConfigurationError> = .success(
            AppConfiguration(
                apiBaseURL: URL(string: "https://app.settro.net")!,
                authStartURL: URL(string: "https://app.settro.net/auth/start?mode=signin")!,
                callbackScheme: "settrostudio",
                facebookNativeConfiguration: FacebookNativeConfiguration(
                    appID: "test-facebook-app-id",
                    clientToken: "test-facebook-client-token"
                ),
                cloverRedirectURL: URL(string: "https://app.settro.net/mobile/clover/oauth-response")!
            )
        ),
        callbackAuthenticator: any CallbackURLAuthenticating = MockCallbackURLAuthenticator(),
        cloverPOSCallbackAuthenticator: any CloverPOSCallbackURLAuthenticating = MockCallbackURLAuthenticator(),
        facebookAuthenticator: any FacebookNativeAuthenticating = MockFacebookNativeAuthenticator(),
        socialCallbackAuthenticator: any SocialCallbackURLAuthenticating = MockCallbackURLAuthenticator(),
        apiClient: any StudioAPI = MockStudioAPI(),
        trackingAuthorizationController: any TrackingAuthorizationControlling = RecordingTrackingAuthorizationController(
            status: .authorized
        ),
        haptics: any HapticsPlaying = NoopHapticsPlayer(),
        appStateStore: any AppStateStoring = InMemoryAppStateStore()
    ) -> AppModel {
        AppModel(
            configurationResult: configurationResult,
            sessionStore: InMemorySessionStore(
                session: NativeAuthSession(
                    accessToken: "mock-access-token",
                    refreshToken: "mock-refresh-token",
                    sessionId: "mock-session-id"
                )
            ),
            appStateStore: appStateStore,
            callbackAuthenticator: callbackAuthenticator,
            cloverPOSCallbackAuthenticator: cloverPOSCallbackAuthenticator,
            facebookAuthenticator: facebookAuthenticator,
            socialCallbackAuthenticator: socialCallbackAuthenticator,
            trackingAuthorizationController: trackingAuthorizationController,
            haptics: haptics,
            apiClientOverride: apiClient
        )
    }
}

private final class RecordingGenerationReadyAudioSessionConfigurator: GenerationReadyAudioSessionConfiguring {
    private(set) var recordedCategory: AVAudioSession.Category?
    private(set) var recordedMode: AVAudioSession.Mode?
    private(set) var recordedOptions: AVAudioSession.CategoryOptions?

    func configureForPlayback(
        category: AVAudioSession.Category,
        mode: AVAudioSession.Mode,
        options: AVAudioSession.CategoryOptions
    ) {
        recordedCategory = category
        recordedMode = mode
        recordedOptions = options
    }
}

private func makeOnboardingAccountState(
    currentStep: Int,
    activation: ActivationDraft = ActivationDraft(),
    pos: MobileAccountState.Onboarding.POS? = nil,
    operations: OperationsDraft? = nil,
    menuStatus: String = "pending",
    menuWebsiteSlug: String? = nil,
    websiteSlug: String? = nil
) -> MobileAccountState {
    MobileAccountState(
        user: .init(
            id: PreviewFixtures.session.user.id,
            email: PreviewFixtures.session.user.email,
            firstName: PreviewFixtures.session.user.firstName,
            lastName: PreviewFixtures.session.user.lastName,
            profilePictureUrl: PreviewFixtures.session.user.profilePictureUrl
        ),
        restaurant: .init(
            id: PreviewFixtures.session.restaurant.id,
            name: PreviewFixtures.session.restaurant.name,
            role: PreviewFixtures.session.restaurant.role,
            subscriptionStatus: PreviewFixtures.session.restaurant.subscriptionStatus,
            subscriptionPlan: PreviewFixtures.session.restaurant.subscriptionPlan
        ),
        redirectTarget: .onboarding,
        channelConnections: .empty,
        onboarding: MobileAccountState.Onboarding(
            totalSteps: 8,
            currentStep: currentStep,
            completed: false,
            websiteUrl: currentStep >= 2 ? "https://restaurant.example.com" : nil,
            googlePlaceId: nil,
            primaryForwardNumber: nil,
            requiresForwardNumber: true,
            verificationComplete: false,
            activation: activation,
            menu: .init(
                status: menuStatus,
                itemCount: 0,
                categoryCount: 0,
                error: nil,
                startedAt: nil,
                lastSyncedAt: nil,
                websiteSlug: menuWebsiteSlug,
                unsupported: false
            ),
            pos: pos ?? .init(
                connected: false,
                provider: nil,
                orderingSiteType: nil,
                installSource: nil,
                isCloverMarketplace: false
            ),
            operations: operations ?? .init(
                existingWebsiteUrl: currentStep >= 2 ? "https://restaurant.example.com" : nil
            ),
            verification: .init(),
            website: .init(slug: websiteSlug, generatedAt: nil),
            branding: .init(
                scrapedBrandData: [:],
                brandLogoPath: nil,
                brandLogoSourceUrl: nil,
                brandLogoStatus: nil,
                brandLogoError: nil
            )
        )
    )
}

@MainActor
private final class TrackingStudioAPI: MockStudioAPI {
    var fetchProjectCallCount = 0
    var prepareInputUploadCallCount = 0
    var onboardingActivationUploadCallCount = 0
    var importWebsiteAssetCallCount = 0
    var startAgentCallCount = 0

    override func fetchProject(projectID: String, accessToken: String) async throws -> StudioProjectEnvelope {
        fetchProjectCallCount += 1
        return try await super.fetchProject(projectID: projectID, accessToken: accessToken)
    }

    override func prepareInputUpload(
        projectID: String,
        accessToken: String,
        mimeType: String
    ) async throws -> StudioInputUpload {
        prepareInputUploadCallCount += 1
        return try await super.prepareInputUpload(
            projectID: projectID,
            accessToken: accessToken,
            mimeType: mimeType
        )
    }

    override func uploadOnboardingActivationImage(
        data: Data,
        mimeType: String,
        accessToken: String
    ) async throws -> OnboardingActivationImageUploadResponse {
        onboardingActivationUploadCallCount += 1
        return try await super.uploadOnboardingActivationImage(
            data: data,
            mimeType: mimeType,
            accessToken: accessToken
        )
    }

    override func importWebsiteAsset(
        projectID: String,
        accessToken: String,
        imageUrl: String,
        websiteUrl: String?,
        target: String
    ) async throws {
        importWebsiteAssetCallCount += 1
        try await super.importWebsiteAsset(
            projectID: projectID,
            accessToken: accessToken,
            imageUrl: imageUrl,
            websiteUrl: websiteUrl,
            target: target
        )
    }

    override func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        startAgentCallCount += 1
        return try await super.startAgent(
            projectID: projectID,
            accessToken: accessToken,
            brief: brief,
            restart: restart
        )
    }
}

@MainActor
private final class DeferredStartAgentStudioAPI: MockStudioAPI {
    private(set) var startAgentCallCount = 0
    private var startAgentContinuation: CheckedContinuation<Void, Never>?

    override func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        startAgentCallCount += 1
        await withCheckedContinuation { continuation in
            startAgentContinuation = continuation
        }
        return try await super.startAgent(
            projectID: projectID,
            accessToken: accessToken,
            brief: brief,
            restart: restart
        )
    }

    func resumeStartAgent() {
        startAgentContinuation?.resume()
        startAgentContinuation = nil
    }
}

@MainActor
private final class CancellableStartAgentStudioAPI: MockStudioAPI {
    private(set) var startAgentCallCount = 0

    override func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        startAgentCallCount += 1
        try await Task.sleep(for: .seconds(60))
        return try await super.startAgent(
            projectID: projectID,
            accessToken: accessToken,
            brief: brief,
            restart: restart
        )
    }
}

@MainActor
private final class StartupTransportFailingStudioAPI: MockStudioAPI {
    override func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        throw URLError(.networkConnectionLost)
    }
}

@MainActor
private final class FailsFirstStartupAttemptStudioAPI: MockStudioAPI {
    private(set) var startAgentCallCount = 0

    override func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        startAgentCallCount += 1
        if startAgentCallCount == 1 {
            throw APIClientError.server(
                statusCode: 500,
                code: "studio_agent_start_failed",
                message: studioAgentRetryablePlanningIssueMessage
            )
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
private final class AlwaysFailingStartupPlanningStudioAPI: MockStudioAPI {
    override func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        throw APIClientError.server(
            statusCode: 500,
            code: "studio_agent_start_failed",
            message: studioAgentRetryablePlanningIssueMessage
        )
    }
}

@MainActor
private final class DeferredSendAgentMessageStudioAPI: MockStudioAPI {
    private var sendContinuation: CheckedContinuation<Void, Never>?

    override func sendAgentMessage(
        projectID: String,
        accessToken: String,
        text: String,
        questionID: String?
    ) async throws -> StudioProjectEnvelope {
        await withCheckedContinuation { continuation in
            sendContinuation = continuation
        }
        return try await super.sendAgentMessage(
            projectID: projectID,
            accessToken: accessToken,
            text: text,
            questionID: questionID
        )
    }

    func resumeSendAgentMessage() {
        sendContinuation?.resume()
        sendContinuation = nil
    }
}

@MainActor
private final class FailingGenerateStudioAPI: MockStudioAPI {
    override func generateProject(
        projectID: String,
        accessToken: String
    ) async throws -> StudioProjectMutationResponse {
        throw APIClientError.server(
            statusCode: 409,
            code: "studio_agent_not_ready",
            message: "The Studio agent is not ready to generate yet."
        )
    }
}

@MainActor
private final class FailingSessionStudioAPI: MockStudioAPI {
    private let failure: Error

    init(error: Error) {
        self.failure = error
        super.init()
    }

    override func fetchSession(accessToken: String) async throws -> MobileSession {
        throw failure
    }
}

@MainActor
private final class StalePOSRefreshStudioAPI: MockStudioAPI {
    private let refreshedAccountState: MobileAccountState
    private(set) var lastRequestedProvider: POSProvider?

    init(
        initialAccountState: MobileAccountState,
        refreshedAccountState: MobileAccountState
    ) {
        self.refreshedAccountState = refreshedAccountState
        super.init(accountState: initialAccountState)
    }

    override func requestPOSConnectURL(
        provider: POSProvider,
        accessToken: String,
        callbackTarget: String,
        flow: String?,
        returnTo: String?
    ) async throws -> URL {
        lastRequestedProvider = provider
        return URL(string: "https://connect.example.com/\(provider.rawValue)")!
    }

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        refreshedAccountState
    }
}

@MainActor
private final class StaleOperationsRefreshStudioAPI: MockStudioAPI {
    private let refreshedAccountState: MobileAccountState
    private(set) var lastOperationsUpdates: OperationsDraft?

    init(
        initialAccountState: MobileAccountState,
        refreshedAccountState: MobileAccountState
    ) {
        self.refreshedAccountState = refreshedAccountState
        super.init(accountState: initialAccountState)
    }

    override func updateOnboardingOperations(
        accessToken: String,
        updates: OperationsDraft
    ) async throws {
        lastOperationsUpdates = updates
        try await super.updateOnboardingOperations(accessToken: accessToken, updates: updates)
    }

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        refreshedAccountState
    }
}

@MainActor
private class SlugRecoveryStudioAPI: MockStudioAPI {
    private let refreshedAccountState: MobileAccountState
    private var shouldReturnRefreshedAccountState = false
    private(set) var ensureHostedMenuSlugCallCount = 0
    private(set) var lastEnsuredHostedMenuSlugRestaurantID: String?

    init(
        initialAccountState: MobileAccountState,
        refreshedAccountState: MobileAccountState
    ) {
        self.refreshedAccountState = refreshedAccountState
        super.init(accountState: initialAccountState)
    }

    override func ensureOnboardingWebsiteSlug(
        restaurantID: String,
        accessToken: String
    ) async throws -> EnsureWebsiteSlugResponse {
        ensureHostedMenuSlugCallCount += 1
        lastEnsuredHostedMenuSlugRestaurantID = restaurantID
        shouldReturnRefreshedAccountState = true
        return EnsureWebsiteSlugResponse(slug: "roc-local", alreadyExists: false)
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
private final class FailingSlugRecoveryStudioAPI: MockStudioAPI {
    private(set) var ensureHostedMenuSlugCallCount = 0

    override func ensureOnboardingWebsiteSlug(
        restaurantID: String,
        accessToken: String
    ) async throws -> EnsureWebsiteSlugResponse {
        ensureHostedMenuSlugCallCount += 1
        throw APIClientError.server(
            statusCode: 500,
            code: "slug_generation_failed",
            message: "Failed to generate slug"
        )
    }
}

@MainActor
private final class RefreshingStudioAPI: MockStudioAPI {
    private let refreshedAccessToken: String
    private(set) var refreshCallCount = 0
    private(set) var lastFetchSessionAccessToken: String?

    init(refreshedAccessToken: String) {
        self.refreshedAccessToken = refreshedAccessToken
        super.init()
    }

    override func refreshNativeSession(refreshToken: String) async throws -> NativeRefreshResponse {
        refreshCallCount += 1
        return NativeRefreshResponse(
            accessToken: refreshedAccessToken,
            refreshToken: "refresh_token_rotated",
            sessionId: "session_refreshed"
        )
    }

    override func fetchSession(accessToken: String) async throws -> MobileSession {
        lastFetchSessionAccessToken = accessToken
        return try await super.fetchSession(accessToken: accessToken)
    }
}

@MainActor
private final class TransientRefreshFailureStudioAPI: MockStudioAPI {
    override func refreshNativeSession(refreshToken: String) async throws -> NativeRefreshResponse {
        throw URLError(.networkConnectionLost)
    }
}

@MainActor
private final class InvalidGrantRefreshStudioAPI: MockStudioAPI {
    override func refreshNativeSession(refreshToken: String) async throws -> NativeRefreshResponse {
        throw APIClientError.server(
            statusCode: 401,
            code: "invalid_grant",
            message: "The refresh token is no longer valid."
        )
    }
}

@MainActor
private final class UnauthorizedThenRefreshStudioAPI: MockStudioAPI {
    private let refreshedAccessToken: String
    private(set) var fetchProjectsCallCount = 0
    private(set) var refreshCallCount = 0
    private(set) var lastFetchProjectsAccessToken: String?

    init(refreshedAccessToken: String) {
        self.refreshedAccessToken = refreshedAccessToken
        super.init()
    }

    override func fetchProjects(accessToken: String) async throws -> StudioProjectsResponse {
        fetchProjectsCallCount += 1
        lastFetchProjectsAccessToken = accessToken

        if fetchProjectsCallCount == 1 {
            throw APIClientError.server(
                statusCode: 401,
                code: "unauthorized",
                message: "Expired access token."
            )
        }

        return try await super.fetchProjects(accessToken: accessToken)
    }

    override func refreshNativeSession(refreshToken: String) async throws -> NativeRefreshResponse {
        refreshCallCount += 1
        return NativeRefreshResponse(
            accessToken: refreshedAccessToken,
            refreshToken: "refresh_token_rotated",
            sessionId: "session_refreshed"
        )
    }
}

@MainActor
private final class FailedGenerationStudioAPI: MockStudioAPI {
    private var fetchProjectCallCount = 0

    override func fetchProject(projectID: String, accessToken: String) async throws -> StudioProjectEnvelope {
        fetchProjectCallCount += 1
        let response = try await super.fetchProject(projectID: projectID, accessToken: accessToken)
        guard fetchProjectCallCount >= 2 else {
            return response
        }

        var project = response.project
        project.status = .failed
        project.lastGeneration?.status = .failed
        project.lastGeneration?.failureCode = "generation_failed"
        project.lastGeneration?.failureMessage = "Studio could not finish the reel."
        return StudioProjectEnvelope(project: project)
    }
}

@MainActor
private final class RecordingHapticsPlayer: HapticsPlaying {
    private(set) var events: [SettroHapticEvent] = []

    func play(_ event: SettroHapticEvent) {
        events.append(event)
    }

    func reset() {
        events.removeAll()
    }
}

@MainActor
private struct MockWorkOSAuthenticator: WorkOSAuthenticating {
    let session: NativeAuthSession

    func authenticate(
        configuration: AppConfiguration,
        intent: AuthIntent
    ) async throws -> NativeAuthSession {
        session
    }
}

@MainActor
private final class RecordingWorkOSAuthenticator: WorkOSAuthenticating {
    let session: NativeAuthSession
    private(set) var lastIntent: AuthIntent?

    init(session: NativeAuthSession) {
        self.session = session
    }

    func authenticate(
        configuration: AppConfiguration,
        intent: AuthIntent
    ) async throws -> NativeAuthSession {
        lastIntent = intent
        return session
    }
}

@MainActor
private final class FailingCallbackURLAuthenticator: CallbackURLAuthenticating {
    func authenticate(url: URL, callbackScheme: String) async throws -> URL {
        throw WorkOSAuthenticatorError.failedToStartSession
    }
}

@MainActor
private final class StaticSocialCallbackURLAuthenticator: SocialCallbackURLAuthenticating {
    let callbackURL: URL

    init(callbackURL: URL) {
        self.callbackURL = callbackURL
    }

    func authenticate(url: URL, callbackScheme: String) async throws -> URL {
        callbackURL
    }

    func handleIncomingURL(_ url: URL) -> Bool {
        false
    }
}

@MainActor
private final class RecordingFacebookNativeAuthenticator: FacebookNativeAuthenticating {
    enum Result {
        case success(String)
        case failure(Error)
    }

    let result: Result
    private(set) var authenticateCallCount = 0

    init(result: Result) {
        self.result = result
    }

    func authenticate(configuration: FacebookNativeConfiguration) async throws -> String {
        authenticateCallCount += 1

        switch result {
        case .success(let token):
            return token
        case .failure(let error):
            throw error
        }
    }
}

@MainActor
private final class RecordingTrackingAuthorizationController: TrackingAuthorizationControlling {
    private(set) var status: TrackingAuthorizationState
    private let requestResult: TrackingAuthorizationState
    private(set) var requestCallCount = 0

    init(
        status: TrackingAuthorizationState,
        requestResult: TrackingAuthorizationState? = nil
    ) {
        self.status = status
        self.requestResult = requestResult ?? status
    }

    func requestAuthorization() async -> TrackingAuthorizationState {
        requestCallCount += 1
        status = requestResult
        return requestResult
    }
}

@MainActor
private class RecordingFacebookNativeStudioAPI: MockStudioAPI {
    private(set) var socialConnectURLRequestCount = 0
    private(set) var nativeFacebookCompletionCallCount = 0
    private(set) var lastNativeFacebookUserAccessToken: String?

    override func requestSocialConnectURL(
        channel: SocialChannel,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL {
        socialConnectURLRequestCount += 1
        return try await super.requestSocialConnectURL(
            channel: channel,
            accessToken: accessToken,
            callbackTarget: callbackTarget
        )
    }

    override func completeNativeFacebookConnection(
        userAccessToken: String,
        accessToken: String
    ) async throws -> FacebookNativeCompleteResponse {
        nativeFacebookCompletionCallCount += 1
        lastNativeFacebookUserAccessToken = userAccessToken
        return try await super.completeNativeFacebookConnection(
            userAccessToken: userAccessToken,
            accessToken: accessToken
        )
    }
}

@MainActor
private final class BrowserConnectedFacebookStudioAPI: RecordingFacebookNativeStudioAPI {
    private var shouldReturnConnectedFacebookState = false

    override func requestSocialConnectURL(
        channel: SocialChannel,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL {
        if channel == .facebook {
            shouldReturnConnectedFacebookState = true
        }

        return try await super.requestSocialConnectURL(
            channel: channel,
            accessToken: accessToken,
            callbackTarget: callbackTarget
        )
    }

    override func fetchSocialConnections(accessToken: String) async throws -> SocialConnections {
        if shouldReturnConnectedFacebookState {
            return SocialConnections(
                instagram: .init(
                    connected: false,
                    displayName: nil,
                    needsReconnect: false,
                    accountId: nil,
                    businessAccountId: nil,
                    pageId: nil
                ),
                facebook: .init(
                    connected: true,
                    displayName: "Harbor Hearth Facebook",
                    needsReconnect: false,
                    accountId: "facebook_page_1",
                    businessAccountId: nil,
                    pageId: "facebook_page_1"
                )
            )
        }

        return try await super.fetchSocialConnections(accessToken: accessToken)
    }
}

@MainActor
private final class OnboardingRequiredStudioAPI: MockStudioAPI {
    private(set) var fetchSessionCallCount = 0

    override func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        var state = try await super.fetchAccountState(accessToken: accessToken)
        state = MobileAccountState(
            user: state.user,
            restaurant: state.restaurant,
            redirectTarget: .onboarding,
            channelConnections: state.channelConnections,
            onboarding: state.onboarding
        )
        return state
    }

    override func fetchSession(accessToken: String) async throws -> MobileSession {
        fetchSessionCallCount += 1
        return try await super.fetchSession(accessToken: accessToken)
    }
}

private func makeUnsignedJWT(sessionID: String, expiration: Date) -> String {
    let header = ["alg": "none", "typ": "JWT"]
    let payload: [String: Any] = [
        "sub": "user_123",
        "sid": sessionID,
        "exp": Int(expiration.timeIntervalSince1970)
    ]

    let headerData = try! JSONSerialization.data(withJSONObject: header)
    let payloadData = try! JSONSerialization.data(withJSONObject: payload)

    return [
        headerData.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: ""),
        payloadData.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: ""),
        ""
    ].joined(separator: ".")
}
