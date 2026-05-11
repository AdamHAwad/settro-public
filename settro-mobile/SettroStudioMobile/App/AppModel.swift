import AppTrackingTransparency
import Foundation
import Observation
import OSLog

struct AgentPendingResponse: Equatable {
    enum Kind: Equatable {
        case startup
        case reply
    }

    let kind: Kind
    let phrase: String
}

struct PendingSourcePreview: Equatable {
    enum Source: Equatable {
        case localImageData(Data)
        case remoteURL(String)
    }

    let source: Source
}

/// Transient state for the Step 1 -> Step 2 handoff while the website crawl is in flight.
/// UI should treat this as a dedicated intermediate loading presentation, not as a new backend step.
struct OnboardingWebsiteScanTransition: Equatable {
    let websiteURL: String
}

let studioAgentRetryablePlanningIssueMessage =
    "Studio Agent hit a temporary planning issue. Please try again."
let studioAgentRetryableConnectionIssueMessage =
    "Connection lost while loading Studio Agent. Please try again."
let studioAgentAutomaticRecoveryPlanningIssueMessage =
    "Studio Agent hit a temporary planning issue while starting. We’re restoring your first planning response."
let studioAgentAutomaticRecoveryConnectionIssueMessage =
    "Connection lost while loading Studio Agent. We’re restoring your first planning response."
private let studioAgentAutomaticStartupRetryLimit = 2
private let socialConnectRetryableConnectionIssueMessage =
    "Connection lost while connecting your social account. Please try again."
let studioAgentTraceMarker = "🧭"

func studioAgentTraceMessage(scope: String, details: String) -> String {
    let normalizedScope = scope.trimmingCharacters(in: .whitespacesAndNewlines)
    let normalizedDetails = details.trimmingCharacters(in: .whitespacesAndNewlines)
    return "\(studioAgentTraceMarker) [StudioAgentTrace] \(normalizedScope) \(normalizedDetails)"
}

func studioAgentTraceProjectSnapshot(_ project: StudioProject?) -> String {
    guard let project else {
        return "project=nil"
    }

    let status = project.agentStatus?.rawValue ?? "nil"
    let startupToken = project.agentStatusUpdatedAt ?? "nil"
    let messageCount = project.agentMessages?.count ?? 0
    let interactive = project.hasAgentInteractiveMessage ? "true" : "false"
    let startupError = project.agentErrorMessage?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "nil"
    return "projectID=\(project.id) status=\(status) startupToken=\(startupToken) messages=\(messageCount) interactive=\(interactive) startupError=\(startupError)"
}

enum TrackingAuthorizationState: Equatable {
    case notDetermined
    case restricted
    case denied
    case authorized
}

@MainActor
protocol TrackingAuthorizationControlling {
    var status: TrackingAuthorizationState { get }
    func requestAuthorization() async -> TrackingAuthorizationState
}

@MainActor
struct SystemTrackingAuthorizationController: TrackingAuthorizationControlling {
    var status: TrackingAuthorizationState {
        Self.mapCurrentStatus()
    }

    func requestAuthorization() async -> TrackingAuthorizationState {
        guard #available(iOS 14, *) else {
            return .authorized
        }

        return Self.map(await ATTrackingManager.requestTrackingAuthorization())
    }

    private static func mapCurrentStatus() -> TrackingAuthorizationState {
        guard #available(iOS 14, *) else {
            return .authorized
        }

        return map(ATTrackingManager.trackingAuthorizationStatus)
    }

    @available(iOS 14, *)
    private static func map(
        _ status: ATTrackingManager.AuthorizationStatus
    ) -> TrackingAuthorizationState {
        switch status {
        case .notDetermined:
            return .notDetermined
        case .restricted:
            return .restricted
        case .denied:
            return .denied
        case .authorized:
            return .authorized
        @unknown default:
            return .denied
        }
    }
}

func socialConnectCallbackErrorMessage(
    channel: SocialChannel,
    errorCode: String,
    details: String?
) -> String {
    let normalizedDetails = details?.trimmingCharacters(in: .whitespacesAndNewlines)
    let fallbackMessage = "Settro couldn’t finish the \(channel.title) connection."

    switch errorCode {
    case "facebook_oauth_denied", "instagram_oauth_denied":
        return "\(channel.title) connection was cancelled before Settro received access."
    case "facebook_permissions_incomplete", "facebook_pages_unavailable":
        if let normalizedDetails, !normalizedDetails.isEmpty {
            return normalizedDetails
        }
        return fallbackMessage
    case "no_pages_found":
        return "No manageable Facebook Pages were returned. Make sure the Facebook user can manage the Page, then connect Facebook again."
    case "pending_session_expired":
        return "\(channel.title) connection expired before Settro could finish. Connect \(channel.title) again."
    case "invalid_callback":
        return "\(channel.title) did not return to Settro correctly."
    case "invalid_state":
        return "\(channel.title) connection could not be verified. Connect \(channel.title) again."
    case "token_exchange_failed", "long_lived_token_failed", "update_failed", "callback_failed":
        return fallbackMessage
    default:
        if let normalizedDetails, !normalizedDetails.isEmpty {
            return normalizedDetails
        }
        return fallbackMessage
    }
}

func socialConnectErrorMessage(for error: Error, channel: SocialChannel) -> String {
    if let modelError = error as? AppModelError,
       let message = modelError.errorDescription,
       !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        return message
    }

    if isRetryableStudioTransportError(error) {
        return socialConnectRetryableConnectionIssueMessage
    }

    let message = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
    return message.isEmpty ? "Settro couldn’t connect \(channel.title)." : message
}

func isRetryableStudioTransportError(_ error: Error) -> Bool {
    let nsError = error as NSError
    guard nsError.domain == NSURLErrorDomain else {
        return false
    }

    return [
        NSURLErrorNetworkConnectionLost,
        NSURLErrorNotConnectedToInternet,
        NSURLErrorTimedOut,
        NSURLErrorCannotConnectToHost,
        NSURLErrorCannotFindHost,
        NSURLErrorDNSLookupFailed,
    ].contains(nsError.code)
}

func studioProjectOperationErrorMessage(for error: Error) -> String {
    if isRetryableStudioTransportError(error) {
        return studioAgentRetryableConnectionIssueMessage
    }

    let message = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
    return message.isEmpty ? "Studio Agent could not complete the request." : message
}

func studioAgentStartupErrorMessage(for error: Error) -> String? {
    if error is CancellationError {
        return nil
    }

    let nsError = error as NSError
    if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
        return nil
    }

    if isRetryableStudioTransportError(error) {
        return studioAgentAutomaticRecoveryConnectionIssueMessage
    }

    let message = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
    if message == studioAgentRetryablePlanningIssueMessage {
        return studioAgentAutomaticRecoveryPlanningIssueMessage
    }

    return message.isEmpty ? "Studio Agent could not complete startup." : message
}

func isRetryableStudioStartupError(_ error: Error) -> Bool {
    if isRetryableStudioTransportError(error) {
        return true
    }

    let nsError = error as NSError
    if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
        return false
    }

    return error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines) ==
        studioAgentRetryablePlanningIssueMessage
}

@MainActor
@Observable
final class AppModel {
    private static let defaultDraftBrief = StudioBriefSeed(
        businessObjective: "",
        tone: "",
        audience: "",
        platformFocus: "",
        additionalNotes: ""
    )
    private static let startupPendingPhrases = [
        "Starting Studio Agent…",
        "Cooking up the first take…",
        "Plating the opening shot…",
        "Seasoning the concept…",
    ]
    private static let replyPendingPhrases = [
        "Thinking…",
        "Cooking up a sharper take…",
        "Dialing in the angle…",
        "Plating the next take…",
    ]

    enum AuthState: Equatable {
        case launching
        case signedOut
        case signedIn
    }

    var authState: AuthState
    var selectedTab: AppTab = .studio
    var studioPath: [StudioRoute] = []
    var historyPath: [HistoryRoute] = []
    var settingsPath: [SettingsRoute] = []
    var activeSheet: AppSheet?
    var session: MobileSession?
    var accountState: MobileAccountState?
    var accessState: AppAccessState
    var socialConnections: SocialConnections
    var projects: [StudioProject]
    var quota: StudioQuota?
    var selectedProjectFilter: StudioProjectFilter = .drafts
    var selectedHistoryFilter: StudioHistoryFilter = .all
    var draftBrief: StudioBriefSeed = AppModel.defaultDraftBrief
    private(set) var onboardingScreenOverride: OnboardingFlowScreen?
    /// Non-nil while the onboarding website crawl is actively running.
    /// A future loading screen should key off this state and dismiss when it returns to nil.
    private(set) var onboardingWebsiteScanTransition: OnboardingWebsiteScanTransition?
    var authError: String?
    var studioError: String?
    var isAuthenticating = false
    var isBootstrapping = false
    private(set) var socialConnectInFlightChannel: SocialChannel?
    private(set) var pendingAgentResponses: [String: AgentPendingResponse] = [:]
    private(set) var pendingSourcePreviews: [String: PendingSourcePreview] = [:]
    private(set) var projectErrors: [String: String] = [:]

    private let logger = Logger(subsystem: "com.settro.SettroStudioMobile", category: "app")
    private let configurationResult: Result<AppConfiguration, AppConfigurationError>
    private let sessionStore: any SessionStoring
    private let appStateStore: any AppStateStoring
    private let authenticator: any WorkOSAuthenticating
    private let callbackAuthenticator: any CallbackURLAuthenticating
    private let cloverPOSCallbackAuthenticator: any CloverPOSCallbackURLAuthenticating
    private let facebookAuthenticator: any FacebookNativeAuthenticating
    private let socialCallbackAuthenticator: any SocialCallbackURLAuthenticating
    private let trackingAuthorizationController: any TrackingAuthorizationControlling
    private let haptics: any HapticsPlaying
    private let apiClient: (any StudioAPI)?
    private var hasBootstrapped = false
    private var pendingPhraseCursor = 0
    private var onboardingWebsiteScanPulseLoop: GenerationPulseLoop?

    init(
        configurationResult: Result<AppConfiguration, AppConfigurationError> = AppConfiguration.load(),
        sessionStore: any SessionStoring = SessionStore(),
        appStateStore: any AppStateStoring = AppStateStore(),
        authenticatorOverride: (any WorkOSAuthenticating)? = nil,
        callbackAuthenticator: any CallbackURLAuthenticating = CallbackURLAuthenticator(),
        cloverPOSCallbackAuthenticator: any CloverPOSCallbackURLAuthenticating = CloverPOSCallbackURLAuthenticator(),
        facebookAuthenticator: any FacebookNativeAuthenticating = FacebookNativeAuthenticator(),
        socialCallbackAuthenticator: any SocialCallbackURLAuthenticating = SocialCallbackURLAuthenticator(),
        trackingAuthorizationController: any TrackingAuthorizationControlling = SystemTrackingAuthorizationController(),
        haptics: any HapticsPlaying = NoopHapticsPlayer(),
        apiClientOverride: (any StudioAPI)? = nil,
        previewSession: MobileSession? = nil,
        previewProjects: [StudioProject] = []
    ) {
        self.configurationResult = configurationResult
        self.sessionStore = sessionStore
        self.appStateStore = appStateStore
        self.callbackAuthenticator = callbackAuthenticator
        self.cloverPOSCallbackAuthenticator = cloverPOSCallbackAuthenticator
        self.facebookAuthenticator = facebookAuthenticator
        self.socialCallbackAuthenticator = socialCallbackAuthenticator
        self.trackingAuthorizationController = trackingAuthorizationController
        self.haptics = haptics
        self.authState = previewSession == nil ? .launching : .signedIn
        self.accessState = previewSession == nil ? .signedOut : .studioReady
        self.session = previewSession
        self.accountState = nil
        self.socialConnections = previewSession?.channelConnections ?? .empty
        self.quota = previewSession?.studio.quota
        self.projects = previewSession == nil ? [] : previewProjects
        self.studioError = nil

        let resolvedAPIClient: (any StudioAPI)?
        if let apiClientOverride {
            resolvedAPIClient = apiClientOverride
        } else if case .success(let configuration) = configurationResult {
            resolvedAPIClient = SettroAPIClient(configuration: configuration)
        } else {
            resolvedAPIClient = nil
        }
        self.apiClient = resolvedAPIClient

        if let authenticatorOverride {
            self.authenticator = authenticatorOverride
        } else if let resolvedAPIClient {
            self.authenticator = WorkOSAuthenticator(
                apiClient: resolvedAPIClient,
                callbackAuthenticator: callbackAuthenticator
            )
        } else {
            self.authenticator = UnavailableWorkOSAuthenticator()
        }

        self.hasBootstrapped = previewSession != nil && apiClientOverride == nil

        if previewSession == nil, Self.hasStoredCredentials(in: sessionStore) {
            restorePersistedAppStateIfAvailable()
        }
    }

    var filteredProjects: [StudioProject] {
        let filtered = projects.filter { project in
            switch selectedProjectFilter {
            case .drafts:
                return project.status == .draft || project.status == .failed
            case .generating:
                return project.status == .generating || project.status == .publishing
            case .ready:
                return project.status == .ready
            case .published:
                return project.status == .published
            }
        }

        return filtered.isEmpty ? projects : filtered
    }

    var filteredHistoryProjects: [StudioProject] {
        switch selectedHistoryFilter {
        case .all:
            return projects
        case .drafts:
            return projects.filter { $0.status == .draft }
        case .published:
            return projects.filter { $0.status == .published }
        case .archived:
            return projects.filter { $0.status == .failed }
        }
    }

    var latestProject: StudioProject? {
        projects.first(where: { $0.status != .published }) ?? projects.first
    }

    var configurationMessage: String? {
        if case .failure(let error) = configurationResult {
            return error.localizedDescription
        }
        return nil
    }

    var hostedMenuPreviewURL: URL? {
        guard let configuration = try? configurationResult.get() else {
            return nil
        }

        return resolveHostedMenuPreviewURL(
            onboarding: accountState?.onboarding,
            appBaseURL: configuration.apiBaseURL
        )
    }

    var shouldEnsureHostedMenuPreviewSlug: Bool {
        guard let onboarding = accountState?.onboarding else {
            return false
        }
        guard onboarding.menu.unsupported == false else {
            return false
        }
        guard hostedMenuPreviewURL == nil else {
            return false
        }
        return Self.normalizedOnboardingValue(onboarding.menu.status) == "completed"
    }

    var displayedOnboardingFlowScreen: OnboardingFlowScreen {
        resolveDisplayedOnboardingFlowScreen(
            onboarding: accountState?.onboarding,
            overrideScreen: onboardingScreenOverride
        )
    }

    var canNavigateToPreviousOnboardingScreen: Bool {
        guard let displayedIndex = displayedOnboardingScreenIndex else {
            return false
        }
        return displayedIndex > 0
    }

    var canNavigateToNextOnboardingScreen: Bool {
        guard let displayedIndex = displayedOnboardingScreenIndex else {
            return false
        }
        return displayedIndex < unlockedOnboardingScreens.count - 1
    }

    func project(for projectID: String) -> StudioProject? {
        projects.first(where: { $0.id == projectID })
    }

    func pendingAgentResponse(for projectID: String) -> AgentPendingResponse? {
        pendingAgentResponses[projectID]
    }

    func pendingSourcePreview(for projectID: String) -> PendingSourcePreview? {
        pendingSourcePreviews[projectID]
    }

    func projectError(for projectID: String) -> String? {
        projectErrors[projectID]
    }

    func bootstrapIfNeeded() async {
        guard !hasBootstrapped else { return }
        hasBootstrapped = true
        await bootstrap()
    }

    func bootstrap() async {
        guard apiClient != nil else {
            authState = .signedOut
            accessState = .signedOut
            accountState = nil
            onboardingScreenOverride = nil
            authError = configurationMessage
            return
        }

        guard storedCredentials() != nil else {
            logger.debug("Bootstrap skipped because no stored auth session was present")
            appStateStore.clear()
            authState = .signedOut
            accessState = .signedOut
            accountState = nil
            onboardingScreenOverride = nil
            return
        }

        isBootstrapping = true
        defer { isBootstrapping = false }

        logger.debug("Bootstrapping native session")

        do {
            _ = try await ensureUsableAccessToken()
            self.authState = .signedIn
            self.authError = nil

            do {
                let accountState = try await performAuthenticatedRequest { accessToken, apiClient in
                    try await apiClient.fetchAccountState(accessToken: accessToken)
                }
                applyAccountState(accountState)

                guard accessState == .studioReady else {
                    self.session = nil
                    self.projects = retainedProjects(forRestaurantID: accountState.restaurant.id)
                    self.quota = nil
                    self.studioError = nil
                    return
                }

                let session = try await performAuthenticatedRequest { accessToken, apiClient in
                    try await apiClient.fetchSession(accessToken: accessToken)
                }
                self.session = session
                self.socialConnections = session.channelConnections
                self.quota = session.studio.quota
                try await refreshProjects()
            } catch {
                if authState == .signedOut {
                    return
                }
                logger.error("Project bootstrap failed: \(error.localizedDescription, privacy: .public)")
                self.authState = .signedIn
                self.authError = error.localizedDescription
                self.studioError = error.localizedDescription
            }
        } catch {
            if authState == .signedOut {
                return
            }
            logger.error("Bootstrap failed without clearing credentials: \(error.localizedDescription, privacy: .public)")
            authState = .signedIn
            authError = error.localizedDescription
            studioError = nil
        }
    }

    func signIn() async {
        await authenticate(intent: .signIn())
    }

    func signUp(restaurantName: String, referralCode: String?) async {
        await authenticate(
            intent: .signUp(
                restaurantName: restaurantName,
                referralCode: referralCode
            )
        )
    }

    private func authenticate(intent: AuthIntent) async {
        guard let configuration = try? configurationResult.get() else {
            authError = configurationMessage
            return
        }

        authError = nil
        studioError = nil
        isAuthenticating = true
        defer { isAuthenticating = false }

        switch intent {
        case .signIn:
            logger.debug("Native auth intent=signin started")
        case .signUp(let restaurantName, let referralCode):
            logger.debug(
                "Native auth intent=signup started hasRestaurantName=\(!restaurantName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, privacy: .public) hasReferralCode=\(!(referralCode ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, privacy: .public)"
            )
        }

        do {
            let nativeSession = try await authenticator.authenticate(
                configuration: configuration,
                intent: intent
            )
            try sessionStore.saveSession(nativeSession)
            logger.debug("Native auth session persisted successfully")
            hasBootstrapped = false
            await bootstrap()
        } catch {
            logger.error("Native auth failed: \(error.localizedDescription, privacy: .public)")
            authError = error.localizedDescription
        }
    }

    func signOut() async {
        logger.debug("Signing out natively")
        if let apiClient {
            do {
                let accessToken = try await ensureUsableAccessToken()
                try await apiClient.logoutNativeSession(accessToken: accessToken)
            } catch {
                logger.error("Native sign-out revoke failed: \(error.localizedDescription, privacy: .public)")
            }
        }
        performLocalSignOut()
    }

    func refreshAccountState() async throws -> MobileAccountState {
        let accountState = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.fetchAccountState(accessToken: accessToken)
        }
        applyAccountState(accountState)
        return accountState
    }

    func ensureHostedMenuPreviewSlug() async throws {
        guard shouldEnsureHostedMenuPreviewSlug else {
            return
        }

        let restaurantID = try requireRestaurantID()
        logger.debug(
            "Hosted menu preview slug ensure started restaurantID=\(restaurantID, privacy: .public)"
        )

        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.ensureOnboardingWebsiteSlug(
                restaurantID: restaurantID,
                accessToken: accessToken
            )
        }

        let slug = Self.normalizedOnboardingValue(response.slug)
        guard !slug.isEmpty else {
            throw AppModelError.hostedMenuPreviewUnavailable
        }

        let refreshedAccountState = try await refreshAccountState()
        let previewURL = resolveHostedMenuPreviewURL(
            onboarding: refreshedAccountState.onboarding,
            appBaseURL: try configurationResult.get().apiBaseURL
        )
        guard previewURL != nil else {
            throw AppModelError.hostedMenuPreviewUnavailable
        }
    }

    func acknowledgeOnboardingVideoPreview() {
        let originatingScreen = displayedOnboardingFlowScreen
        guard let accountState,
              accessState == .onboardingRequired,
              accountState.redirectTarget == .onboarding else {
            return
        }

        let onboarding = accountState.onboarding
        let nextAccountState = MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: accountState.channelConnections,
            onboarding: .init(
                totalSteps: onboarding.totalSteps,
                currentStep: max(onboarding.currentStep, 4),
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation.merging(
                    ActivationDraft(videoPreviewAcknowledged: true)
                ),
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        )

        applyAccountState(nextAccountState)
        syncOnboardingNavigationAfterMutation(startingFrom: originatingScreen)
    }

    func updateOnboardingActivation(_ updates: ActivationDraft) async throws {
        let originatingScreen = displayedOnboardingFlowScreen
        let preservedOnboarding = accountState?.onboarding
        let preservedChannelConnections = accountState?.channelConnections ?? socialConnections
        logger.debug("Onboarding activation update started keys=\(Self.nonEmptyFieldKeys(for: updates), privacy: .public)")
        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.updateOnboardingActivation(
                accessToken: accessToken,
                updates: updates
            )
        }
        let refreshedAccountState = try await refreshAccountState()
        applyAccountState(
            mergingOnboardingActivationResult(
                accountState: refreshedAccountState,
                preservedOnboarding: preservedOnboarding,
                activationUpdates: updates,
                preservedChannelConnections: preservedChannelConnections
            )
        )
        syncOnboardingNavigationAfterMutation(startingFrom: originatingScreen)
    }

    func updateOnboardingOperations(_ updates: OperationsDraft) async throws {
        let originatingScreen = displayedOnboardingFlowScreen
        let preservedOnboarding = accountState?.onboarding
        logger.debug("Onboarding operations update started keys=\(Self.nonEmptyFieldKeys(for: updates), privacy: .public)")
        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.updateOnboardingOperations(
                accessToken: accessToken,
                updates: updates
            )
        }
        let refreshedAccountState = try await refreshAccountState()
        applyAccountState(
            mergingOnboardingOperationsResult(
                accountState: refreshedAccountState,
                preservedOnboarding: preservedOnboarding,
                operationsUpdates: updates
            )
        )
        syncOnboardingNavigationAfterMutation(startingFrom: originatingScreen)
    }

    func updateOnboardingVerification(_ updates: VerificationDraft) async throws {
        let originatingScreen = displayedOnboardingFlowScreen
        logger.debug("Onboarding verification update started keys=\(Self.nonEmptyFieldKeys(for: updates), privacy: .public)")
        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.updateOnboardingVerification(
                accessToken: accessToken,
                updates: updates
            )
        }
        _ = try await refreshAccountState()
        syncOnboardingNavigationAfterMutation(startingFrom: originatingScreen)
    }

    func scanOnboardingWebsite(_ websiteURL: String) async throws {
        let originatingScreen = displayedOnboardingFlowScreen
        let normalizedWebsiteURL = websiteURL.trimmingCharacters(in: .whitespacesAndNewlines)
        let restaurantID = try requireRestaurantID()
        beginOnboardingWebsiteScanTransition(websiteURL: normalizedWebsiteURL)
        defer { endOnboardingWebsiteScanTransition() }
        logger.debug("Onboarding website scan started restaurantID=\(restaurantID, privacy: .public) websiteURL=\(normalizedWebsiteURL, privacy: .public)")
        let crawlActivation = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.refreshWebsiteAssets(
                restaurantID: restaurantID,
                websiteURL: normalizedWebsiteURL,
                purpose: "activation_assets",
                force: true,
                accessToken: accessToken
            )
        }
        let refreshedAccountState = try await refreshAccountState()
        applyAccountState(
            mergingOnboardingWebsiteScanResult(
                accountState: refreshedAccountState,
                websiteURL: normalizedWebsiteURL,
                activationUpdates: crawlActivation
            )
        )
        syncOnboardingNavigationAfterMutation(startingFrom: originatingScreen)
    }

    func saveOnboardingPlaceID(
        _ placeID: String,
        clientSuggestedForwardNumber: String? = nil
    ) async throws {
        let originatingScreen = displayedOnboardingFlowScreen
        let preservedOnboarding = accountState?.onboarding
        let restaurantID = try requireRestaurantID()
        logger.debug(
            "Onboarding place selection started restaurantID=\(restaurantID, privacy: .public) placeID=\(placeID, privacy: .public) hasClientSuggestedForwardNumber=\((clientSuggestedForwardNumber ?? "").isEmpty == false, privacy: .public)"
        )
        _ = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.saveOnboardingPlaceID(
                restaurantID: restaurantID,
                placeID: placeID,
                clientSuggestedForwardNumber: clientSuggestedForwardNumber,
                accessToken: accessToken
            )
        }
        let refreshedAccountState = try await refreshAccountState()
        applyAccountState(
            mergingOnboardingOperationsResult(
                accountState: refreshedAccountState,
                preservedOnboarding: preservedOnboarding,
                operationsUpdates: OperationsDraft(
                    googlePlaceId: placeID,
                    primaryForwardNumber: clientSuggestedForwardNumber,
                    normalizedForwardNumber: clientSuggestedForwardNumber
                )
            )
        )
        syncOnboardingNavigationAfterMutation(startingFrom: originatingScreen)
    }

    func searchOnboardingPlaces(
        _ query: String,
        sessionToken: String,
        locationContext: OnboardingPlaceSearchLocationContext?
    ) async throws -> [OnboardingPlaceSearchSuggestion] {
        let normalizedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        logger.debug(
            "Onboarding place search started queryLength=\(normalizedQuery.count, privacy: .public)"
        )
        return try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.searchOnboardingPlaces(
                query: normalizedQuery,
                sessionToken: sessionToken,
                locationContext: locationContext,
                accessToken: accessToken
            )
        }
    }

    func startOnboardingActivationProject(selectedImageURL: String) async throws {
        let originatingScreen = displayedOnboardingFlowScreen
        let preservedOnboarding = accountState?.onboarding
        let preservedChannelConnections = accountState?.channelConnections ?? socialConnections
        logger.debug("Onboarding activation project start selectedImageURL=\(selectedImageURL, privacy: .public)")
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.startOnboardingActivationProject(
                selectedImageURL: selectedImageURL,
                accessToken: accessToken
            )
        }
        let refreshedAccountState = try await refreshAccountState()
        applyAccountState(
            mergingOnboardingActivationResult(
                accountState: refreshedAccountState,
                preservedOnboarding: preservedOnboarding,
                activationUpdates: ActivationDraft(
                    selectedImageUrl: selectedImageURL,
                    activationStudioProjectId: response.projectId,
                    videoStatus: response.status,
                    videoPreviewAcknowledged: false
                ),
                preservedChannelConnections: preservedChannelConnections
            )
        )
        syncOnboardingNavigationAfterMutation(startingFrom: originatingScreen)
    }

    func prepareOnboardingActivationProject() async throws -> StudioProject {
        let activation = accountState?.onboarding.activation ?? ActivationDraft()
        let linkedProjectID = activation.activationStudioProjectId?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let selectedImageURL = activation.selectedImageUrl?
            .trimmingCharacters(in: .whitespacesAndNewlines)

        if let linkedProjectID, !linkedProjectID.isEmpty {
            let project = try await refreshProject(projectID: linkedProjectID)
            return try await recoverOnboardingActivationProjectIfNeeded(project)
        }

        guard let selectedImageURL, !selectedImageURL.isEmpty else {
            throw AppModelError.imageURLMissing
        }

        try await startOnboardingActivationProject(selectedImageURL: selectedImageURL)

        guard let projectID = accountState?.onboarding.activation.activationStudioProjectId?
            .trimmingCharacters(in: .whitespacesAndNewlines),
            !projectID.isEmpty else {
            throw AppModelError.projectNotFound
        }

        let project = try await refreshProject(projectID: projectID)
        return try await recoverOnboardingActivationProjectIfNeeded(project)
    }

    private func recoverOnboardingActivationProjectIfNeeded(
        _ project: StudioProject
    ) async throws -> StudioProject {
        if project.requiresAgentStartupRecovery {
            logger.debug(
                "Recovering linked onboarding startup state projectID=\(project.id, privacy: .public)"
            )
            return try await restartAgent(projectID: project.id)
        }

        return project
    }

    func uploadOnboardingActivationImage(data: Data, mimeType: String) async throws -> String {
        logger.debug(
            "Onboarding activation image upload started bytes=\(data.count, privacy: .public) mimeType=\(mimeType, privacy: .public)"
        )
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.uploadOnboardingActivationImage(
                data: data,
                mimeType: mimeType,
                accessToken: accessToken
            )
        }
        return response.imageUrl
    }

    func completeOnboardingSetup() async throws {
        let restaurantID = try requireRestaurantID()
        logger.debug("Onboarding finish setup started restaurantID=\(restaurantID, privacy: .public)")

        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.updateOnboardingActivation(
                accessToken: accessToken,
                updates: ActivationDraft(finishSetupConfirmed: true)
            )
        }

        _ = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.generateOnboardingWebsite(
                restaurantID: restaurantID,
                accessToken: accessToken
            )
        }

        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.completeOnboarding(
                restaurantID: restaurantID,
                accessToken: accessToken
            )
        }

        logger.debug("Onboarding finish setup completed restaurantID=\(restaurantID, privacy: .public)")
        await bootstrap()
    }

    func fetchBillingPlans() async throws -> [MobileBillingPlan] {
        logger.debug("Billing plans fetch started")
        return try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.fetchBillingPlans(accessToken: accessToken)
        }
    }

    func startBillingCheckout(plan: String) async throws -> BillingResult {
        let configuration = try configurationResult.get()
        let callbackTarget = buildBillingCallbackTarget(configuration: configuration)
        logger.debug(
            "Billing checkout started plan=\(plan, privacy: .public) callbackTarget=\(callbackTarget.absoluteString, privacy: .public)"
        )
        let checkoutURL = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.requestBillingCheckoutURL(
                plan: plan,
                accessToken: accessToken,
                callbackTarget: callbackTarget.absoluteString
            )
        }

        let callbackURL = try await callbackAuthenticator.authenticate(
            url: checkoutURL,
            callbackScheme: configuration.callbackScheme
        )
        let payload = BillingCallbackPayload(url: callbackURL)

        guard let status = payload.status else {
            throw AppModelError.billingCallbackFailed
        }

        let result = BillingResult(status: status)
        if status == .success {
            _ = try await refreshAccountState()
        }
        logger.debug("Billing checkout finished status=\(status.rawValue, privacy: .public)")
        return result
    }

    func connectPOS(
        provider: POSProvider,
        flow: String? = nil,
        returnTo: String? = nil
    ) async throws -> PosConnectResult {
        let configuration = try configurationResult.get()
        // Clover now uses the same callback-target handoff as the other POS flows.
        let callbackTarget = buildPOSCallbackTarget(
            provider: provider,
            configuration: configuration
        )
        logger.debug(
            "POS connect started provider=\(provider.rawValue, privacy: .public) flow=\((flow ?? "onboarding"), privacy: .public) callbackTarget=\(callbackTarget.absoluteString, privacy: .public)"
        )
        let connectURL = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.requestPOSConnectURL(
                provider: provider,
                accessToken: accessToken,
                callbackTarget: callbackTarget.absoluteString,
                flow: flow,
                returnTo: returnTo
            )
        }

        let callbackURL = try await callbackAuthenticator.authenticate(
            url: connectURL,
            callbackScheme: configuration.callbackScheme
        )
        let payload = POSConnectionCallbackPayload(url: callbackURL)
        guard let connectedProvider = payload.provider else {
            throw AppModelError.posCallbackFailed
        }

        _ = try await refreshAccountState()
        logger.debug(
            "POS connect finished provider=\(connectedProvider.rawValue, privacy: .public) flow=\((payload.flow ?? "onboarding"), privacy: .public)"
        )
        return PosConnectResult(provider: connectedProvider, flow: payload.flow)
    }

    private func connectCloverPOS(
        configuration: AppConfiguration,
        flow: String?,
        returnTo: String?
    ) async throws -> PosConnectResult {
        guard let redirectURL = configuration.cloverRedirectURL else {
            throw AppModelError.cloverNativeConfigurationMissing
        }

        let transaction = CloverPOSAuthorizationTransaction()
        logger.debug(
            "Native Clover POS connect started flow=\((flow ?? "onboarding"), privacy: .public) redirectURL=\(redirectURL.absoluteString, privacy: .public)"
        )

        let startResponse = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.startCloverPOSConnection(
                codeChallenge: transaction.codeChallenge,
                accessToken: accessToken,
                flow: flow,
                returnTo: returnTo
            )
        }

        let callbackURL = try await cloverPOSCallbackAuthenticator.authenticate(
            url: startResponse.url,
            redirectURL: redirectURL,
            expectedState: startResponse.state
        )
        let payload = CloverPOSAuthenticationCallbackPayload(url: callbackURL)

        guard let code = payload.code, !code.isEmpty else {
            throw CloverPOSCallbackAuthenticatorError.missingAuthorizationCode
        }

        guard let state = payload.state, state == startResponse.state else {
            throw CloverPOSCallbackAuthenticatorError.stateMismatch
        }

        guard let merchantID = payload.merchantID, !merchantID.isEmpty else {
            throw AppModelError.posCallbackFailed
        }

        let completion = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.completeCloverPOSConnection(
                code: code,
                state: state,
                merchantID: merchantID,
                clientID: payload.clientID,
                codeVerifier: transaction.codeVerifier,
                accessToken: accessToken
            )
        }

        _ = try await refreshAccountState()
        logger.debug(
            "Native Clover POS connect finished flow=\(completion.flow, privacy: .public)"
        )
        return PosConnectResult(provider: completion.provider, flow: completion.flow)
    }

    func refreshProjects() async throws {
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.fetchProjects(accessToken: accessToken)
        }
        applyProjectIndex(response)
    }

    func refreshProject(projectID: String) async throws -> StudioProject {
        let previousProject = project(for: projectID)
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.fetchProject(projectID: projectID, accessToken: accessToken)
        }
        let project = response.project
        logger.debug("Refreshed project \(projectID, privacy: .public) status=\(project.status.rawValue, privacy: .public)")
        upsert(project)
        playRefreshHaptics(previous: previousProject, current: project)
        synchronizeStartupErrorState(with: project)
        return project
    }

    func createProject(caption: String? = nil) async throws -> StudioProject {
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.createProject(accessToken: accessToken, caption: caption)
        }
        logger.debug("Created project \(response.project.id, privacy: .public)")
        quota = response.quota?.quota ?? quota
        upsert(response.project)
        haptics.play(.impact(.medium))
        studioError = nil
        return response.project
    }

    func updateProjectCaption(projectID: String, caption: String) async throws -> StudioProject {
        let project = try await updateProjectDraft(
            projectID: projectID,
            caption: caption,
            channels: nil,
            title: nil
        )
        haptics.play(.impact(.light))
        return project
    }

    func updateProjectChannels(projectID: String, channels: [SocialChannel]) async throws -> StudioProject {
        try await updateProjectDraft(
            projectID: projectID,
            caption: nil,
            channels: channels,
            title: nil
        )
    }

    func saveProjectDraft(
        projectID: String,
        caption: String,
        channels: [SocialChannel]
    ) async throws -> StudioProject {
        try await updateProjectDraft(
            projectID: projectID,
            caption: caption,
            channels: channels,
            title: nil
        )
    }

    func renameProject(projectID: String, title: String) async throws -> StudioProject {
        try await updateProjectDraft(
            projectID: projectID,
            caption: nil,
            channels: nil,
            title: title
        )
    }

    func deleteProject(projectID: String) async throws {
        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.deleteProject(projectID: projectID, accessToken: accessToken)
        }
        logger.debug("Deleted project \(projectID, privacy: .public)")
        projects.removeAll { $0.id == projectID }
        studioPath.removeAll { Self.studioRouteProjectID($0) == projectID }
        historyPath.removeAll { Self.historyRouteProjectID($0) == projectID }
        if activeSheet?.id.contains(projectID) == true {
            activeSheet = nil
        }
        clearPendingAgentResponse(for: projectID)
        clearPendingSourcePreview(for: projectID)
        clearProjectError(for: projectID)
        haptics.play(.impact(.heavy))
        studioError = nil
        persistSnapshotIfAvailable()
    }

    func uploadInputImage(projectID: String, data: Data, mimeType: String) async throws -> StudioProject {
        try await uploadInputImage(
            projectID: projectID,
            data: data,
            mimeType: mimeType,
            managePendingResponse: true
        )
    }

    @discardableResult
    func beginAgentFlowForUploadedImage(
        projectID: String,
        data: Data,
        mimeType: String
    ) -> Task<Void, Never> {
        setPendingSourcePreview(
            PendingSourcePreview(source: .localImageData(data)),
            for: projectID
        )
        continueToAgent(for: projectID)
        clearProjectError(for: projectID)
        setPendingAgentResponse(for: projectID, kind: .startup)

        return Task {
            do {
                _ = try await uploadInputImage(
                    projectID: projectID,
                    data: data,
                    mimeType: mimeType,
                    managePendingResponse: false
                )
                clearPendingAgentResponse(for: projectID)
                clearProjectError(for: projectID)
            } catch {
                clearPendingSourcePreview(for: projectID)
                clearPendingAgentResponse(for: projectID)
                if shouldIgnoreProjectOperationError(error) {
                    clearProjectError(for: projectID)
                    return
                }
                setProjectError(studioProjectOperationErrorMessage(for: error), for: projectID)
            }
        }
    }

    private func uploadInputImage(
        projectID: String,
        data: Data,
        mimeType: String,
        managePendingResponse: Bool
    ) async throws -> StudioProject {
        logger.debug("Preparing upload for project \(projectID, privacy: .public)")
        let upload = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.prepareInputUpload(
                projectID: projectID,
                accessToken: accessToken,
                mimeType: mimeType
            )
        }
        try await requireAPIClient().uploadInputImage(signedUrl: upload.signedUrl, data: data, mimeType: mimeType)
        logger.debug("Upload completed for project \(projectID, privacy: .public)")
        return try await startAgent(
            projectID: projectID,
            brief: briefSeed(for: project(for: projectID)),
            managePendingResponse: managePendingResponse
        )
    }

    func importWebsiteAsset(
        projectID: String,
        imageUrl: String,
        websiteUrl: String?,
        target: String = "primary"
    ) async throws -> StudioProject {
        try await importWebsiteAsset(
            projectID: projectID,
            imageUrl: imageUrl,
            websiteUrl: websiteUrl,
            target: target,
            managePendingResponse: true
        )
    }

    @discardableResult
    func beginAgentFlowForWebsiteAsset(
        projectID: String,
        imageUrl: String,
        websiteUrl: String?
    ) -> Task<Void, Never> {
        setPendingSourcePreview(
            PendingSourcePreview(source: .remoteURL(imageUrl)),
            for: projectID
        )
        continueToAgent(for: projectID)
        clearProjectError(for: projectID)
        setPendingAgentResponse(for: projectID, kind: .startup)

        return Task {
            do {
                _ = try await importWebsiteAsset(
                    projectID: projectID,
                    imageUrl: imageUrl,
                    websiteUrl: websiteUrl,
                    target: "primary",
                    managePendingResponse: false
                )
                clearPendingAgentResponse(for: projectID)
                clearProjectError(for: projectID)
            } catch {
                clearPendingSourcePreview(for: projectID)
                clearPendingAgentResponse(for: projectID)
                if shouldIgnoreProjectOperationError(error) {
                    clearProjectError(for: projectID)
                    return
                }
                setProjectError(studioProjectOperationErrorMessage(for: error), for: projectID)
            }
        }
    }

    private func importWebsiteAsset(
        projectID: String,
        imageUrl: String,
        websiteUrl: String?,
        target: String,
        managePendingResponse: Bool
    ) async throws -> StudioProject {
        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.importWebsiteAsset(
                projectID: projectID,
                accessToken: accessToken,
                imageUrl: imageUrl,
                websiteUrl: websiteUrl,
                target: target
            )
        }
        logger.debug("Website import completed for project \(projectID, privacy: .public)")
        return try await startAgent(
            projectID: projectID,
            brief: briefSeed(for: project(for: projectID)),
            managePendingResponse: managePendingResponse
        )
    }

    func refreshWebsiteAssets(projectID: String) async throws -> StudioProject {
        guard let project = project(for: projectID) else {
            throw AppModelError.projectNotFound
        }
        guard let websiteURL = project.websiteUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
              !websiteURL.isEmpty else {
            throw AppModelError.websiteURLMissing
        }
        logger.debug("Refreshing website assets for project \(projectID, privacy: .public)")
        _ = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.refreshWebsiteAssets(
                restaurantID: project.restaurantId,
                websiteURL: websiteURL,
                purpose: "studio_refresh",
                force: true,
                accessToken: accessToken
            )
        }
        return try await refreshProject(projectID: projectID)
    }

    func navigateToPreviousOnboardingScreen() {
        guard let displayedIndex = displayedOnboardingScreenIndex,
              displayedIndex > 0 else {
            return
        }
        setOnboardingScreenOverride(unlockedOnboardingScreens[displayedIndex - 1])
    }

    func navigateToNextOnboardingScreen() {
        guard let displayedIndex = displayedOnboardingScreenIndex,
              displayedIndex < unlockedOnboardingScreens.count - 1 else {
            return
        }
        setOnboardingScreenOverride(unlockedOnboardingScreens[displayedIndex + 1])
    }

    func startAgent(
        projectID: String,
        brief: StudioBriefSeed,
        restart: Bool = false,
        managePendingResponse: Bool = true
    ) async throws -> StudioProject {
        if managePendingResponse {
            setPendingAgentResponse(for: projectID, kind: .startup)
        }
        logger.debug("Starting agent for project \(projectID, privacy: .public)")
        logger.notice("\(studioAgentTraceMessage(scope: "app.start_agent.request", details: "projectID=\(projectID) restart=\(restart) managePendingResponse=\(managePendingResponse)"), privacy: .public)")
        do {
            let response = try await performAuthenticatedRequest { accessToken, apiClient in
                try await apiClient.startAgent(
                    projectID: projectID,
                    accessToken: accessToken,
                    brief: brief,
                    restart: restart
                )
            }
            draftBrief = brief
            upsert(response.project)
            synchronizeStartupErrorState(with: response.project)
            if managePendingResponse {
                clearPendingAgentResponse(for: projectID)
            }
            logger.notice("\(studioAgentTraceMessage(scope: "app.start_agent.response", details: studioAgentTraceProjectSnapshot(response.project)), privacy: .public)")
            return response.project
        } catch {
            if managePendingResponse {
                clearPendingAgentResponse(for: projectID)
            }
            if shouldIgnoreProjectOperationError(error) {
                clearProjectError(for: projectID)
                throw error
            }
            let startupMessage =
                studioAgentStartupErrorMessage(for: error) ??
                studioProjectOperationErrorMessage(for: error)
            setProjectError(startupMessage, for: projectID)
            logger.error("\(studioAgentTraceMessage(scope: "app.start_agent.error", details: "projectID=\(projectID) error=\(error.localizedDescription)"), privacy: .public)")
            throw error
        }
    }

    func restartAgent(projectID: String) async throws -> StudioProject {
        let seed = briefSeed(for: project(for: projectID))
        return try await startAgent(projectID: projectID, brief: seed, restart: true)
    }

    func retryAgentStartup(projectID: String) async throws -> StudioProject {
        var lastError: Error?
        clearProjectError(for: projectID)
        logger.notice("\(studioAgentTraceMessage(scope: "app.retry_startup.begin", details: "projectID=\(projectID) attempts=\(studioAgentAutomaticStartupRetryLimit)"), privacy: .public)")

        for attempt in 0..<studioAgentAutomaticStartupRetryLimit {
            do {
                let project = try await refreshProject(projectID: projectID)
                let recoveredProject = try await recoverOnboardingActivationProjectIfNeeded(project)
                logger.notice("\(studioAgentTraceMessage(scope: "app.retry_startup.inspect", details: "attempt=\(attempt + 1) \(studioAgentTraceProjectSnapshot(recoveredProject))"), privacy: .public)")

                if recoveredProject.hasAgentStartupError {
                    synchronizeStartupErrorState(with: recoveredProject)
                    logger.notice("\(studioAgentTraceMessage(scope: "app.retry_startup.return_startup_error", details: "attempt=\(attempt + 1) projectID=\(projectID)"), privacy: .public)")
                    return recoveredProject
                }

                if recoveredProject.hasAgentInteractiveMessage && !recoveredProject.isAgentStartupInProgress {
                    synchronizeStartupErrorState(with: recoveredProject)
                    logger.notice("\(studioAgentTraceMessage(scope: "app.retry_startup.return_existing_result", details: "attempt=\(attempt + 1) projectID=\(projectID)"), privacy: .public)")
                    return recoveredProject
                }

                if recoveredProject.agentStatus == nil || recoveredProject.agentStatus == .idle {
                    logger.notice("\(studioAgentTraceMessage(scope: "app.retry_startup.issue_start", details: "attempt=\(attempt + 1) projectID=\(projectID)"), privacy: .public)")
                    return try await startAgent(
                        projectID: projectID,
                        brief: briefSeed(for: recoveredProject)
                    )
                }

                synchronizeStartupErrorState(with: recoveredProject)
                logger.notice("\(studioAgentTraceMessage(scope: "app.retry_startup.return_in_progress", details: "attempt=\(attempt + 1) projectID=\(projectID)"), privacy: .public)")
                return recoveredProject
            } catch {
                lastError = error
                logger.error("\(studioAgentTraceMessage(scope: "app.retry_startup.error", details: "attempt=\(attempt + 1) projectID=\(projectID) error=\(error.localizedDescription)"), privacy: .public)")
                if attempt + 1 >= studioAgentAutomaticStartupRetryLimit ||
                    !isRetryableStudioStartupError(error) {
                    throw error
                }
                logger.debug(
                    "Retrying Studio Agent startup automatically projectID=\(projectID, privacy: .public) attempt=\(attempt + 2, privacy: .public)"
                )
                clearPendingAgentResponse(for: projectID)
                clearProjectError(for: projectID)
            }
        }

        throw lastError ?? AppModelError.projectNotFound
    }

    func sendAgentMessage(projectID: String, text: String, questionID: String? = nil) async throws -> StudioProject {
        // Optimistically show the user's message immediately
        insertOptimisticUserMessage(projectID: projectID, text: text)
        clearProjectError(for: projectID)
        setPendingAgentResponse(for: projectID, kind: .reply)

        logger.debug("Sending agent message for project \(projectID, privacy: .public)")
        do {
            let response = try await performAuthenticatedRequest { accessToken, apiClient in
                try await apiClient.sendAgentMessage(
                    projectID: projectID,
                    accessToken: accessToken,
                    text: text,
                    questionID: questionID
                )
            }
            upsert(response.project)
            clearPendingAgentResponse(for: projectID)
            return response.project
        } catch {
            clearPendingAgentResponse(for: projectID)
            if shouldIgnoreProjectOperationError(error) {
                clearProjectError(for: projectID)
                throw error
            }
            setProjectError(studioProjectOperationErrorMessage(for: error), for: projectID)
            throw error
        }
    }

    /// Insert a local-only user message so the bubble appears instantly before the API round-trip.
    private func insertOptimisticUserMessage(projectID: String, text: String) {
        guard var project = project(for: projectID) else { return }
        let optimistic = StudioAgentMessage(
            id: "optimistic-\(UUID().uuidString)",
            projectId: projectID,
            restaurantId: project.restaurantId,
            role: .user,
            messageType: .message,
            content: text,
            chips: nil,
            questionId: nil,
            actionId: nil,
            actionLabel: nil,
            metadata: nil
        )
        var messages = project.agentMessages ?? []
        messages.append(optimistic)
        project.agentMessages = messages
        upsert(project)
    }

    func generateProject(projectID: String) async throws -> StudioProject {
        logger.debug("Queueing generation for project \(projectID, privacy: .public)")
        do {
            let response = try await performAuthenticatedRequest { accessToken, apiClient in
                try await apiClient.generateProject(
                    projectID: projectID,
                    accessToken: accessToken
                )
            }
            quota = response.quota?.quota ?? quota
            upsert(response.project)
            clearProjectError(for: projectID)
            if response.project.status == .generating {
                haptics.play(.impact(.soft))
            }
            return response.project
        } catch {
            if shouldIgnoreProjectOperationError(error) {
                clearProjectError(for: projectID)
                throw error
            }
            setProjectError(studioProjectOperationErrorMessage(for: error), for: projectID)
            throw error
        }
    }

    func fetchCaptionSuggestions(projectID: String) async throws -> [String] {
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.fetchCaptionSuggestions(
                projectID: projectID,
                accessToken: accessToken
            )
        }
        if var project = project(for: projectID) {
            project.creativePackage?.captionSuggestions = response.suggestions
            upsert(project)
        }
        return response.suggestions
    }

    func publishProject(projectID: String, channels: [SocialChannel]) async throws -> StudioProject {
        logger.debug("Queueing publish for project \(projectID, privacy: .public)")
        _ = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.publishProject(
                projectID: projectID,
                accessToken: accessToken,
                channels: channels
            )
        }
        let project = try await refreshProject(projectID: projectID)
        if project.status == .publishing {
            haptics.play(.impact(.medium))
        }
        return project
    }

    func refreshSocialConnections() async throws {
        let connections = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.fetchSocialConnections(accessToken: accessToken)
        }
        logger.debug("Refreshed social connection snapshot")
        socialConnections = connections
        if var session {
            session = MobileSession(
                user: session.user,
                restaurant: session.restaurant,
                studio: session.studio,
                channelConnections: connections
            )
            self.session = session
        }
        synchronizeAccountStateChannelConnectionsIfNeeded(connections)
    }

    func connectSocial(channel: SocialChannel, projectID: String? = nil) async throws {
        let configuration = try configurationResult.get()
        socialConnectInFlightChannel = channel
        defer {
            if socialConnectInFlightChannel == channel {
                socialConnectInFlightChannel = nil
            }
        }

        if channel == .facebook {
            let facebookConfiguration = try facebookNativeConfiguration(from: configuration)
            let userAccessToken = try await facebookAuthenticator.authenticate(
                configuration: facebookConfiguration
            )
            try await completeNativeFacebookConnection(
                userAccessToken: userAccessToken,
                projectID: projectID
            )
            return
        }

        let callbackTarget = buildSocialCallbackTarget(for: channel, configuration: configuration)
        logger.debug(
            "Social connect started channel=\(channel.rawValue, privacy: .public) callbackTarget=\(callbackTarget.absoluteString, privacy: .public)"
        )
        let connectURL = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.requestSocialConnectURL(
                channel: channel,
                accessToken: accessToken,
                callbackTarget: callbackTarget.absoluteString
            )
        }
        logger.debug("Starting social connect channel=\(channel.rawValue, privacy: .public)")
        let callbackURL = try await socialCallbackAuthenticator.authenticate(
            url: connectURL,
            callbackScheme: configuration.callbackScheme
        )
        let payload = SocialAuthenticationCallbackPayload(url: callbackURL)

        if let errorCode = payload.errorCode, !errorCode.isEmpty {
            throw AppModelError.socialCallbackFailed(
                socialConnectCallbackErrorMessage(
                    channel: channel,
                    errorCode: errorCode,
                    details: payload.details
                )
            )
        }

        if channel == .facebook,
           payload.social == "facebook_select_page",
           let pendingSessionID = payload.pendingSessionID,
           !pendingSessionID.isEmpty {
            activeSheet = .facebookPageSelection(
                projectID: projectID,
                pendingSessionID: pendingSessionID
            )
            return
        }

        try await refreshSocialConnections()
        if let projectID {
            _ = try await refreshProject(projectID: projectID)
        }
        logger.debug("Social connect finished channel=\(channel.rawValue, privacy: .public)")
        haptics.play(.notification(.success))
    }

    func handleIncomingURL(_ url: URL) -> Bool {
        socialCallbackAuthenticator.handleIncomingURL(url)
            || cloverPOSCallbackAuthenticator.handleIncomingURL(url)
    }

    private func facebookNativeConfiguration(
        from configuration: AppConfiguration
    ) throws -> FacebookNativeConfiguration {
        guard let facebookConfiguration = configuration.facebookNativeConfiguration else {
            throw AppModelError.facebookNativeConfigurationMissing
        }

        return facebookConfiguration
    }

    private func completeNativeFacebookConnection(
        userAccessToken: String,
        projectID: String?
    ) async throws {
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.completeNativeFacebookConnection(
                userAccessToken: userAccessToken,
                accessToken: accessToken
            )
        }

        switch response.status {
        case "connected":
            try await refreshSocialConnections()
            if let projectID {
                _ = try await refreshProject(projectID: projectID)
            }
            logger.debug("Facebook native connect finished")
            haptics.play(.notification(.success))
        case "select_page":
            guard let pendingSessionID = response.pendingSessionId,
                  !pendingSessionID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw AppModelError.invalidFacebookPendingSession
            }

            activeSheet = .facebookPageSelection(
                projectID: projectID,
                pendingSessionID: pendingSessionID
            )
        default:
            throw AppModelError.invalidFacebookNativeConnectStatus
        }
    }

    func fetchPendingFacebookPages(
        pendingSessionID: String
    ) async throws -> FacebookPendingPagesResponse {
        try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.fetchPendingFacebookPages(
                pendingSessionID: pendingSessionID,
                accessToken: accessToken
            )
        }
    }

    func selectFacebookPage(
        pendingSessionID: String,
        pageID: String,
        projectID: String? = nil
    ) async throws {
        _ = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.selectFacebookPage(
                pendingSessionID: pendingSessionID,
                pageID: pageID,
                accessToken: accessToken
            )
        }
        activeSheet = nil
        try await refreshSocialConnections()
        if let projectID {
            _ = try await refreshProject(projectID: projectID)
        }
        haptics.play(.notification(.success))
    }

    func openProjectsHome() {
        selectedTab = .studio
        appendStudioRoute(.projectsHome)
    }

    func openProject(_ project: StudioProject) {
        selectedTab = .studio
        appendStudioRoute(.projectDetail(project.id))
    }

    func beginSourceFlow(for projectID: String, opening initialSheet: AppSheet? = nil) {
        selectedTab = .studio
        appendStudioRoute(.sourcePicker(projectID))
        activeSheet = initialSheet
    }

    func continueToAgent(for projectID: String) {
        selectedTab = .studio
        appendStudioRoute(.agentChat(projectID))
    }

    /// Whether the custom tab bar should be hidden (e.g. in agent chat with its own input bar).
    var shouldHideTabBar: Bool {
        guard let last = studioPath.last else { return false }
        switch last {
        case .agentChat, .sourcePicker: return true
        default: return false
        }
    }

    func continueToGeneration(for projectID: String) {
        guard !shouldKeepOnboardingStudioFlowInline(for: projectID) else { return }
        selectedTab = .studio
        appendStudioRoute(.generationStatus(projectID))
    }

    func continueToDraftReview(for projectID: String) {
        selectedTab = .studio
        appendStudioRoute(.draftReview(projectID))
    }

    func continueToPublish(for projectID: String) {
        selectedTab = .studio
        appendStudioRoute(.publishDestinations(projectID))
    }

    func showPublishResult(for projectID: String) {
        selectedTab = .studio
        appendStudioRoute(.publishResult(projectID))
    }

    func refreshAuthSessionIfNeeded() async {
        guard authState == .signedIn else {
            return
        }

        do {
            _ = try await ensureUsableAccessToken()
            authError = nil
        } catch {
            if authState == .signedOut {
                return
            }

            logger.error("Foreground auth refresh failed without clearing credentials: \(error.localizedDescription, privacy: .public)")
            if isRetryableStudioTransportError(error) {
                authError = nil
                return
            }
            authError = error.localizedDescription
        }
    }

    func persistAppStateIfNeeded() {
        persistSnapshotIfAvailable()
    }

    private func applyProjectIndex(_ response: StudioProjectsResponse) {
        quota = response.quota?.quota ?? quota
        projects = response.projects.sorted(by: Self.projectSort)
        reconcilePendingSourcePreviews(with: projects)
        studioError = nil
        persistSnapshotIfAvailable()
    }

    private func upsert(_ project: StudioProject) {
        var next = projects.filter { $0.id != project.id }
        next.append(project)
        projects = next.sorted(by: Self.projectSort)
        reconcilePendingSourcePreview(with: project)
        synchronizeOnboardingActivationProjectIfNeeded(with: project)
        persistSnapshotIfAvailable()
    }

    private func setPendingAgentResponse(for projectID: String, kind: AgentPendingResponse.Kind) {
        pendingAgentResponses[projectID] = AgentPendingResponse(
            kind: kind,
            phrase: nextPendingPhrase(for: kind)
        )
    }

    private func clearPendingAgentResponse(for projectID: String) {
        pendingAgentResponses.removeValue(forKey: projectID)
    }

    private func setPendingSourcePreview(_ preview: PendingSourcePreview, for projectID: String) {
        pendingSourcePreviews[projectID] = preview
    }

    private func clearPendingSourcePreview(for projectID: String) {
        pendingSourcePreviews.removeValue(forKey: projectID)
    }

    private func setProjectError(_ message: String, for projectID: String) {
        projectErrors[projectID] = message
    }

    private func clearProjectError(for projectID: String) {
        projectErrors.removeValue(forKey: projectID)
    }

    private func synchronizeStartupErrorState(with project: StudioProject) {
        if let startupError = project.agentErrorMessage?
            .trimmingCharacters(in: .whitespacesAndNewlines),
           !startupError.isEmpty {
            setProjectError(startupError, for: project.id)
            return
        }

        if project.isAgentStartupInProgress ||
            project.agentStatus == .idle ||
            project.agentStatus == nil ||
            project.isReadyToGenerate ||
            project.hasAgentInteractiveMessage {
            clearProjectError(for: project.id)
        }
    }

    private func nextPendingPhrase(for kind: AgentPendingResponse.Kind) -> String {
        let phrases = switch kind {
        case .startup:
            AppModel.startupPendingPhrases
        case .reply:
            AppModel.replyPendingPhrases
        }

        let phrase = phrases[pendingPhraseCursor % phrases.count]
        pendingPhraseCursor += 1
        return phrase
    }

    private func appendStudioRoute(_ route: StudioRoute) {
        guard studioPath.last != route else { return }
        studioPath.append(route)
    }

    private func shouldKeepOnboardingStudioFlowInline(for projectID: String) -> Bool {
        guard accessState == .onboardingRequired,
              accountState?.redirectTarget == .onboarding else {
            return false
        }

        let linkedProjectID = accountState?.onboarding.activation.activationStudioProjectId?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return linkedProjectID == projectID
    }

    private func synchronizeOnboardingActivationProjectIfNeeded(with project: StudioProject) {
        guard shouldKeepOnboardingStudioFlowInline(for: project.id),
              let accountState else {
            return
        }

        let onboarding = accountState.onboarding
        let activation = onboarding.activation
        let normalizedSelectedImageURL = activation.selectedImageUrl?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

        let nextVideoStatus: String
        if activation.videoStatus == "skipped" {
            nextVideoStatus = "skipped"
        } else if project.hasPreviewVideo {
            nextVideoStatus = "succeeded"
        } else if project.status == .failed {
            nextVideoStatus = "failed"
        } else {
            nextVideoStatus = "queued"
        }

        let nextCurrentStep: Int
        if onboarding.currentStep >= 5 {
            nextCurrentStep = onboarding.currentStep
        } else if activation.selectionMode == "skip_video" {
            nextCurrentStep = 4
        } else if normalizedSelectedImageURL.isEmpty {
            nextCurrentStep = 2
        } else if nextVideoStatus == "skipped" {
            nextCurrentStep = 4
        } else if nextVideoStatus == "succeeded" {
            nextCurrentStep = activation.videoPreviewAcknowledged == true ? 4 : 3
        } else {
            nextCurrentStep = 3
        }

        guard onboarding.currentStep != nextCurrentStep ||
                activation.videoStatus != nextVideoStatus ||
                activation.activationStudioProjectId != project.id else {
            return
        }

        self.accountState = MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: accountState.channelConnections,
            onboarding: MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: nextCurrentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: activation.merging(
                    ActivationDraft(
                        activationStudioProjectId: project.id,
                        videoStatus: nextVideoStatus,
                        videoSkipReason: nextVideoStatus == "skipped"
                            ? activation.videoSkipReason
                            : nil,
                        videoPreviewAcknowledged: nextVideoStatus == "succeeded"
                            ? activation.videoPreviewAcknowledged
                            : false
                    )
                ),
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        )
        syncOnboardingScreenOverrideToUnlockedScreens()
        persistSnapshotIfAvailable()
    }

    private func shouldIgnoreProjectOperationError(_ error: Error) -> Bool {
        if error is CancellationError {
            return true
        }

        let nsError = error as NSError
        return nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled
    }

    private func updateProjectDraft(
        projectID: String,
        caption: String?,
        channels: [SocialChannel]?,
        title: String?
    ) async throws -> StudioProject {
        let response = try await performAuthenticatedRequest { accessToken, apiClient in
            try await apiClient.updateProject(
                projectID: projectID,
                accessToken: accessToken,
                caption: caption,
                selectedChannels: channels,
                title: title
            )
        }
        upsert(response.project)
        studioError = nil
        return response.project
    }

    private func playRefreshHaptics(previous: StudioProject?, current: StudioProject) {
        guard let previous else {
            return
        }

        if previous.status == .generating && current.status == .ready {
            haptics.play(.generationReady)
            return
        }

        if previous.status == .publishing && current.status == .published {
            switch current.publicationState {
            case .success:
                haptics.play(.publishSuccess)
            case .partialFailure:
                haptics.play(.notification(.warning))
            case .failure:
                haptics.play(.notification(.error))
            case .queued:
                break
            }
            return
        }

        if previous.status != .failed && current.status == .failed {
            haptics.play(.notification(.error))
        }
    }

    private static func projectSort(lhs: StudioProject, rhs: StudioProject) -> Bool {
        let lhsDate = Date.parseSettroTimestamp(lhs.updatedAt) ?? .distantPast
        let rhsDate = Date.parseSettroTimestamp(rhs.updatedAt) ?? .distantPast
        return lhsDate > rhsDate
    }

    private func reconcilePendingSourcePreviews(with projects: [StudioProject]) {
        for project in projects {
            reconcilePendingSourcePreview(with: project)
        }
    }

    private func reconcilePendingSourcePreview(with project: StudioProject) {
        guard project.inputImageUrl != nil else {
            return
        }

        clearPendingSourcePreview(for: project.id)
    }

    private func briefSeed(for project: StudioProject?) -> StudioBriefSeed {
        let answers = project?.creativePackage?.questionAnswers ?? [:]
        return StudioBriefSeed(
            businessObjective: answers["business_objective"] ?? draftBrief.businessObjective,
            tone: answers["tone"] ?? draftBrief.tone,
            audience: answers["audience"] ?? draftBrief.audience,
            platformFocus: answers["platform_focus"] ?? draftBrief.platformFocus,
            additionalNotes: answers["additional_notes"] ?? draftBrief.additionalNotes
        )
    }

    private func buildSocialCallbackTarget(
        for channel: SocialChannel,
        configuration: AppConfiguration
    ) -> URL {
        URL(string: "\(configuration.callbackScheme)://social/\(channel.rawValue)")!
    }

    private func buildBillingCallbackTarget(configuration: AppConfiguration) -> URL {
        URL(string: "\(configuration.callbackScheme)://billing")!
    }

    private func buildPOSCallbackTarget(
        provider: POSProvider,
        configuration: AppConfiguration
    ) -> URL {
        URL(string: "\(configuration.callbackScheme)://pos/\(provider.rawValue)")!
    }

    private func mergingOnboardingWebsiteScanResult(
        accountState: MobileAccountState,
        websiteURL: String,
        activationUpdates: ActivationDraft
    ) -> MobileAccountState {
        let onboarding = accountState.onboarding
        return MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: accountState.channelConnections,
            onboarding: .init(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: websiteURL,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation.merging(activationUpdates),
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations.merging(
                    OperationsDraft(existingWebsiteUrl: websiteURL)
                ),
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        )
    }

    private func mergingOnboardingActivationResult(
        accountState: MobileAccountState,
        preservedOnboarding: MobileAccountState.Onboarding?,
        activationUpdates: ActivationDraft,
        preservedChannelConnections: SocialConnections
    ) -> MobileAccountState {
        let onboarding = accountState.onboarding
        let mergedActivation = onboarding.activation
            .merging(preservedOnboarding?.activation ?? ActivationDraft())
            .merging(activationUpdates)
        let mergedChannelConnections = mergedOnboardingActivationChannelConnections(
            incoming: accountState.channelConnections,
            preserved: preservedChannelConnections,
            activationUpdates: activationUpdates
        )
        let activationCurrentStep = mergedOnboardingActivationCurrentStep(
            currentStep: max(onboarding.currentStep, preservedOnboarding?.currentStep ?? 0),
            activationUpdates: mergedActivation,
            socialConnections: mergedChannelConnections
        )
        let nextCurrentStep = mergedOnboardingActivationMenuPreviewCurrentStep(
            currentStep: activationCurrentStep,
            activationUpdates: mergedActivation
        )

        return MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: mergedChannelConnections,
            onboarding: .init(
                totalSteps: onboarding.totalSteps,
                currentStep: nextCurrentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: mergedActivation,
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        )
    }

    private func mergingOnboardingOperationsResult(
        accountState: MobileAccountState,
        preservedOnboarding: MobileAccountState.Onboarding?,
        operationsUpdates: OperationsDraft
    ) -> MobileAccountState {
        let onboarding = accountState.onboarding
        let mergedOperations = onboarding.operations
            .merging(preservedOnboarding?.operations ?? OperationsDraft())
            .merging(operationsUpdates)
        let mergedPOS = mergedOnboardingOperationsPOS(
            incoming: onboarding.pos,
            preserved: preservedOnboarding?.pos,
            mergedOperations: mergedOperations
        )
        let nextCurrentStep = mergedOnboardingOperationsCurrentStep(
            currentStep: max(onboarding.currentStep, preservedOnboarding?.currentStep ?? 0),
            requiresForwardNumber: onboarding.requiresForwardNumber,
            operations: mergedOperations,
            pos: mergedPOS
        )

        return MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: accountState.channelConnections,
            onboarding: .init(
                totalSteps: onboarding.totalSteps,
                currentStep: nextCurrentStep,
                completed: onboarding.completed,
                websiteUrl: Self.preferredNonEmpty(
                    mergedOperations.existingWebsiteUrl,
                    fallback: onboarding.websiteUrl
                ),
                googlePlaceId: Self.preferredNonEmpty(
                    mergedOperations.googlePlaceId,
                    fallback: onboarding.googlePlaceId
                ),
                primaryForwardNumber: Self.preferredNonEmpty(
                    mergedOperations.primaryForwardNumber,
                    fallback: onboarding.primaryForwardNumber
                ),
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation,
                menu: onboarding.menu,
                pos: mergedPOS,
                operations: mergedOperations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        )
    }

    private func mergedOnboardingActivationChannelConnections(
        incoming: SocialConnections,
        preserved: SocialConnections,
        activationUpdates: ActivationDraft
    ) -> SocialConnections {
        guard activationUpdates.publishStatus == "completed" else {
            return incoming
        }

        return SocialConnections(
            instagram: mergedOnboardingActivationConnection(
                incoming: incoming.instagram,
                preserved: preserved.instagram
            ),
            facebook: mergedOnboardingActivationConnection(
                incoming: incoming.facebook,
                preserved: preserved.facebook
            )
        )
    }

    private func mergedOnboardingActivationConnection(
        incoming: SocialConnection,
        preserved: SocialConnection
    ) -> SocialConnection {
        if incoming.connected || !preserved.connected {
            return incoming
        }

        return preserved
    }

    private func mergedOnboardingActivationCurrentStep(
        currentStep: Int,
        activationUpdates: ActivationDraft,
        socialConnections: SocialConnections
    ) -> Int {
        guard currentStep < 5,
              activationUpdates.publishStatus == "completed",
              socialConnections.connectedChannelIDs.count >= 1 else {
            return currentStep
        }

        return 5
    }

    private func mergedOnboardingActivationMenuPreviewCurrentStep(
        currentStep: Int,
        activationUpdates: ActivationDraft
    ) -> Int {
        if currentStep == 6, activationUpdates.menuPreviewAcknowledged == true {
            return 7
        }

        return currentStep
    }

    private func applyAccountState(_ accountState: MobileAccountState) {
        let reconciledAccountState = reconciledAccountState(accountState)
        self.accountState = reconciledAccountState
        self.socialConnections = reconciledAccountState.channelConnections

        switch reconciledAccountState.redirectTarget {
        case .dashboard:
            accessState = .studioReady
        case .onboarding, .register:
            accessState = .onboardingRequired
            session = nil
            quota = nil
            projects = retainedProjects(forRestaurantID: reconciledAccountState.restaurant.id)
        case .subscribe:
            accessState = .subscriptionRequired
            session = nil
            quota = nil
            projects = retainedProjects(forRestaurantID: reconciledAccountState.restaurant.id)
        }

        if accessState == .onboardingRequired {
            syncOnboardingScreenOverrideToUnlockedScreens()
        } else {
            onboardingScreenOverride = nil
        }

        persistSnapshotIfAvailable()

        logger.debug(
            "Account state applied redirectTarget=\(reconciledAccountState.redirectTarget.rawValue, privacy: .public) accessState=\(String(describing: self.accessState), privacy: .public) restaurantID=\(reconciledAccountState.restaurant.id, privacy: .public) onboardingStep=\(reconciledAccountState.onboarding.currentStep, privacy: .public)"
        )
    }

    private func reconciledAccountState(_ incoming: MobileAccountState) -> MobileAccountState {
        guard let current = accountState,
              current.user.id == incoming.user.id,
              current.restaurant.id == incoming.restaurant.id,
              Self.isOnboardingRoute(current.redirectTarget),
              Self.isOnboardingRoute(incoming.redirectTarget) else {
            return incoming
        }

        let currentOnboarding = current.onboarding
        let incomingOnboarding = incoming.onboarding
        let keepCurrentScalars = incomingOnboarding.currentStep < currentOnboarding.currentStep
        let baseOnboarding = keepCurrentScalars ? currentOnboarding : incomingOnboarding
        let fallbackOnboarding = keepCurrentScalars ? incomingOnboarding : currentOnboarding

        return MobileAccountState(
            user: incoming.user,
            restaurant: incoming.restaurant,
            redirectTarget: keepCurrentScalars ? current.redirectTarget : incoming.redirectTarget,
            channelConnections: incoming.channelConnections,
            onboarding: .init(
                totalSteps: max(currentOnboarding.totalSteps, incomingOnboarding.totalSteps),
                currentStep: max(currentOnboarding.currentStep, incomingOnboarding.currentStep),
                completed: currentOnboarding.completed || incomingOnboarding.completed,
                websiteUrl: Self.preferredNonEmpty(
                    baseOnboarding.websiteUrl,
                    fallback: fallbackOnboarding.websiteUrl
                ),
                googlePlaceId: Self.preferredNonEmpty(
                    baseOnboarding.googlePlaceId,
                    fallback: fallbackOnboarding.googlePlaceId
                ),
                primaryForwardNumber: Self.preferredNonEmpty(
                    baseOnboarding.primaryForwardNumber,
                    fallback: fallbackOnboarding.primaryForwardNumber
                ),
                requiresForwardNumber: keepCurrentScalars
                    ? currentOnboarding.requiresForwardNumber
                    : incomingOnboarding.requiresForwardNumber,
                verificationComplete: currentOnboarding.verificationComplete
                    || incomingOnboarding.verificationComplete,
                activation: currentOnboarding.activation.merging(incomingOnboarding.activation),
                menu: keepCurrentScalars ? currentOnboarding.menu : incomingOnboarding.menu,
                pos: Self.mergedOnboardingPOS(
                    current: currentOnboarding.pos,
                    incoming: incomingOnboarding.pos,
                    keepCurrentScalars: keepCurrentScalars
                ),
                operations: currentOnboarding.operations.merging(incomingOnboarding.operations),
                verification: currentOnboarding.verification.merging(incomingOnboarding.verification),
                website: keepCurrentScalars ? currentOnboarding.website : incomingOnboarding.website,
                branding: keepCurrentScalars ? currentOnboarding.branding : incomingOnboarding.branding
            )
        )
    }

    private var unlockedOnboardingScreens: [OnboardingFlowScreen] {
        availableOnboardingFlowScreens(onboarding: accountState?.onboarding)
    }

    private var displayedOnboardingScreenIndex: Int? {
        unlockedOnboardingScreens.firstIndex(of: displayedOnboardingFlowScreen)
    }

    private func setOnboardingScreenOverride(_ screen: OnboardingFlowScreen?) {
        let currentScreen = resolveOnboardingFlowScreen(onboarding: accountState?.onboarding)
        guard let screen else {
            onboardingScreenOverride = nil
            return
        }
        onboardingScreenOverride = screen == currentScreen ? nil : screen
    }

    private func syncOnboardingScreenOverrideToUnlockedScreens() {
        let currentScreen = resolveOnboardingFlowScreen(onboarding: accountState?.onboarding)
        guard let overrideScreen = onboardingScreenOverride else {
            return
        }
        guard unlockedOnboardingScreens.contains(overrideScreen),
              overrideScreen != currentScreen else {
            onboardingScreenOverride = nil
            return
        }
    }

    private func syncOnboardingNavigationAfterMutation(startingFrom originatingScreen: OnboardingFlowScreen) {
        let currentScreen = resolveOnboardingFlowScreen(onboarding: accountState?.onboarding)
        guard let originIndex = unlockedOnboardingScreens.firstIndex(of: originatingScreen),
              let currentIndex = unlockedOnboardingScreens.firstIndex(of: currentScreen) else {
            onboardingScreenOverride = nil
            return
        }

        guard currentIndex > originIndex else {
            setOnboardingScreenOverride(nil)
            return
        }

        if originatingScreen == .websiteScan {
            let nextIndex = min(originIndex + 1, currentIndex)
            setOnboardingScreenOverride(unlockedOnboardingScreens[nextIndex])
            return
        }

        if currentIndex == originIndex + 1 {
            setOnboardingScreenOverride(unlockedOnboardingScreens[currentIndex])
            return
        }

        setOnboardingScreenOverride(nil)
    }

    private func mergedOnboardingOperationsPOS(
        incoming: MobileAccountState.Onboarding.POS,
        preserved: MobileAccountState.Onboarding.POS?,
        mergedOperations: OperationsDraft
    ) -> MobileAccountState.Onboarding.POS {
        let provider = Self.preferredNonEmpty(
            mergedOperations.orderingSiteType,
            fallback: Self.preferredNonEmpty(incoming.provider, fallback: preserved?.provider)
        )
        let orderingSiteType = Self.preferredNonEmpty(
            mergedOperations.orderingSiteType,
            fallback: Self.preferredNonEmpty(
                incoming.orderingSiteType,
                fallback: preserved?.orderingSiteType
            )
        )

        if incoming.connected {
            return .init(
                connected: true,
                provider: provider,
                orderingSiteType: orderingSiteType,
                installSource: Self.preferredNonEmpty(incoming.installSource, fallback: preserved?.installSource),
                isCloverMarketplace: incoming.isCloverMarketplace || (preserved?.isCloverMarketplace ?? false)
            )
        }

        if let preserved, preserved.connected {
            return .init(
                connected: true,
                provider: provider,
                orderingSiteType: orderingSiteType,
                installSource: Self.preferredNonEmpty(preserved.installSource, fallback: incoming.installSource),
                isCloverMarketplace: preserved.isCloverMarketplace || incoming.isCloverMarketplace
            )
        }

        return .init(
            connected: false,
            provider: provider,
            orderingSiteType: orderingSiteType,
            installSource: Self.preferredNonEmpty(incoming.installSource, fallback: preserved?.installSource),
            isCloverMarketplace: incoming.isCloverMarketplace || (preserved?.isCloverMarketplace ?? false)
        )
    }

    private func mergedOnboardingOperationsCurrentStep(
        currentStep: Int,
        requiresForwardNumber: Bool,
        operations: OperationsDraft,
        pos: MobileAccountState.Onboarding.POS
    ) -> Int {
        guard currentStep < 6 else {
            return currentStep
        }

        let hasPlaceID = Self.preferredNonEmpty(operations.googlePlaceId, fallback: nil) != nil
        let hasForwardNumber = Self.preferredNonEmpty(
            operations.normalizedForwardNumber,
            fallback: operations.primaryForwardNumber
        ) != nil
        let forwardReady = !requiresForwardNumber || hasForwardNumber

        guard hasPlaceID, pos.connected, forwardReady else {
            return currentStep
        }

        return 6
    }

    private static func mergedOnboardingPOS(
        current: MobileAccountState.Onboarding.POS,
        incoming: MobileAccountState.Onboarding.POS,
        keepCurrentScalars: Bool
    ) -> MobileAccountState.Onboarding.POS {
        if incoming.connected {
            return incoming
        }

        if keepCurrentScalars, current.connected {
            return current
        }

        if !keepCurrentScalars {
            return incoming
        }

        return .init(
            connected: false,
            provider: preferredNonEmpty(incoming.provider, fallback: current.provider),
            orderingSiteType: preferredNonEmpty(
                incoming.orderingSiteType,
                fallback: current.orderingSiteType
            ),
            installSource: preferredNonEmpty(incoming.installSource, fallback: current.installSource),
            isCloverMarketplace: current.isCloverMarketplace || incoming.isCloverMarketplace
        )
    }

    private func requireRestaurantID() throws -> String {
        let restaurantID = accountState?.restaurant.id.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        guard !restaurantID.isEmpty else {
            throw AppModelError.restaurantNotFound
        }
        return restaurantID
    }

    private static func nonEmptyFieldKeys<T>(for value: T) -> String {
        Mirror(reflecting: value).children.compactMap { child in
            guard let label = child.label else { return nil }
            let childMirror = Mirror(reflecting: child.value)
            if childMirror.displayStyle == .optional, childMirror.children.isEmpty {
                return nil
            }
            if let stringValue = child.value as? String,
               stringValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return nil
            }
            return label
        }
        .sorted()
        .joined(separator: ",")
    }

    private static func normalizedOnboardingValue(_ value: String?) -> String {
        value?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
    }

    private static func studioRouteProjectID(_ route: StudioRoute) -> String? {
        switch route {
        case .projectsHome:
            return nil
        case .projectDetail(let id),
             .sourcePicker(let id),
             .agentChat(let id),
             .generationStatus(let id),
             .draftReview(let id),
             .publishDestinations(let id),
             .publishResult(let id):
            return id
        }
    }

    private static func historyRouteProjectID(_ route: HistoryRoute) -> String? {
        switch route {
        case .projectDetail(let id):
            return id
        }
    }

    private func requireAPIClient() throws -> any StudioAPI {
        guard let apiClient else {
            throw AppModelError.configurationMissing
        }
        return apiClient
    }

    private func performAuthenticatedRequest<T>(
        _ operation: @MainActor @escaping (String, any StudioAPI) async throws -> T
    ) async throws -> T {
        let apiClient = try requireAPIClient()
        let accessToken = try await ensureUsableAccessToken()

        do {
            return try await operation(accessToken, apiClient)
        } catch let error as APIClientError where error.statusCode == 401 {
            let refreshedAccessToken = try await ensureUsableAccessToken(forceRefresh: true)

            do {
                return try await operation(refreshedAccessToken, apiClient)
            } catch let retryError as APIClientError where retryError.statusCode == 401 {
                performLocalSignOut(authError: AppModelError.notAuthenticated.localizedDescription)
                throw AppModelError.notAuthenticated
            }
        }
    }

    private func ensureUsableAccessToken(forceRefresh: Bool = false) async throws -> String {
        guard let storedCredentials = storedCredentials() else {
            throw AppModelError.notAuthenticated
        }

        switch storedCredentials {
        case .native(let session):
            if !forceRefresh && !session.isAccessTokenExpiringSoon {
                return session.accessToken
            }

            return try await refreshNativeSession(session)
        case .legacy(let accessToken):
            guard let claims = WorkOSAccessTokenClaims(accessToken: accessToken) else {
                if forceRefresh {
                    performLocalSignOut(authError: AppModelError.notAuthenticated.localizedDescription)
                    throw AppModelError.notAuthenticated
                }

                return accessToken
            }

            if !forceRefresh, let expiresAt = claims.expiresAt, expiresAt.timeIntervalSinceNow > 300 {
                return accessToken
            }

            performLocalSignOut(authError: AppModelError.notAuthenticated.localizedDescription)
            throw AppModelError.notAuthenticated
        }
    }

    private func refreshNativeSession(_ session: NativeAuthSession) async throws -> String {
        let apiClient = try requireAPIClient()

        do {
            let response = try await apiClient.refreshNativeSession(refreshToken: session.refreshToken)
            let refreshedSession = NativeAuthSession(
                accessToken: response.accessToken,
                refreshToken: response.refreshToken,
                sessionId: response.sessionId
            )
            try sessionStore.saveSession(refreshedSession)
            return refreshedSession.accessToken
        } catch let error as APIClientError {
            if isRefreshInvalid(error) {
                performLocalSignOut(authError: AppModelError.notAuthenticated.localizedDescription)
                throw AppModelError.notAuthenticated
            }
            throw error
        } catch {
            throw error
        }
    }

    private func storedCredentials() -> StoredCredentials? {
        if let session = sessionStore.loadSession() {
            return .native(session)
        }

        if let legacyAccessToken = sessionStore.loadLegacyAccessToken(), !legacyAccessToken.isEmpty {
            return .legacy(legacyAccessToken)
        }

        return nil
    }

    private func performLocalSignOut(authError: String? = nil) {
        sessionStore.clear()
        appStateStore.clear()
        session = nil
        accountState = nil
        onboardingScreenOverride = nil
        endOnboardingWebsiteScanTransition()
        accessState = .signedOut
        socialConnections = .empty
        quota = nil
        projects = []
        pendingAgentResponses = [:]
        pendingSourcePreviews = [:]
        projectErrors = [:]
        authState = .signedOut
        self.authError = authError
        studioPath = []
        historyPath = []
        settingsPath = []
        activeSheet = nil
        draftBrief = AppModel.defaultDraftBrief
        studioError = nil
    }

    private func restorePersistedAppStateIfAvailable() {
        guard let snapshot = appStateStore.loadSnapshot() else {
            return
        }

        let restoredProjects = snapshot.projects
            .filter { $0.restaurantId == snapshot.accountState.restaurant.id }
            .sorted(by: Self.projectSort)

        authState = .signedIn
        accountState = snapshot.accountState
        socialConnections = snapshot.accountState.channelConnections
        quota = snapshot.quota
        projects = restoredProjects
        accessState = Self.accessState(for: snapshot.accountState.redirectTarget)

        if accessState == .onboardingRequired {
            syncOnboardingScreenOverrideToUnlockedScreens()
        } else {
            onboardingScreenOverride = nil
        }

        logger.debug(
            "Restored persisted app snapshot restaurantID=\(snapshot.accountState.restaurant.id, privacy: .public) redirectTarget=\(snapshot.accountState.redirectTarget.rawValue, privacy: .public) onboardingStep=\(snapshot.accountState.onboarding.currentStep, privacy: .public) projectCount=\(restoredProjects.count, privacy: .public)"
        )
    }

    private func persistSnapshotIfAvailable() {
        guard let accountState, storedCredentials() != nil else {
            return
        }

        do {
            try appStateStore.saveSnapshot(
                PersistedAppStateSnapshot(
                    accountState: accountState,
                    projects: projects,
                    quota: quota
                )
            )
        } catch {
            logger.error("Failed to persist app snapshot: \(error.localizedDescription, privacy: .public)")
        }
    }

    private func retainedProjects(forRestaurantID restaurantID: String) -> [StudioProject] {
        projects
            .filter { $0.restaurantId == restaurantID }
            .sorted(by: Self.projectSort)
    }

    private func synchronizeAccountStateChannelConnectionsIfNeeded(_ connections: SocialConnections) {
        guard let accountState else {
            persistSnapshotIfAvailable()
            return
        }

        guard accountState.channelConnections != connections else {
            persistSnapshotIfAvailable()
            return
        }

        self.accountState = MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: connections,
            onboarding: accountState.onboarding
        )
        persistSnapshotIfAvailable()
    }

    private func beginOnboardingWebsiteScanTransition(websiteURL: String) {
        onboardingWebsiteScanTransition = OnboardingWebsiteScanTransition(websiteURL: websiteURL)
        onboardingWebsiteScanPulseLoop?.stop()
        let pulseLoop = GenerationPulseLoop(player: haptics)
        onboardingWebsiteScanPulseLoop = pulseLoop
        pulseLoop.start()
    }

    private func endOnboardingWebsiteScanTransition() {
        onboardingWebsiteScanPulseLoop?.stop()
        onboardingWebsiteScanPulseLoop = nil
        onboardingWebsiteScanTransition = nil
    }

    private func isRefreshInvalid(_ error: APIClientError) -> Bool {
        guard let statusCode = error.statusCode else {
            return false
        }

        if statusCode == 401 {
            return true
        }

        guard let code = error.code?.lowercased() else {
            return false
        }

        return code == "invalid_grant" || code == "invalid_session" || code == "unauthorized"
    }

    private static func hasStoredCredentials(in sessionStore: any SessionStoring) -> Bool {
        if sessionStore.loadSession() != nil {
            return true
        }

        guard let legacyAccessToken = sessionStore.loadLegacyAccessToken() else {
            return false
        }

        return !legacyAccessToken.isEmpty
    }

    private static func accessState(for redirectTarget: AccountRouteTarget) -> AppAccessState {
        switch redirectTarget {
        case .dashboard:
            return .studioReady
        case .onboarding, .register:
            return .onboardingRequired
        case .subscribe:
            return .subscriptionRequired
        }
    }

    private static func isOnboardingRoute(_ redirectTarget: AccountRouteTarget) -> Bool {
        redirectTarget == .onboarding || redirectTarget == .register
    }

    private static func preferredNonEmpty(_ primary: String?, fallback: String?) -> String? {
        let normalizedPrimary = primary?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let normalizedPrimary, !normalizedPrimary.isEmpty {
            return normalizedPrimary
        }

        let normalizedFallback = fallback?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let normalizedFallback, !normalizedFallback.isEmpty {
            return normalizedFallback
        }

        return nil
    }
}

private enum StoredCredentials {
    case native(NativeAuthSession)
    case legacy(String)
}

private struct BillingCallbackPayload {
    let status: BillingStatus?

    init(url: URL) {
        let billingValue = url.settroQueryItems.first(where: { $0.name == "billing" })?.value
        status = billingValue.flatMap(BillingStatus.init(rawValue:))
    }
}

private struct POSConnectionCallbackPayload {
    let provider: POSProvider?
    let flow: String?

    init(url: URL) {
        let queryItems = url.settroQueryItems
        let providerValue = queryItems.first(where: { $0.name == "provider" })?.value
        provider = providerValue.flatMap(POSProvider.init(rawValue:))
        flow = queryItems.first(where: { $0.name == "flow" })?.value
    }
}

@MainActor
private struct UnavailableWorkOSAuthenticator: WorkOSAuthenticating {
    func authenticate(
        configuration: AppConfiguration,
        intent: AuthIntent
    ) async throws -> NativeAuthSession {
        throw AppModelError.configurationMissing
    }
}

enum AppModelError: LocalizedError {
    case configurationMissing
    case cloverNativeConfigurationMissing
    case facebookNativeConfigurationMissing
    case facebookTrackingAuthorizationRequired
    case invalidFacebookNativeConnectStatus
    case invalidFacebookPendingSession
    case notAuthenticated
    case restaurantNotFound
    case channelNotConnected
    case projectNotFound
    case imageURLMissing
    case websiteURLMissing
    case hostedMenuPreviewUnavailable
    case socialCallbackFailed(String)
    case billingCallbackFailed
    case posCallbackFailed

    var errorDescription: String? {
        switch self {
        case .configurationMissing:
            return "Settro is missing required configuration."
        case .cloverNativeConfigurationMissing:
            return "Add SETTRO_CLOVER_REDIRECT_URL to Info.plist before connecting Clover on iPhone."
        case .facebookNativeConfigurationMissing:
            return "Settro is missing the Facebook iOS configuration required for native connection."
        case .facebookTrackingAuthorizationRequired:
            return "Facebook connection needs iPhone tracking permission. Turn on Allow Tracking for Settro in Settings, then connect Facebook again."
        case .invalidFacebookNativeConnectStatus:
            return "Settro couldn’t finish the Facebook connection."
        case .invalidFacebookPendingSession:
            return "Facebook returned an invalid page selection session. Connect Facebook again."
        case .notAuthenticated:
            return "Sign in again to continue."
        case .restaurantNotFound:
            return "The active restaurant could not be found."
        case .channelNotConnected:
            return "Reconnect the selected social channel before publishing."
        case .projectNotFound:
            return "The selected Studio project could not be found."
        case .imageURLMissing:
            return "Pick a food photo before opening Studio Agent."
        case .websiteURLMissing:
            return "This restaurant does not have a website on file for Studio refresh."
        case .hostedMenuPreviewUnavailable:
            return "We couldn’t prepare the hosted menu preview yet. Try again in a moment."
        case .socialCallbackFailed(let message):
            return message
        case .billingCallbackFailed:
            return "The billing flow did not return to the app with a valid status."
        case .posCallbackFailed:
            return "The POS connection flow did not return a valid provider."
        }
    }
}
