import Foundation
import OSLog

@MainActor
protocol StudioAPI {
    func startNativeAuthorization(
        codeChallenge: String,
        state: String,
        callbackTarget: String,
        traceID: String,
        mode: String,
        restaurantName: String?,
        referralCode: String?,
        loginHint: String?
    ) async throws -> NativeAuthorizationStartResponse
    func exchangeNativeAuthorizationCode(
        code: String,
        codeVerifier: String,
        callbackTarget: String,
        authState: String?
    ) async throws -> NativeTokenExchangeResponse
    func refreshNativeSession(refreshToken: String) async throws -> NativeRefreshResponse
    func logoutNativeSession(accessToken: String) async throws
    func fetchAccountState(accessToken: String) async throws -> MobileAccountState
    func fetchSession(accessToken: String) async throws -> MobileSession
    func updateOnboardingActivation(
        accessToken: String,
        updates: ActivationDraft
    ) async throws
    func uploadOnboardingActivationImage(
        data: Data,
        mimeType: String,
        accessToken: String
    ) async throws -> OnboardingActivationImageUploadResponse
    func updateOnboardingOperations(
        accessToken: String,
        updates: OperationsDraft
    ) async throws
    func updateOnboardingVerification(
        accessToken: String,
        updates: VerificationDraft
    ) async throws
    func saveOnboardingPlaceID(
        restaurantID: String,
        placeID: String,
        clientSuggestedForwardNumber: String?,
        accessToken: String
    ) async throws -> SavePlaceIDResponse
    func searchOnboardingPlaces(
        query: String,
        sessionToken: String,
        locationContext: OnboardingPlaceSearchLocationContext?,
        accessToken: String
    ) async throws -> [OnboardingPlaceSearchSuggestion]
    func startOnboardingActivationProject(
        selectedImageURL: String,
        accessToken: String
    ) async throws -> ActivationProjectStartResponse
    func generateOnboardingWebsite(
        restaurantID: String,
        accessToken: String
    ) async throws -> GenerateWebsiteResponse
    func ensureOnboardingWebsiteSlug(
        restaurantID: String,
        accessToken: String
    ) async throws -> EnsureWebsiteSlugResponse
    func completeOnboarding(
        restaurantID: String,
        accessToken: String
    ) async throws
    func fetchBillingPlans(accessToken: String) async throws -> [MobileBillingPlan]
    func requestBillingCheckoutURL(
        plan: String,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL
    func requestPOSConnectURL(
        provider: POSProvider,
        accessToken: String,
        callbackTarget: String,
        flow: String?,
        returnTo: String?
    ) async throws -> URL
    func startCloverPOSConnection(
        codeChallenge: String,
        accessToken: String,
        flow: String?,
        returnTo: String?
    ) async throws -> CloverPOSStartResponse
    func completeCloverPOSConnection(
        code: String,
        state: String,
        merchantID: String,
        clientID: String?,
        codeVerifier: String,
        accessToken: String
    ) async throws -> CloverPOSCompleteResponse
    func fetchSocialConnections(accessToken: String) async throws -> SocialConnections
    func fetchProjects(accessToken: String) async throws -> StudioProjectsResponse
    func fetchProject(projectID: String, accessToken: String) async throws -> StudioProjectEnvelope
    func createProject(accessToken: String, caption: String?) async throws -> StudioProjectMutationResponse
    func updateProject(
        projectID: String,
        accessToken: String,
        caption: String?,
        selectedChannels: [SocialChannel]?,
        title: String?
    ) async throws -> StudioProjectEnvelope
    func prepareInputUpload(
        projectID: String,
        accessToken: String,
        mimeType: String
    ) async throws -> StudioInputUpload
    func uploadInputImage(
        signedUrl: String,
        data: Data,
        mimeType: String
    ) async throws
    func refreshWebsiteAssets(
        restaurantID: String,
        websiteURL: String,
        purpose: String,
        force: Bool,
        accessToken: String
    ) async throws -> ActivationDraft
    func importWebsiteAsset(
        projectID: String,
        accessToken: String,
        imageUrl: String,
        websiteUrl: String?,
        target: String
    ) async throws
    func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope
    func sendAgentMessage(
        projectID: String,
        accessToken: String,
        text: String,
        questionID: String?
    ) async throws -> StudioProjectEnvelope
    func generateProject(
        projectID: String,
        accessToken: String
    ) async throws -> StudioProjectMutationResponse
    func fetchCaptionSuggestions(
        projectID: String,
        accessToken: String
    ) async throws -> CaptionSuggestionsResponse
    func publishProject(
        projectID: String,
        accessToken: String,
        channels: [SocialChannel]
    ) async throws -> StudioQueueResponse
    func deleteProject(projectID: String, accessToken: String) async throws
    func requestSocialConnectURL(
        channel: SocialChannel,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL
    func completeNativeFacebookConnection(
        userAccessToken: String,
        accessToken: String
    ) async throws -> FacebookNativeCompleteResponse
    func fetchPendingFacebookPages(
        pendingSessionID: String,
        accessToken: String
    ) async throws -> FacebookPendingPagesResponse
    func selectFacebookPage(
        pendingSessionID: String,
        pageID: String,
        accessToken: String
    ) async throws -> FacebookPageSelectionResponse
}

struct WebsiteCrawlPollingPolicy {
    static let minimumDelayMs = 500
    static let maximumDelayMs = 10_000
    static let defaultDelayMs = 1_500

    static func initialDelayMs(_ suggestedDelayMs: Int?) -> Int {
        max(minimumDelayMs, min(suggestedDelayMs ?? defaultDelayMs, maximumDelayMs))
    }

    static func nextWebsiteCrawlPollDelayMs(after currentDelayMs: Int) -> Int {
        min(maximumDelayMs, max(defaultDelayMs, currentDelayMs * 2))
    }

    static func retryDelayMs(for error: APIClientError, currentDelayMs: Int) -> Int? {
        guard error.statusCode == 429 else {
            return nil
        }

        if let retryAfterSeconds = error.retryAfterSeconds {
            return max(minimumDelayMs, retryAfterSeconds * 1000)
        }

        return min(maximumDelayMs, max(defaultDelayMs, currentDelayMs))
    }
}

enum WebsiteCrawlUnlockPolicy {
    static let onboardingMinimumFoodCandidateCount = 6

    static func shouldReturnEarly(
        status: String,
        foodCandidateCount: Int,
        minimumFoodCandidateCount: Int?
    ) -> Bool {
        let threshold = max(0, minimumFoodCandidateCount ?? 0)
        guard threshold > 0 else {
            return false
        }

        let normalizedStatus = status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard normalizedStatus == "running" else {
            return false
        }

        return foodCandidateCount >= threshold
    }
}

@MainActor
struct SettroAPIClient: StudioAPI {
    let configuration: AppConfiguration
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder
    private let logger = Logger(subsystem: "com.settro.SettroStudioMobile", category: "api")

    init(configuration: AppConfiguration) {
        self.configuration = configuration

        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        self.decoder = decoder

        self.encoder = JSONEncoder()
    }

    func startNativeAuthorization(
        codeChallenge: String,
        state: String,
        callbackTarget: String,
        traceID: String,
        mode: String,
        restaurantName: String?,
        referralCode: String?,
        loginHint: String?
    ) async throws -> NativeAuthorizationStartResponse {
        logger.debug("Starting native PKCE authorization traceID=\(traceID, privacy: .public) mode=\(mode, privacy: .public)")
        return try await request(
            path: "/api/mobile/auth/authorize",
            method: "POST",
            accessToken: nil,
            body: NativeAuthorizationStartBody(
                codeChallenge: codeChallenge,
                state: state,
                callbackTarget: callbackTarget,
                traceId: traceID,
                mode: mode,
                restaurantName: restaurantName,
                referralCode: referralCode,
                loginHint: loginHint
            )
        )
    }

    func exchangeNativeAuthorizationCode(
        code: String,
        codeVerifier: String,
        callbackTarget: String,
        authState: String?
    ) async throws -> NativeTokenExchangeResponse {
        logger.debug("Exchanging native authorization code callbackTarget=\(callbackTarget, privacy: .public)")
        return try await request(
            path: "/api/mobile/auth/token",
            method: "POST",
            accessToken: nil,
            body: NativeTokenExchangeBody(
                code: code,
                codeVerifier: codeVerifier,
                callbackTarget: callbackTarget,
                authState: authState
            )
        )
    }

    func refreshNativeSession(refreshToken: String) async throws -> NativeRefreshResponse {
        logger.debug("Refreshing native auth session")
        return try await request(
            path: "/api/mobile/auth/refresh",
            method: "POST",
            accessToken: nil,
            body: NativeRefreshBody(refreshToken: refreshToken)
        )
    }

    func logoutNativeSession(accessToken: String) async throws {
        logger.debug("Revoking native auth session")
        let _: EmptyResponse = try await request(
            path: "/api/mobile/auth/logout",
            method: "POST",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func fetchSession(accessToken: String) async throws -> MobileSession {
        logger.debug("Fetching mobile session")
        return try await request(
            path: "/api/mobile/session",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        logger.debug("Fetching mobile account state")
        return try await request(
            path: "/api/mobile/account-state",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func updateOnboardingActivation(
        accessToken: String,
        updates: ActivationDraft
    ) async throws {
        logger.debug("Updating onboarding activation state")
        let _: EmptyResponse = try await request(
            path: "/api/mobile/onboarding/activation",
            method: "PATCH",
            accessToken: accessToken,
            body: MobileActivationUpdateBody(updates: mobileActivationNetworkDraft(from: updates))
        )
    }

    func updateOnboardingOperations(
        accessToken: String,
        updates: OperationsDraft
    ) async throws {
        logger.debug("Updating onboarding operations")
        let _: EmptyResponse = try await request(
            path: "/api/mobile/onboarding/operations",
            method: "PATCH",
            accessToken: accessToken,
            body: MobileOperationsUpdateBody(updates: updates)
        )
    }

    func updateOnboardingVerification(
        accessToken: String,
        updates: VerificationDraft
    ) async throws {
        logger.debug("Updating onboarding verification")
        let _: EmptyResponse = try await request(
            path: "/api/mobile/onboarding/verification",
            method: "PATCH",
            accessToken: accessToken,
            body: MobileVerificationUpdateBody(updates: updates)
        )
    }

    func saveOnboardingPlaceID(
        restaurantID: String,
        placeID: String,
        clientSuggestedForwardNumber: String?,
        accessToken: String
    ) async throws -> SavePlaceIDResponse {
        logger.debug("Saving onboarding place ID for \(restaurantID, privacy: .public)")
        return try await request(
            path: "/api/onboarding/save-place-id",
            method: "POST",
            accessToken: accessToken,
            body: SavePlaceIDBody(
                restaurantId: restaurantID,
                placeId: placeID,
                clientSuggestedForwardNumber: clientSuggestedForwardNumber
            )
        )
    }

    func searchOnboardingPlaces(
        query: String,
        sessionToken: String,
        locationContext: OnboardingPlaceSearchLocationContext?,
        accessToken: String
    ) async throws -> [OnboardingPlaceSearchSuggestion] {
        logger.debug("Searching onboarding places queryLength=\(query.count, privacy: .public)")
        let accuracyMetersValue = locationContext.flatMap { locationContext in
            locationContext.accuracyMeters.map { String($0) }
        }
        return try await request(
            path: "/api/onboarding/place-search",
            method: "GET",
            accessToken: accessToken,
            queryItems: [
                URLQueryItem(name: "query", value: query),
                URLQueryItem(name: "sessionToken", value: sessionToken),
                URLQueryItem(name: "latitude", value: locationContext.map { String($0.latitude) }),
                URLQueryItem(name: "longitude", value: locationContext.map { String($0.longitude) }),
                URLQueryItem(name: "accuracyMeters", value: accuracyMetersValue),
            ],
            body: Optional<EmptyBody>.none
        )
    }

    func startOnboardingActivationProject(
        selectedImageURL: String,
        accessToken: String
    ) async throws -> ActivationProjectStartResponse {
        logger.debug("Starting onboarding activation project")
        return try await request(
            path: "/api/onboarding/activation-project/start",
            method: "POST",
            accessToken: accessToken,
            body: ActivationProjectStartBody(selectedImageUrl: selectedImageURL)
        )
    }

    func generateOnboardingWebsite(
        restaurantID: String,
        accessToken: String
    ) async throws -> GenerateWebsiteResponse {
        logger.debug("Generating onboarding website for \(restaurantID, privacy: .public)")
        return try await request(
            path: "/api/onboarding/generate-website",
            method: "POST",
            accessToken: accessToken,
            body: GenerateWebsiteBody(restaurantId: restaurantID)
        )
    }

    func ensureOnboardingWebsiteSlug(
        restaurantID: String,
        accessToken: String
    ) async throws -> EnsureWebsiteSlugResponse {
        logger.debug("Ensuring onboarding website slug for \(restaurantID, privacy: .public)")
        return try await request(
            path: "/api/onboarding/generate-slug",
            method: "POST",
            accessToken: accessToken,
            body: GenerateWebsiteBody(restaurantId: restaurantID)
        )
    }

    func completeOnboarding(
        restaurantID: String,
        accessToken: String
    ) async throws {
        logger.debug("Completing onboarding for \(restaurantID, privacy: .public)")
        let _: CompletionResponse = try await request(
            path: "/api/onboarding/complete",
            method: "POST",
            accessToken: accessToken,
            body: CompleteOnboardingBody(restaurantId: restaurantID)
        )
    }

    func uploadOnboardingActivationImage(
        data: Data,
        mimeType: String,
        accessToken: String
    ) async throws -> OnboardingActivationImageUploadResponse {
        let url = configuration.apiBaseURL.appending(path: "/api/mobile/onboarding/activation/image")
        let requestID = UUID().uuidString.lowercased()
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = data
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(mimeType, forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue(requestID, forHTTPHeaderField: "X-Settro-Request-ID")

        logger.debug(
            "Onboarding activation image upload start requestID=\(requestID, privacy: .public) bytes=\(data.count, privacy: .public) mimeType=\(mimeType, privacy: .public)"
        )

        let responseData: Data
        let response: URLResponse
        do {
            (responseData, response) = try await URLSession.shared.data(for: request)
        } catch let error as URLError {
            logger.error(
                "Onboarding activation image upload transport failed requestID=\(requestID, privacy: .public) urlHost=\(url.host() ?? "unknown", privacy: .public) domain=\((error as NSError).domain, privacy: .public) code=\((error as NSError).code, privacy: .public)"
            )
            throw error
        } catch {
            let nsError = error as NSError
            logger.error(
                "Onboarding activation image upload transport failed requestID=\(requestID, privacy: .public) urlHost=\(url.host() ?? "unknown", privacy: .public) domain=\(nsError.domain, privacy: .public) code=\(nsError.code, privacy: .public)"
            )
            throw error
        }

        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIClientError.invalidResponse
        }

        guard (200..<300).contains(httpResponse.statusCode) else {
            let payload = try? decoder.decode(APIErrorPayload.self, from: responseData)
            throw APIClientError.server(
                statusCode: httpResponse.statusCode,
                code: payload?.code ?? "onboarding_activation_image_upload_failed",
                message: payload?.error ?? "Activation image upload failed."
            )
        }

        return try decoder.decode(OnboardingActivationImageUploadResponse.self, from: responseData)
    }

    func fetchBillingPlans(accessToken: String) async throws -> [MobileBillingPlan] {
        logger.debug("Fetching billing plans")
        let response: MobileBillingPlansResponse = try await request(
            path: "/api/mobile/billing/plans",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
        return response.plans
    }

    func requestBillingCheckoutURL(
        plan: String,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL {
        logger.debug("Requesting billing checkout URL")
        let response: BillingCheckoutSessionResponse = try await request(
            path: "/api/billing/checkout",
            method: "POST",
            accessToken: accessToken,
            body: BillingCheckoutBody(plan: plan, callbackTarget: callbackTarget)
        )
        guard let url = URL(string: response.url) else {
            throw APIClientError.server(
                statusCode: 0,
                code: "invalid_checkout_url",
                message: "The server returned an invalid billing checkout URL."
            )
        }
        return url
    }

    func requestPOSConnectURL(
        provider: POSProvider,
        accessToken: String,
        callbackTarget: String,
        flow: String?,
        returnTo: String?
    ) async throws -> URL {
        logger.debug("Requesting POS connect URL provider=\(provider.rawValue, privacy: .public)")
        let response: BillingCheckoutSessionResponse = try await request(
            path: "/api/mobile/pos/connect-url",
            method: "POST",
            accessToken: accessToken,
            body: POSConnectBody(
                provider: provider.rawValue,
                callbackTarget: callbackTarget,
                flow: flow,
                returnTo: returnTo
            )
        )
        guard let url = URL(string: response.url) else {
            throw APIClientError.server(
                statusCode: 0,
                code: "invalid_pos_connect_url",
                message: "The server returned an invalid POS connection URL."
            )
        }
        return url
    }

    func startCloverPOSConnection(
        codeChallenge: String,
        accessToken: String,
        flow: String?,
        returnTo: String?
    ) async throws -> CloverPOSStartResponse {
        logger.debug("Requesting native Clover POS authorization start")
        return try await request(
            path: "/api/mobile/pos/clover/start",
            method: "POST",
            accessToken: accessToken,
            body: CloverPOSStartBody(
                provider: POSProvider.clover.rawValue,
                codeChallenge: codeChallenge,
                flow: flow,
                returnTo: returnTo
            )
        )
    }

    func completeCloverPOSConnection(
        code: String,
        state: String,
        merchantID: String,
        clientID: String?,
        codeVerifier: String,
        accessToken: String
    ) async throws -> CloverPOSCompleteResponse {
        logger.debug("Completing native Clover POS authorization")
        return try await request(
            path: "/api/mobile/pos/clover/complete",
            method: "POST",
            accessToken: accessToken,
            body: CloverPOSCompleteBody(
                code: code,
                state: state,
                merchantId: merchantID,
                clientId: clientID,
                codeVerifier: codeVerifier
            )
        )
    }

    func fetchSocialConnections(accessToken: String) async throws -> SocialConnections {
        logger.debug("Fetching social connections")
        return try await request(
            path: "/api/social/connections",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func fetchProjects(accessToken: String) async throws -> StudioProjectsResponse {
        logger.debug("Fetching studio projects")
        return try await request(
            path: "/api/studio/projects",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func fetchProject(projectID: String, accessToken: String) async throws -> StudioProjectEnvelope {
        logger.debug("Fetching studio project \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func createProject(accessToken: String, caption: String?) async throws -> StudioProjectMutationResponse {
        logger.debug("Creating studio project")
        return try await request(
            path: "/api/studio/projects",
            method: "POST",
            accessToken: accessToken,
            body: StudioProjectCreateBody(caption: caption)
        )
    }

    func updateProject(
        projectID: String,
        accessToken: String,
        caption: String?,
        selectedChannels: [SocialChannel]?,
        title: String?
    ) async throws -> StudioProjectEnvelope {
        logger.debug("Updating studio project \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)",
            method: "PATCH",
            accessToken: accessToken,
            body: StudioProjectUpdateBody(
                caption: caption,
                selectedChannels: selectedChannels,
                title: title
            )
        )
    }

    func prepareInputUpload(
        projectID: String,
        accessToken: String,
        mimeType: String
    ) async throws -> StudioInputUpload {
        logger.debug("Preparing input upload for \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)/input-upload-url",
            method: "POST",
            accessToken: accessToken,
            body: StudioInputUploadBody(mimeType: mimeType)
        )
    }

    func uploadInputImage(
        signedUrl: String,
        data: Data,
        mimeType: String
    ) async throws {
        guard let url = URL(string: signedUrl) else {
            throw APIClientError.invalidSignedUrl
        }

        logger.debug("Uploading binary media to signed URL")
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.httpBody = data
        request.setValue(mimeType, forHTTPHeaderField: "Content-Type")
        request.setValue("true", forHTTPHeaderField: "x-upsert")

        let (_, response) = try await URLSession.shared.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIClientError.invalidResponse
        }

        guard (200..<300).contains(httpResponse.statusCode) else {
            throw APIClientError.server(
                statusCode: httpResponse.statusCode,
                code: "signed_upload_failed",
                message: "Image upload failed."
            )
        }
    }

    func importWebsiteAsset(
        projectID: String,
        accessToken: String,
        imageUrl: String,
        websiteUrl: String?,
        target: String
    ) async throws {
        logger.debug("Importing website asset for \(projectID, privacy: .public)")
        let _: StudioImportWebsiteResponse = try await request(
            path: "/api/studio/projects/\(projectID)/website-import",
            method: "POST",
            accessToken: accessToken,
            body: StudioWebsiteImportBody(
                imageUrl: imageUrl,
                websiteUrl: websiteUrl,
                target: target
            )
        )
    }

    func refreshWebsiteAssets(
        restaurantID: String,
        websiteURL: String,
        purpose: String,
        force: Bool,
        accessToken: String
    ) async throws -> ActivationDraft {
        logger.debug("Refreshing website asset inventory for \(restaurantID, privacy: .public)")
        let started: WebsiteCrawlStartResponse = try await request(
            path: "/api/onboarding/website-crawl/start",
            method: "POST",
            accessToken: accessToken,
            body: WebsiteCrawlStartBody(
                restaurantId: restaurantID,
                websiteUrl: websiteURL,
                purpose: purpose,
                force: force
            )
        )

        let completed = try await waitForWebsiteCrawl(
            jobID: started.jobId,
            initialPollAfterMs: started.pollAfterMs,
            minimumFoodCandidateCount: WebsiteCrawlUnlockPolicy.onboardingMinimumFoodCandidateCount,
            accessToken: accessToken
        )
        return completed.activationDraft
    }

    func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool = false
    ) async throws -> StudioProjectEnvelope {
        logger.debug("Starting agent for \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)/agent/start",
            method: "POST",
            accessToken: accessToken,
            body: StartAgentBody(
                businessObjective: brief.businessObjective,
                tone: brief.tone,
                audience: brief.audience,
                platformFocus: brief.platformFocus,
                additionalNotes: brief.additionalNotes,
                restart: restart
            )
        )
    }

    func sendAgentMessage(
        projectID: String,
        accessToken: String,
        text: String,
        questionID: String?
    ) async throws -> StudioProjectEnvelope {
        logger.debug("Sending agent message for \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)/agent/message",
            method: "POST",
            accessToken: accessToken,
            body: SendAgentMessageBody(
                text: text,
                questionId: questionID
            )
        )
    }

    func generateProject(
        projectID: String,
        accessToken: String
    ) async throws -> StudioProjectMutationResponse {
        logger.debug("Queueing generation for \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)/agent/generate",
            method: "POST",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func fetchCaptionSuggestions(
        projectID: String,
        accessToken: String
    ) async throws -> CaptionSuggestionsResponse {
        logger.debug("Fetching caption suggestions for \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)/caption-suggestions",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func publishProject(
        projectID: String,
        accessToken: String,
        channels: [SocialChannel]
    ) async throws -> StudioQueueResponse {
        logger.debug("Queueing publish for \(projectID, privacy: .public)")
        return try await request(
            path: "/api/studio/projects/\(projectID)/publish",
            method: "POST",
            accessToken: accessToken,
            body: PublishProjectBody(channels: channels)
        )
    }

    func deleteProject(projectID: String, accessToken: String) async throws {
        logger.debug("Deleting project \(projectID, privacy: .public)")
        let _: EmptyResponse = try await request(
            path: "/api/studio/projects/\(projectID)",
            method: "DELETE",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func requestSocialConnectURL(
        channel: SocialChannel,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL {
        let path = switch channel {
        case .instagram:
            "/api/social/instagram/connect"
        case .facebook:
            "/api/social/facebook/connect"
        }

        logger.debug("Requesting social connect URL channel=\(channel.rawValue, privacy: .public)")
        let response: SocialConnectStartResponse = try await request(
            path: path,
            method: "POST",
            accessToken: accessToken,
            body: SocialConnectBody(
                returnTo: "/settings?tab=social",
                callbackTarget: callbackTarget
            )
        )

        guard let url = URL(string: response.url) else {
            throw APIClientError.server(
                statusCode: 0,
                code: "invalid_connect_url",
                message: "The server returned an invalid social connection URL."
            )
        }

        return url
    }

    func completeNativeFacebookConnection(
        userAccessToken: String,
        accessToken: String
    ) async throws -> FacebookNativeCompleteResponse {
        logger.debug("Completing native Facebook connect")
        return try await request(
            path: "/api/social/facebook/native/complete",
            method: "POST",
            accessToken: accessToken,
            body: FacebookNativeCompleteBody(
                userAccessToken: userAccessToken
            )
        )
    }

    func fetchPendingFacebookPages(
        pendingSessionID: String,
        accessToken: String
    ) async throws -> FacebookPendingPagesResponse {
        logger.debug("Fetching pending Facebook pages session=\(pendingSessionID, privacy: .public)")
        return try await request(
            path: "/api/social/facebook/pending/\(pendingSessionID)",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    func selectFacebookPage(
        pendingSessionID: String,
        pageID: String,
        accessToken: String
    ) async throws -> FacebookPageSelectionResponse {
        logger.debug("Selecting Facebook page session=\(pendingSessionID, privacy: .public)")
        return try await request(
            path: "/api/social/facebook/select-page",
            method: "POST",
            accessToken: accessToken,
            body: FacebookPageSelectionBody(
                pageId: pageID,
                pendingSessionId: pendingSessionID
            )
        )
    }

    private func fetchWebsiteCrawlStatus(
        jobID: String,
        accessToken: String
    ) async throws -> WebsiteCrawlStatusResponse {
        try await request(
            path: "/api/onboarding/website-crawl/status/\(jobID)",
            method: "GET",
            accessToken: accessToken,
            body: Optional<EmptyBody>.none
        )
    }

    private func waitForWebsiteCrawl(
        jobID: String,
        initialPollAfterMs: Int?,
        minimumFoodCandidateCount: Int? = nil,
        accessToken: String
    ) async throws -> WebsiteCrawlStatusResponse {
        let terminalStatuses = Set(["succeeded", "failed", "cancelled", "timed_out"])
        let startedAt = Date()
        let timeoutSeconds: TimeInterval = 120
        var pollDelayMs = WebsiteCrawlPollingPolicy.initialDelayMs(initialPollAfterMs)

        while true {
            if Date().timeIntervalSince(startedAt) >= timeoutSeconds {
                throw APIClientError.server(
                    statusCode: 408,
                    code: "website_crawl_timeout",
                    message: "Website crawl timed out."
                )
            }

            try await Task.sleep(for: .milliseconds(pollDelayMs))

            let status: WebsiteCrawlStatusResponse
            do {
                status = try await fetchWebsiteCrawlStatus(
                    jobID: jobID,
                    accessToken: accessToken
                )
            } catch let error as APIClientError {
                if let retryDelayMs = WebsiteCrawlPollingPolicy.retryDelayMs(
                    for: error,
                    currentDelayMs: pollDelayMs
                ) {
                    pollDelayMs = retryDelayMs
                    continue
                }
                throw error
            }
            let normalizedStatus = status.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

            if WebsiteCrawlUnlockPolicy.shouldReturnEarly(
                status: normalizedStatus,
                foodCandidateCount: status.resolvedFoodImageCandidateCount,
                minimumFoodCandidateCount: minimumFoodCandidateCount
            ) {
                return status
            }

            if terminalStatuses.contains(normalizedStatus) {
                if normalizedStatus == "succeeded" {
                    return status
                }

                throw APIClientError.server(
                    statusCode: 409,
                    code: status.errorCode ?? normalizedStatus,
                    message: status.errorMessage ?? "Website crawl failed."
                )
            }

            pollDelayMs = WebsiteCrawlPollingPolicy.nextWebsiteCrawlPollDelayMs(
                after: pollDelayMs
            )
        }
    }

    private func request<Response: Decodable, Body: Encodable>(
        path: String,
        method: String,
        accessToken: String?,
        queryItems: [URLQueryItem]? = nil,
        body: Body?
    ) async throws -> Response {
        let baseURL = configuration.apiBaseURL.appending(path: path)
        var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false)
        if let queryItems, !queryItems.isEmpty {
            components?.queryItems = queryItems
        }

        guard let url = components?.url else {
            throw APIClientError.invalidResponse
        }
        let requestID = UUID().uuidString.lowercased()
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(requestID, forHTTPHeaderField: "X-Settro-Request-ID")

        if let accessToken, !accessToken.isEmpty {
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }

        if let body {
            request.httpBody = try encoder.encode(body)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        logger.debug(
            "API request start requestID=\(requestID, privacy: .public) path=\(path, privacy: .public) method=\(method, privacy: .public) hasAuthorization=\(accessToken != nil, privacy: .public)"
        )

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch let error as URLError {
            logger.error(
                "API transport failed requestID=\(requestID, privacy: .public) path=\(path, privacy: .public) method=\(method, privacy: .public) urlHost=\(url.host() ?? "unknown", privacy: .public) domain=\((error as NSError).domain, privacy: .public) code=\((error as NSError).code, privacy: .public)"
            )
            throw error
        } catch {
            let nsError = error as NSError
            logger.error(
                "API transport failed requestID=\(requestID, privacy: .public) path=\(path, privacy: .public) method=\(method, privacy: .public) urlHost=\(url.host() ?? "unknown", privacy: .public) domain=\(nsError.domain, privacy: .public) code=\(nsError.code, privacy: .public)"
            )
            throw error
        }

        guard let httpResponse = response as? HTTPURLResponse else {
            logger.error(
                "API request failed requestID=\(requestID, privacy: .public) path=\(path, privacy: .public) method=\(method, privacy: .public) reason=invalid_http_response"
            )
            throw APIClientError.invalidResponse
        }

        guard (200..<300).contains(httpResponse.statusCode) else {
            let apiError = try? decoder.decode(APIErrorPayload.self, from: data)
            let code = apiError?.code ?? "request_failed"
            let retryAfterSeconds = apiError?.retryAfter ?? parseRetryAfterSeconds(httpResponse)
            logger.error(
                "API request failed requestID=\(requestID, privacy: .public) path=\(path, privacy: .public) method=\(method, privacy: .public) status=\(httpResponse.statusCode, privacy: .public) code=\(code, privacy: .public) message=\(apiError?.error ?? "Request failed.", privacy: .public)"
            )
            throw APIClientError.server(
                statusCode: httpResponse.statusCode,
                code: code,
                message: apiError?.error ?? "Request failed.",
                retryAfterSeconds: retryAfterSeconds
            )
        }

        logger.debug(
            "API request succeeded requestID=\(requestID, privacy: .public) path=\(path, privacy: .public) method=\(method, privacy: .public) status=\(httpResponse.statusCode, privacy: .public)"
        )

        if Response.self == EmptyResponse.self {
            return EmptyResponse() as! Response
        }

        do {
            return try decoder.decode(Response.self, from: data)
        } catch {
            logger.error(
                "API decode failed requestID=\(requestID, privacy: .public) path=\(path, privacy: .public) method=\(method, privacy: .public) status=\(httpResponse.statusCode, privacy: .public) payloadBytes=\(data.count, privacy: .public)"
            )
            throw APIClientError.decoding(error)
        }
    }
}

@MainActor
class MockStudioAPI: StudioAPI {
    private var session: MobileSession
    private var projects: [StudioProject]
    private(set) var accountState: MobileAccountState
    private var generationPolls: [String: Int] = [:]
    private var publishPolls: [String: Int] = [:]
    private let pendingFacebookSessionID = "pending_facebook_session"
    private let pendingFacebookPages = [
        FacebookPendingPage(id: "page_1", name: "Harbor Hearth Dining Room"),
        FacebookPendingPage(id: "page_2", name: "Harbor Hearth Events"),
    ]
    private(set) var lastScannedRestaurantID: String?
    private(set) var lastScannedWebsiteURL: String?
    private(set) var lastSavedPlaceID: String?
    private(set) var lastSuggestedForwardNumber: String?
    private(set) var lastPlaceSearchQuery: String?
    private(set) var lastPlaceSearchSessionToken: String?
    private(set) var lastPlaceSearchLocationContext: OnboardingPlaceSearchLocationContext?
    private(set) var lastStartedActivationImageURL: String?
    private(set) var lastGeneratedWebsiteRestaurantID: String?
    private(set) var lastEnsuredWebsiteSlugRestaurantID: String?
    private(set) var lastCompletedOnboardingRestaurantID: String?
    private(set) var lastOnboardingActivationUploadMimeType: String?
    private(set) var lastOnboardingActivationUploadByteCount: Int?
    private(set) var requestPOSConnectURLCallCount = 0
    private(set) var startCloverPOSConnectionCallCount = 0
    private(set) var completeCloverPOSConnectionCallCount = 0
    private(set) var lastCloverCodeChallenge: String?
    private(set) var lastCloverCodeVerifier: String?
    private(set) var lastCloverCompleteCode: String?
    private(set) var lastCloverCompleteState: String?
    private(set) var lastCloverCompleteMerchantID: String?
    private(set) var lastCloverCompleteClientID: String?
    var placeSearchSuggestions: [OnboardingPlaceSearchSuggestion]

    init(
        session: MobileSession = PreviewFixtures.session,
        projects: [StudioProject] = PreviewFixtures.projects,
        accountState: MobileAccountState? = nil,
        placeSearchSuggestions: [OnboardingPlaceSearchSuggestion] = [
            .init(
                placeId: "ChIJharborhearth",
                primaryText: "Harbor Hearth",
                secondaryText: "123 Main St, Rochester, NY"
            ),
            .init(
                placeId: "ChIJharborhearthcafe",
                primaryText: "Harbor Hearth Cafe",
                secondaryText: "20 State St, Rochester, NY"
            ),
        ]
    ) {
        self.session = session
        self.projects = projects
        self.accountState = accountState ?? Self.defaultAccountState(session: session)
        self.placeSearchSuggestions = placeSearchSuggestions
    }

    private static func defaultAccountState(session: MobileSession) -> MobileAccountState {
        MobileAccountState(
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
            redirectTarget: .dashboard,
            channelConnections: session.channelConnections,
            onboarding: .init(
                totalSteps: 8,
                currentStep: 8,
                completed: true,
                websiteUrl: "https://harborhearth.example.com",
                googlePlaceId: "google-place-id",
                primaryForwardNumber: "+15555550101",
                requiresForwardNumber: true,
                verificationComplete: true,
                activation: ActivationDraft(
                    foodImageCandidates: [],
                    fallbackImageCandidates: [],
                    imageScanSummary: [:],
                    selectedImageUrl: nil,
                    selectionMode: nil,
                    activationStudioProjectId: nil,
                    videoStatus: nil,
                    videoSkipReason: nil,
                    videoPreviewAcknowledged: false,
                    publishStatus: nil,
                    publishTargets: nil,
                    publishCompletedChannels: nil,
                    publishFailedChannels: nil,
                    publishSkipReason: nil,
                    menuPreviewAcknowledged: true,
                    finishSetupConfirmed: true
                ),
                menu: .init(
                    status: "completed",
                    itemCount: 10,
                    categoryCount: 3,
                    error: nil,
                    startedAt: nil,
                    lastSyncedAt: "2026-04-07T12:00:00Z",
                    websiteSlug: "harbor-hearth",
                    unsupported: false
                ),
                pos: .init(
                    connected: true,
                    provider: "square",
                    orderingSiteType: "square",
                    installSource: nil,
                    isCloverMarketplace: false
                ),
                operations: .init(
                    existingWebsiteUrl: "https://harborhearth.example.com",
                    googlePlaceId: "google-place-id",
                    primaryForwardNumber: "+15555550101",
                    normalizedForwardNumber: "+15555550101",
                    orderingSiteType: "square"
                ),
                verification: .init(
                    legalBusinessName: "Harbor Hearth LLC",
                    dbaName: "Harbor Hearth",
                    ein: "12-3456789",
                    businessType: "restaurant",
                    companyType: "private",
                    stockExchange: nil,
                    stockTicker: nil,
                    repFirstName: "Morgan",
                    repLastName: "Stone",
                    repEmail: "morgan@example.com",
                    repPhone: "5555550101",
                    repJobTitle: "Owner",
                    repJobPosition: "owner",
                    streetAddress: "123 Main St",
                    streetAddress2: nil,
                    city: "Rochester",
                    state: "NY",
                    zipCode: "14604"
                ),
                website: .init(slug: "harbor-hearth", generatedAt: "2026-04-07T12:00:00Z"),
                branding: .init(
                    scrapedBrandData: [:],
                    brandLogoPath: nil,
                    brandLogoSourceUrl: nil,
                    brandLogoStatus: "ready",
                    brandLogoError: nil
                )
            )
        )
    }

    func startNativeAuthorization(
        codeChallenge: String,
        state: String,
        callbackTarget: String,
        traceID: String,
        mode: String,
        restaurantName: String?,
        referralCode: String?,
        loginHint: String?
    ) async throws -> NativeAuthorizationStartResponse {
        var components = URLComponents()
        components.scheme = "https"
        components.host = "mock.settro.local"
        components.path = "/user_management/authorize"
        components.queryItems = [
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "redirect_uri", value: callbackTarget),
            URLQueryItem(name: "code_challenge", value: codeChallenge),
            URLQueryItem(name: "trace_id", value: traceID),
        ]

        return NativeAuthorizationStartResponse(url: components.url!)
    }

    func exchangeNativeAuthorizationCode(
        code: String,
        codeVerifier: String,
        callbackTarget: String,
        authState: String?
    ) async throws -> NativeTokenExchangeResponse {
        NativeTokenExchangeResponse(
            accessToken: "mock-access-token",
            refreshToken: "mock-refresh-token",
            sessionId: "mock-session-id"
        )
    }

    func refreshNativeSession(refreshToken: String) async throws -> NativeRefreshResponse {
        NativeRefreshResponse(
            accessToken: "mock-access-token",
            refreshToken: refreshToken,
            sessionId: "mock-session-id"
        )
    }

    func logoutNativeSession(accessToken: String) async throws {}

    func fetchAccountState(accessToken: String) async throws -> MobileAccountState {
        synchronizeOnboardingActivationProject()
        return accountState
    }

    func fetchSession(accessToken: String) async throws -> MobileSession {
        session
    }

    func updateOnboardingActivation(
        accessToken: String,
        updates: ActivationDraft
    ) async throws {
        updateOnboardingState { onboarding in
            MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation.merging(updates),
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }
    }

    func updateOnboardingOperations(
        accessToken: String,
        updates: OperationsDraft
    ) async throws {
        updateOnboardingState { onboarding in
            let mergedOperations = onboarding.operations.merging(updates)
            return MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: mergedOperations.existingWebsiteUrl ?? onboarding.websiteUrl,
                googlePlaceId: mergedOperations.googlePlaceId ?? onboarding.googlePlaceId,
                primaryForwardNumber: mergedOperations.primaryForwardNumber ?? onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation,
                menu: onboarding.menu,
                pos: MobileAccountState.Onboarding.POS(
                    connected: onboarding.pos.connected,
                    provider: mergedOperations.orderingSiteType ?? onboarding.pos.provider,
                    orderingSiteType: mergedOperations.orderingSiteType ?? onboarding.pos.orderingSiteType,
                    installSource: onboarding.pos.installSource,
                    isCloverMarketplace: onboarding.pos.isCloverMarketplace
                ),
                operations: mergedOperations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }
    }

    func updateOnboardingVerification(
        accessToken: String,
        updates: VerificationDraft
    ) async throws {
        updateOnboardingState { onboarding in
            let mergedVerification = onboarding.verification.merging(updates)
            return MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: isVerificationMockComplete(mergedVerification),
                activation: onboarding.activation,
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: mergedVerification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }
    }

    func saveOnboardingPlaceID(
        restaurantID: String,
        placeID: String,
        clientSuggestedForwardNumber: String?,
        accessToken: String
    ) async throws -> SavePlaceIDResponse {
        lastSavedPlaceID = placeID
        lastSuggestedForwardNumber = clientSuggestedForwardNumber
        updateOnboardingState { onboarding in
            let mergedOperations = onboarding.operations.merging(
                OperationsDraft(
                    googlePlaceId: placeID,
                    primaryForwardNumber: clientSuggestedForwardNumber,
                    normalizedForwardNumber: clientSuggestedForwardNumber
                )
            )
            return MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: placeID,
                primaryForwardNumber: clientSuggestedForwardNumber ?? onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation,
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: mergedOperations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }
        return SavePlaceIDResponse(
            success: true,
            suggestedForwardNumber: clientSuggestedForwardNumber,
            forwardNumberSource: clientSuggestedForwardNumber == nil ? nil : "places_client",
            persistedForwardNumber: clientSuggestedForwardNumber != nil
        )
    }

    func searchOnboardingPlaces(
        query: String,
        sessionToken: String,
        locationContext: OnboardingPlaceSearchLocationContext?,
        accessToken: String
    ) async throws -> [OnboardingPlaceSearchSuggestion] {
        lastPlaceSearchQuery = query
        lastPlaceSearchSessionToken = sessionToken
        lastPlaceSearchLocationContext = locationContext

        let normalizedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard normalizedQuery.count >= 3 else {
            return []
        }

        return placeSearchSuggestions
            .filter { suggestion in
                let haystack = "\(suggestion.primaryText) \(suggestion.secondaryText)".lowercased()
                return haystack.contains(normalizedQuery)
            }
            .prefix(5)
            .map { $0 }
    }

    func startOnboardingActivationProject(
        selectedImageURL: String,
        accessToken: String
    ) async throws -> ActivationProjectStartResponse {
        lastStartedActivationImageURL = selectedImageURL
        let activation = accountState.onboarding.activation
        let linkedProjectID =
            activation.activationStudioProjectId?.trimmingCharacters(in: .whitespacesAndNewlines)
        let projectID = linkedProjectID?.isEmpty == false
            ? linkedProjectID!
            : UUID().uuidString.lowercased()
        let project = activationProject(
            projectID: projectID,
            selectedImageURL: selectedImageURL,
            selectionMode: activation.selectionMode
        )
        save(project)

        updateOnboardingState { onboarding in
            MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: max(3, min(onboarding.currentStep, 4)),
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation.merging(
                    ActivationDraft(
                        selectedImageUrl: selectedImageURL,
                        activationStudioProjectId: projectID,
                        videoStatus: "queued",
                        videoSkipReason: nil,
                        videoPreviewAcknowledged: false
                    )
                ),
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }
        return ActivationProjectStartResponse(projectId: projectID, status: "queued")
    }

    func generateOnboardingWebsite(
        restaurantID: String,
        accessToken: String
    ) async throws -> GenerateWebsiteResponse {
        lastGeneratedWebsiteRestaurantID = restaurantID
        updateOnboardingState { onboarding in
            MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation,
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: .init(slug: "harbor-hearth", generatedAt: isoNow()),
                branding: onboarding.branding
            )
        }
        return GenerateWebsiteResponse(slug: "harbor-hearth")
    }

    func ensureOnboardingWebsiteSlug(
        restaurantID: String,
        accessToken: String
    ) async throws -> EnsureWebsiteSlugResponse {
        lastEnsuredWebsiteSlugRestaurantID = restaurantID
        updateOnboardingState { onboarding in
            MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation,
                menu: .init(
                    status: onboarding.menu.status,
                    itemCount: onboarding.menu.itemCount,
                    categoryCount: onboarding.menu.categoryCount,
                    error: onboarding.menu.error,
                    startedAt: onboarding.menu.startedAt,
                    lastSyncedAt: onboarding.menu.lastSyncedAt,
                    websiteSlug: onboarding.menu.websiteSlug ?? "harbor-hearth",
                    unsupported: onboarding.menu.unsupported
                ),
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: .init(
                    slug: onboarding.website.slug ?? "harbor-hearth",
                    generatedAt: onboarding.website.generatedAt
                ),
                branding: onboarding.branding
            )
        }
        return EnsureWebsiteSlugResponse(
            slug: accountState.onboarding.website.slug ?? accountState.onboarding.menu.websiteSlug,
            alreadyExists: false
        )
    }

    func completeOnboarding(
        restaurantID: String,
        accessToken: String
    ) async throws {
        lastCompletedOnboardingRestaurantID = restaurantID
        updateOnboardingState { onboarding in
            MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: 8,
                completed: true,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation.merging(
                    ActivationDraft(finishSetupConfirmed: true)
                ),
                menu: onboarding.menu,
                pos: onboarding.pos,
                operations: onboarding.operations,
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }
        accountState = MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: .dashboard,
            channelConnections: accountState.channelConnections,
            onboarding: accountState.onboarding
        )
    }

    func uploadOnboardingActivationImage(
        data: Data,
        mimeType: String,
        accessToken: String
    ) async throws -> OnboardingActivationImageUploadResponse {
        lastOnboardingActivationUploadMimeType = mimeType
        lastOnboardingActivationUploadByteCount = data.count
        return OnboardingActivationImageUploadResponse(
            imageUrl: "https://app.settro.test/api/mobile/onboarding/activation/image/\(accountState.restaurant.id)/onboarding-activation/\(UUID().uuidString.lowercased()).jpg"
        )
    }

    func fetchBillingPlans(accessToken: String) async throws -> [MobileBillingPlan] {
        [
            .init(id: "minimal", name: "Settro Minimal", priceMonthly: 29, features: [], hasCampaigns: false, hasPhone: false),
            .init(id: "growth", name: "Settro Growth", priceMonthly: 59, features: [], hasCampaigns: false, hasPhone: true),
            .init(id: "scale", name: "Settro Scale", priceMonthly: 89, features: [], hasCampaigns: true, hasPhone: true),
        ]
    }

    func requestBillingCheckoutURL(
        plan: String,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL {
        accountState = MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: .onboarding,
            channelConnections: accountState.channelConnections,
            onboarding: accountState.onboarding
        )
        return URL(string: "https://billing.example.com/checkout?plan=\(plan)")!
    }

    func requestPOSConnectURL(
        provider: POSProvider,
        accessToken: String,
        callbackTarget: String,
        flow: String?,
        returnTo: String?
    ) async throws -> URL {
        requestPOSConnectURLCallCount += 1
        updateOnboardingState { onboarding in
            MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation,
                menu: onboarding.menu,
                pos: .init(
                    connected: true,
                    provider: provider.rawValue,
                    orderingSiteType: provider.rawValue,
                    installSource: onboarding.pos.installSource,
                    isCloverMarketplace: onboarding.pos.isCloverMarketplace
                ),
                operations: onboarding.operations.merging(
                    OperationsDraft(orderingSiteType: provider.rawValue)
                ),
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }
        return URL(string: "https://connect.example.com/\(provider.rawValue)")!
    }

    func startCloverPOSConnection(
        codeChallenge: String,
        accessToken: String,
        flow: String?,
        returnTo: String?
    ) async throws -> CloverPOSStartResponse {
        startCloverPOSConnectionCallCount += 1
        lastCloverCodeChallenge = codeChallenge

        var components = URLComponents()
        components.scheme = "https"
        components.host = "sandbox.dev.clover.com"
        components.path = "/oauth/v2/authorize"
        components.queryItems = [
            URLQueryItem(name: "client_id", value: "clover-app-id"),
            URLQueryItem(
                name: "redirect_uri",
                value: "https://app.settro.net/mobile/clover/oauth-response"
            ),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "code_challenge", value: codeChallenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: "mock-clover-state"),
        ]

        return CloverPOSStartResponse(
            url: components.url!,
            state: "mock-clover-state"
        )
    }

    func completeCloverPOSConnection(
        code: String,
        state: String,
        merchantID: String,
        clientID: String?,
        codeVerifier: String,
        accessToken: String
    ) async throws -> CloverPOSCompleteResponse {
        completeCloverPOSConnectionCallCount += 1
        lastCloverCompleteCode = code
        lastCloverCompleteState = state
        lastCloverCompleteMerchantID = merchantID
        lastCloverCompleteClientID = clientID
        lastCloverCodeVerifier = codeVerifier

        updateOnboardingState { onboarding in
            MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: onboarding.currentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation,
                menu: onboarding.menu,
                pos: .init(
                    connected: true,
                    provider: POSProvider.clover.rawValue,
                    orderingSiteType: POSProvider.clover.rawValue,
                    installSource: onboarding.pos.installSource,
                    isCloverMarketplace: onboarding.pos.isCloverMarketplace
                ),
                operations: onboarding.operations.merging(
                    OperationsDraft(orderingSiteType: POSProvider.clover.rawValue)
                ),
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }

        return CloverPOSCompleteResponse(
            provider: POSProvider.clover,
            flow: "onboarding",
            switchId: nil
        )
    }

    func fetchSocialConnections(accessToken: String) async throws -> SocialConnections {
        session.channelConnections
    }

    func fetchProjects(accessToken: String) async throws -> StudioProjectsResponse {
        StudioProjectsResponse(
            projects: sortedProjects(),
            quota: .init(weeklyCap: 2, used: 1, remaining: 1, resetAt: "2026-04-08T12:00:00Z", plan: "growth")
        )
    }

    func fetchProject(projectID: String, accessToken: String) async throws -> StudioProjectEnvelope {
        advanceMockStatusIfNeeded(projectID: projectID)
        synchronizeOnboardingActivationProject()

        guard let project = projects.first(where: { $0.id == projectID }) else {
            throw APIClientError.server(statusCode: 404, code: "project_not_found", message: "Project not found")
        }

        return StudioProjectEnvelope(project: project)
    }

    func createProject(accessToken: String, caption: String?) async throws -> StudioProjectMutationResponse {
        let id = "mock_\(UUID().uuidString.lowercased())"
        var project = PreviewFixtures.draftProject
        project.id = id
        project.inputImagePath = "restaurant_1/\(id)/input.jpg"
        project.inputImageUrl = nil
        project.previewVideoUrl = nil
        project.lastGeneration = nil
        project.lastGenerationId = nil
        project.publications = []
        project.status = .draft
        project.agentStatus = .idle
        project.caption = caption ?? ""
        project.agentMessages = []
        project.entryImageSource = nil
        project.titleOverride = nil
        project.updatedAt = isoNow()
        project.createdAt = isoNow()
        project.creativePackage = .init(
            selectedCreativeMode: nil,
            restaurantContextSummary: nil,
            imageAnalysis: nil,
            questionAnswers: nil,
            conceptSummary: nil,
            shotPlan: nil,
            seedancePrompt: nil,
            captionDraft: nil,
            captionSuggestions: nil,
            overlayHeadlineDraft: nil,
            overlaySupportingDraft: nil,
            readyToGenerate: false
        )
        projects.insert(project, at: 0)

        return StudioProjectMutationResponse(
            project: project,
            quota: .init(weeklyCap: 2, used: 1, remaining: 1, resetAt: "2026-04-08T12:00:00Z", plan: "growth")
        )
    }

    func updateProject(
        projectID: String,
        accessToken: String,
        caption: String?,
        selectedChannels: [SocialChannel]?,
        title: String?
    ) async throws -> StudioProjectEnvelope {
        var project = try projectForMutation(projectID: projectID)
        if let caption {
            project.caption = caption
            project.creativePackage?.captionDraft = caption
        }
        if let selectedChannels {
            project.selectedChannels = selectedChannels
        }
        if let title {
            project.titleOverride = title
        }
        project.updatedAt = isoNow()
        save(project)
        return StudioProjectEnvelope(project: project)
    }

    func prepareInputUpload(
        projectID: String,
        accessToken: String,
        mimeType: String
    ) async throws -> StudioInputUpload {
        var project = try projectForMutation(projectID: projectID)
        project.entryImageSource = "studio_upload"
        project.inputImageUrl = "https://images.example.com/\(projectID)-upload.\(mimeType.fileExtension)"
        project.updatedAt = isoNow()
        save(project)

        return StudioInputUpload(
            path: "restaurant_1/\(projectID)/input.\(mimeType.fileExtension)",
            signedUrl: "https://example.com/upload/\(projectID)",
            token: nil
        )
    }

    func uploadInputImage(
        signedUrl: String,
        data: Data,
        mimeType: String
    ) async throws {}

    func refreshWebsiteAssets(
        restaurantID: String,
        websiteURL: String,
        purpose: String,
        force: Bool,
        accessToken: String
    ) async throws -> ActivationDraft {
        lastScannedRestaurantID = restaurantID
        lastScannedWebsiteURL = websiteURL
        let activationUpdates = ActivationDraft(
            foodImageCandidates: [
                .object([
                    "url": .string("https://images.example.com/refreshed-food.jpg"),
                    "label": .string("Food"),
                ]),
                .object([
                    "url": .string("https://images.example.com/refreshed-room.jpg"),
                    "label": .string("Dining Room"),
                ]),
            ],
            imageScanSummary: ["status": .string("ready")]
        )
        updateOnboardingState { onboarding in
            return MobileAccountState.Onboarding(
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
                operations: onboarding.operations.merging(OperationsDraft(existingWebsiteUrl: websiteURL)),
                verification: onboarding.verification,
                website: onboarding.website,
                branding: onboarding.branding
            )
        }

        guard var project = projects.first(where: { $0.restaurantId == restaurantID }) else {
            return activationUpdates
        }
        project.websiteUrl = websiteURL
        project.websiteCandidates = [
            .init(url: "https://images.example.com/refreshed-food.jpg", label: "Food"),
            .init(url: "https://images.example.com/refreshed-room.jpg", label: "Dining Room"),
        ]
        project.updatedAt = isoNow()
        save(project)
        return activationUpdates
    }

    func importWebsiteAsset(
        projectID: String,
        accessToken: String,
        imageUrl: String,
        websiteUrl: String?,
        target: String
    ) async throws {
        var project = try projectForMutation(projectID: projectID)
        project.inputImageUrl = imageUrl
        project.entryImageSource = "website_import"
        project.websiteUrl = websiteUrl
        project.updatedAt = isoNow()
        save(project)
    }

    func startAgent(
        projectID: String,
        accessToken: String,
        brief: StudioBriefSeed,
        restart: Bool
    ) async throws -> StudioProjectEnvelope {
        var project = try projectForMutation(projectID: projectID)
        project.agentStatus = .readyToGenerate
        project.creativePackage = .init(
            selectedCreativeMode: brief.tone,
            restaurantContextSummary: "Warm neighborhood dining room focused on premium plates.",
            imageAnalysis: .init(
                subjectName: project.displayTitle,
                dishType: project.displayTitle,
                summary: "The selected dish has strong hero-lighting and premium texture."
            ),
            questionAnswers: [
                "business_objective": brief.businessObjective,
                "tone": brief.tone,
                "audience": brief.audience,
                "platform_focus": brief.platformFocus,
                "additional_notes": brief.additionalNotes,
            ],
            conceptSummary: "Open close on the plated dish, then widen into the warm dining-room reveal.",
            shotPlan: [
                .init(
                    beatId: "beat_1",
                    intent: "Catch the glossy texture",
                    camera: "macro",
                    motion: "slow push",
                    sensoryGoal: "Rich premium finish"
                ),
            ],
            seedancePrompt: "Render a premium 9-second food reel for Instagram.",
            captionDraft: project.caption.isEmpty ? "The plate that fills the room." : project.caption,
            captionSuggestions: [
                "The plate that fills the room.",
                "Warm light, rich texture, dinner handled.",
            ],
            overlayHeadlineDraft: "Tonight only",
            overlaySupportingDraft: "Reserve now",
            readyToGenerate: true,
            seedancePlanningCanon: .init(
                compilerVersion: "seedance_2_0_compiler_v4",
                plannerVersion: "seedance_creative_director_v2"
            ),
            generationPackage: .init(
                compilerVersion: "seedance_2_0_compiler_v4",
                plannerVersion: "seedance_creative_director_v2",
                renderStrategy: "agentic_production_brief",
                mainPrompt: "Create one premium 9-second restaurant reel from the provided first-frame image."
            )
        )
        project.agentMessages = [
            .init(
                id: UUID().uuidString,
                projectId: projectID,
                restaurantId: project.restaurantId,
                role: .system,
                messageType: .status,
                content: "Ready to generate",
                chips: nil,
                questionId: nil,
                actionId: nil,
                actionLabel: nil,
                metadata: nil
            ),
            .init(
                id: UUID().uuidString,
                projectId: projectID,
                restaurantId: project.restaurantId,
                role: .assistant,
                messageType: .action,
                content: "The concept is locked. Generate when you’re ready.",
                chips: ["Adjust Tone", "Stronger Hook", "Shorter Caption"],
                questionId: nil,
                actionId: "generate",
                actionLabel: "Generate",
                metadata: nil
            ),
        ]
        if restart {
            project.agentMessages?.insert(
                .init(
                    id: UUID().uuidString,
                    projectId: projectID,
                    restaurantId: project.restaurantId,
                    role: .system,
                    messageType: .status,
                    content: "Concept restarted",
                    chips: nil,
                    questionId: nil,
                    actionId: nil,
                    actionLabel: nil,
                    metadata: nil
                ),
                at: 0
            )
        }
        project.updatedAt = isoNow()
        save(project)
        return StudioProjectEnvelope(project: project)
    }

    func sendAgentMessage(
        projectID: String,
        accessToken: String,
        text: String,
        questionID: String?
    ) async throws -> StudioProjectEnvelope {
        var project = try projectForMutation(projectID: projectID)
        var messages = project.agentMessages ?? []
        messages.append(
            .init(
                id: UUID().uuidString,
                projectId: projectID,
                restaurantId: project.restaurantId,
                role: .user,
                messageType: .message,
                content: text,
                chips: nil,
                questionId: questionID,
                actionId: nil,
                actionLabel: nil,
                metadata: nil
            )
        )
        messages.append(
            .init(
                id: UUID().uuidString,
                projectId: projectID,
                restaurantId: project.restaurantId,
                role: .assistant,
                messageType: .action,
                content: "Adjusted. The concept stays premium and is ready to generate.",
                chips: ["Generate"],
                questionId: nil,
                actionId: "generate",
                actionLabel: "Generate",
                metadata: nil
            )
        )
        project.agentMessages = messages
        project.agentStatus = .readyToGenerate
        project.creativePackage?.readyToGenerate = true
        project.updatedAt = isoNow()
        save(project)
        return StudioProjectEnvelope(project: project)
    }

    func generateProject(
        projectID: String,
        accessToken: String
    ) async throws -> StudioProjectMutationResponse {
        var project = try projectForMutation(projectID: projectID)
        project.status = .generating
        project.agentStatus = .generating
        project.lastGeneration = .init(
            id: UUID().uuidString,
            status: .processing,
            sourceVideoPath: nil,
            sourceVideoUrl: nil,
            storyboardPlan: .init(currentPhase: "preparing_start_frame", currentShotIndex: 0, currentShotCount: 1),
            failureCode: nil,
            failureMessage: nil,
            startedAt: isoNow(),
            createdAt: isoNow(),
            completedAt: nil
        )
        project.generationProgress = .init(
            fraction: 0.12,
            percent: 12,
            secondsRemaining: 190,
            estimatedCompletionAt: isoOffset(seconds: 190),
            source: .historicalPhaseModel,
            confidence: .medium,
            sampleCount: 12,
            calculatedAt: isoNow()
        )
        project.lastGenerationId = project.lastGeneration?.id
        generationPolls[projectID] = 0
        project.updatedAt = isoNow()
        save(project)

        return StudioProjectMutationResponse(
            project: project,
            quota: .init(weeklyCap: 2, used: 2, remaining: 0, resetAt: "2026-04-08T12:00:00Z", plan: "growth")
        )
    }

    func fetchCaptionSuggestions(
        projectID: String,
        accessToken: String
    ) async throws -> CaptionSuggestionsResponse {
        let project = try projectForMutation(projectID: projectID)
        return CaptionSuggestionsResponse(
            suggestions: project.creativePackage?.captionSuggestions ?? [
                "The plate that sells the table.",
                "Warm room. Fast reel. Dinner handled."
            ]
        )
    }

    func publishProject(
        projectID: String,
        accessToken: String,
        channels: [SocialChannel]
    ) async throws -> StudioQueueResponse {
        var project = try projectForMutation(projectID: projectID)
        project.status = .publishing
        project.selectedChannels = channels
        project.updatedAt = isoNow()
        publishPolls[projectID] = 0
        save(project)

        return StudioQueueResponse(
            status: "queued",
            jobId: UUID().uuidString,
            requestId: UUID().uuidString,
            code: "publish_queued",
            channels: channels,
            quota: nil
        )
    }

    func deleteProject(projectID: String, accessToken: String) async throws {
        projects.removeAll { $0.id == projectID }
    }

    func requestSocialConnectURL(
        channel: SocialChannel,
        accessToken: String,
        callbackTarget: String
    ) async throws -> URL {
        if channel == .instagram {
            session = MobileSession(
                user: session.user,
                restaurant: session.restaurant,
                studio: session.studio,
                channelConnections: SocialConnections(
                    instagram: .init(
                        connected: true,
                        displayName: "Harbor Hearth Instagram",
                        needsReconnect: false,
                        accountId: "ig_business_1",
                        businessAccountId: "ig_business_1",
                        pageId: nil
                    ),
                    facebook: session.channelConnections.facebook
                )
            )
            accountState = MobileAccountState(
                user: accountState.user,
                restaurant: accountState.restaurant,
                redirectTarget: accountState.redirectTarget,
                channelConnections: session.channelConnections,
                onboarding: accountState.onboarding
            )
        }

        let basePath = switch channel {
        case .instagram:
            "/api/social/instagram/connect"
        case .facebook:
            "/api/social/facebook/connect"
        }

        var components = URLComponents()
        components.scheme = "https"
        components.host = "mock.settro.local"
        components.path = basePath
        components.queryItems = [
            URLQueryItem(name: "callbackTarget", value: callbackTarget)
        ]

        return components.url!
    }

    func completeNativeFacebookConnection(
        userAccessToken: String,
        accessToken: String
    ) async throws -> FacebookNativeCompleteResponse {
        if userAccessToken == "mock-facebook-connected-token" {
            session = MobileSession(
                user: session.user,
                restaurant: session.restaurant,
                studio: session.studio,
                channelConnections: SocialConnections(
                    instagram: session.channelConnections.instagram,
                    facebook: .init(
                        connected: true,
                        displayName: "Harbor Hearth Facebook",
                        needsReconnect: false,
                        accountId: "facebook_page_1",
                        businessAccountId: nil,
                        pageId: "facebook_page_1"
                    )
                )
            )
            accountState = MobileAccountState(
                user: accountState.user,
                restaurant: accountState.restaurant,
                redirectTarget: accountState.redirectTarget,
                channelConnections: session.channelConnections,
                onboarding: accountState.onboarding
            )
            return FacebookNativeCompleteResponse(
                status: "connected",
                pendingSessionId: nil
            )
        }

        return FacebookNativeCompleteResponse(
            status: "select_page",
            pendingSessionId: "pending_facebook_session"
        )
    }

    func fetchPendingFacebookPages(
        pendingSessionID: String,
        accessToken: String
    ) async throws -> FacebookPendingPagesResponse {
        FacebookPendingPagesResponse(
            id: pendingSessionID,
            provider: "facebook",
            expiresAt: "2026-04-08T12:00:00Z",
            callbackTarget: "settrostudio://social/facebook",
            candidatePages: pendingFacebookPages
        )
    }

    func selectFacebookPage(
        pendingSessionID: String,
        pageID: String,
        accessToken: String
    ) async throws -> FacebookPageSelectionResponse {
        let page = pendingFacebookPages.first(where: { $0.id == pageID })
        session = MobileSession(
            user: session.user,
            restaurant: session.restaurant,
            studio: session.studio,
            channelConnections: SocialConnections(
                instagram: session.channelConnections.instagram,
                facebook: .init(
                    connected: true,
                    displayName: page?.name ?? "Restaurant Facebook Page",
                    needsReconnect: false,
                    accountId: "fb_page_account",
                    businessAccountId: "fb_business_1",
                    pageId: pageID
                )
            )
        )
        accountState = MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: session.channelConnections,
            onboarding: accountState.onboarding
        )
        return FacebookPageSelectionResponse(
            success: true,
            redirectUrl: "settrostudio://social/facebook?social=facebook_connected"
        )
    }

    private func updateOnboardingState(
        _ transform: (MobileAccountState.Onboarding) -> MobileAccountState.Onboarding
    ) {
        accountState = MobileAccountState(
            user: accountState.user,
            restaurant: accountState.restaurant,
            redirectTarget: accountState.redirectTarget,
            channelConnections: accountState.channelConnections,
            onboarding: transform(accountState.onboarding)
        )
    }

    private func synchronizeOnboardingActivationProject() {
        guard accountState.redirectTarget == .onboarding else { return }

        let activation = accountState.onboarding.activation
        let linkedProjectID =
            activation.activationStudioProjectId?.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let linkedProjectID, !linkedProjectID.isEmpty else { return }
        guard let project = projects.first(where: { $0.id == linkedProjectID }) else { return }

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

        updateOnboardingState { onboarding in
            let nextCurrentStep: Int
            if onboarding.currentStep >= 5 {
                nextCurrentStep = onboarding.currentStep
            } else if onboarding.activation.selectionMode == "skip_video" {
                nextCurrentStep = 4
            } else if (onboarding.activation.selectedImageUrl ?? "").isEmpty {
                nextCurrentStep = 2
            } else if nextVideoStatus == "skipped" {
                nextCurrentStep = 4
            } else if nextVideoStatus == "succeeded" {
                nextCurrentStep = onboarding.activation.videoPreviewAcknowledged == true ? 4 : 3
            } else {
                nextCurrentStep = 3
            }

            return MobileAccountState.Onboarding(
                totalSteps: onboarding.totalSteps,
                currentStep: nextCurrentStep,
                completed: onboarding.completed,
                websiteUrl: onboarding.websiteUrl,
                googlePlaceId: onboarding.googlePlaceId,
                primaryForwardNumber: onboarding.primaryForwardNumber,
                requiresForwardNumber: onboarding.requiresForwardNumber,
                verificationComplete: onboarding.verificationComplete,
                activation: onboarding.activation.merging(
                    ActivationDraft(
                        activationStudioProjectId: project.id,
                        videoStatus: nextVideoStatus,
                        videoSkipReason: nextVideoStatus == "skipped"
                            ? onboarding.activation.videoSkipReason
                            : nil,
                        videoPreviewAcknowledged: nextVideoStatus == "succeeded"
                            ? onboarding.activation.videoPreviewAcknowledged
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
        }
    }

    private func isVerificationMockComplete(_ verification: VerificationDraft) -> Bool {
        let legalBusinessName = verification.legalBusinessName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let dbaName = verification.dbaName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let einDigits = verification.ein?.filter(\.isNumber) ?? ""
        let businessType = verification.businessType?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let repFirstName = verification.repFirstName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let repLastName = verification.repLastName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let repEmail = verification.repEmail?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let repPhoneDigits = verification.repPhone?.filter(\.isNumber) ?? ""
        let repJobTitle = verification.repJobTitle?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let repJobPosition = verification.repJobPosition?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let streetAddress = verification.streetAddress?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let city = verification.city?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let state = verification.state?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let zipDigits = verification.zipCode?.filter(\.isNumber) ?? ""

        return legalBusinessName.count >= 2 &&
            dbaName.count >= 2 &&
            einDigits.count == 9 &&
            !businessType.isEmpty &&
            !repFirstName.isEmpty &&
            !repLastName.isEmpty &&
            repEmail.contains("@") &&
            repPhoneDigits.count == 10 &&
            !repJobTitle.isEmpty &&
            !repJobPosition.isEmpty &&
            streetAddress.contains(where: \.isNumber) &&
            city.count >= 2 &&
            !state.isEmpty &&
            (zipDigits.count == 5 || zipDigits.count == 9)
    }

    private func projectForMutation(projectID: String) throws -> StudioProject {
        guard let project = projects.first(where: { $0.id == projectID }) else {
            throw APIClientError.server(statusCode: 404, code: "project_not_found", message: "Project not found")
        }
        return project
    }

    private func save(_ project: StudioProject) {
        guard let index = projects.firstIndex(where: { $0.id == project.id }) else {
            projects.insert(project, at: 0)
            return
        }
        projects[index] = project
    }

    private func activationProject(
        projectID: String,
        selectedImageURL: String,
        selectionMode: String?
    ) -> StudioProject {
        var project = projects.first(where: { $0.id == projectID }) ?? PreviewFixtures.draftProject

        project.id = projectID
        project.inputImagePath = "restaurant_1/\(projectID)/input.jpg"
        project.inputImageUrl = selectedImageURL
        project.previewVideoUrl = nil
        project.lastGeneration = nil
        project.lastGenerationId = nil
        project.publications = []
        project.status = .draft
        project.agentStatus = .idle
        project.agentMessages = []
        project.entryImageSource = selectionMode == "user_upload"
            ? "studio_upload"
            : "website_import"
        project.updatedAt = isoNow()
        if project.createdAt.isEmpty {
            project.createdAt = isoNow()
        }
        return project
    }

    private func sortedProjects() -> [StudioProject] {
        projects.sorted { lhs, rhs in
            lhs.updatedAt > rhs.updatedAt
        }
    }

    private func advanceMockStatusIfNeeded(projectID: String) {
        guard var project = projects.first(where: { $0.id == projectID }) else { return }

        if project.status == .generating {
            let nextPoll = (generationPolls[projectID] ?? 0) + 1
            generationPolls[projectID] = nextPoll
            if nextPoll >= 2 {
                project.status = .ready
                project.agentStatus = .postGenerate
                project.generationProgress = nil
                project.previewVideoUrl = "https://videos.example.com/\(projectID).mp4"
                if project.lastGeneration == nil {
                    project.lastGeneration = .init(
                        id: UUID().uuidString,
                        status: .succeeded,
                        sourceVideoPath: "restaurant_1/\(projectID)/output.mp4",
                        sourceVideoUrl: "https://videos.example.com/\(projectID).mp4",
                        storyboardPlan: .init(currentPhase: "assembling", currentShotIndex: nil, currentShotCount: 3),
                        failureCode: nil,
                        failureMessage: nil,
                        startedAt: isoNow(),
                        createdAt: isoNow(),
                        completedAt: isoNow()
                    )
                } else {
                    project.lastGeneration?.status = .succeeded
                    project.lastGeneration?.sourceVideoPath = "restaurant_1/\(projectID)/output.mp4"
                    project.lastGeneration?.sourceVideoUrl = "https://videos.example.com/\(projectID).mp4"
                    project.lastGeneration?.completedAt = isoNow()
                }
                project.updatedAt = isoNow()
                save(project)
            } else {
                project.generationProgress = .init(
                    fraction: 0.64,
                    percent: 64,
                    secondsRemaining: 70,
                    estimatedCompletionAt: isoOffset(seconds: 70),
                    source: .historicalPhaseModel,
                    confidence: .medium,
                    sampleCount: 12,
                    calculatedAt: isoNow()
                )
                project.lastGeneration?.storyboardPlan = .init(
                    currentPhase: "assembling",
                    currentShotIndex: 3,
                    currentShotCount: 3
                )
                project.updatedAt = isoNow()
                save(project)
            }
        }

        if project.status == .publishing {
            let nextPoll = (publishPolls[projectID] ?? 0) + 1
            publishPolls[projectID] = nextPoll
            if nextPoll >= 2 {
                project.status = .published
                project.publications = project.selectedChannels.map { channel in
                    if channel == .instagram {
                        return StudioPublication(
                            id: UUID().uuidString,
                            channel: .instagram,
                            status: .succeeded,
                            platformPermalink: "https://instagram.com/p/mock-\(projectID)",
                            failureCode: nil,
                            failureMessage: nil,
                            createdAt: isoNow(),
                            completedAt: isoNow()
                        )
                    }

                    return StudioPublication(
                        id: UUID().uuidString,
                        channel: .facebook,
                        status: .failed,
                        platformPermalink: nil,
                        failureCode: "channel_not_connected",
                        failureMessage: "Reconnect Facebook before retrying.",
                        createdAt: isoNow(),
                        completedAt: isoNow()
                    )
                }
                project.updatedAt = isoNow()
                save(project)
            }
        }
    }

    private func isoNow() -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: Date())
    }

    private func isoOffset(seconds: TimeInterval) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: Date().addingTimeInterval(seconds))
    }
}

private struct EmptyBody: Encodable {}
private struct EmptyResponse: Decodable {}

struct NativeAuthorizationStartResponse: Decodable, Equatable {
    let url: URL
}

struct CloverPOSStartResponse: Decodable, Equatable {
    let url: URL
    let state: String
}

struct CloverPOSCompleteResponse: Decodable, Equatable {
    let provider: POSProvider
    let flow: String
    let switchId: String?
}

struct NativeTokenExchangeResponse: Decodable, Equatable {
    let accessToken: String
    let refreshToken: String
    let sessionId: String
}

typealias NativeRefreshResponse = NativeTokenExchangeResponse

struct SavePlaceIDResponse: Decodable, Equatable {
    let success: Bool
    let suggestedForwardNumber: String?
    let forwardNumberSource: String?
    let persistedForwardNumber: Bool?
}

struct ActivationProjectStartResponse: Decodable, Equatable {
    let projectId: String
    let status: String
}

struct GenerateWebsiteResponse: Decodable, Equatable {
    let slug: String?
}

struct EnsureWebsiteSlugResponse: Decodable, Equatable {
    let slug: String?
    let alreadyExists: Bool
}

private struct CompletionResponse: Decodable {
    let success: Bool
}

private struct APIErrorPayload: Decodable {
    let error: String
    let code: String?
    let retryAfter: Int?
}

private func parseRetryAfterSeconds(_ response: HTTPURLResponse) -> Int? {
    guard let rawValue = response.value(forHTTPHeaderField: "Retry-After") else {
        return nil
    }

    let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
    if let seconds = Int(trimmed), seconds > 0 {
        return seconds
    }

    return nil
}

private struct NativeAuthorizationStartBody: Encodable {
    let codeChallenge: String
    let state: String
    let callbackTarget: String
    let traceId: String
    let mode: String
    let restaurantName: String?
    let referralCode: String?
    let loginHint: String?
}

private struct NativeTokenExchangeBody: Encodable {
    let code: String
    let codeVerifier: String
    let callbackTarget: String
    let authState: String?
}

private struct NativeRefreshBody: Encodable {
    let refreshToken: String
}

private struct StudioProjectCreateBody: Encodable {
    let caption: String?
}

private struct StudioProjectUpdateBody: Encodable {
    let caption: String?
    let selectedChannels: [SocialChannel]?
    let title: String?

    enum CodingKeys: String, CodingKey {
        case caption
        case selectedChannels = "selected_channels"
        case title
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        if let caption {
            try container.encode(caption, forKey: .caption)
        }
        if let selectedChannels {
            try container.encode(selectedChannels, forKey: .selectedChannels)
        }
        if let title {
            try container.encode(title, forKey: .title)
        }
    }
}

private struct StudioInputUploadBody: Encodable {
    let mimeType: String
}

private struct StudioImportWebsiteResponse: Decodable {
    let status: String
}

private struct WebsiteCrawlStartBody: Encodable {
    let restaurantId: String
    let websiteUrl: String
    let purpose: String
    let force: Bool
}

private struct WebsiteCrawlStartResponse: Decodable {
    let jobId: String
    let status: String
    let pollAfterMs: Int?
}

private struct WebsiteCrawlStatusResponse: Decodable {
    let jobId: String
    let status: String
    let errorCode: String?
    let errorMessage: String?
    let foodImageCandidates: [JSONValue]?
    let fallbackImageCandidates: [JSONValue]?
    let imageScanSummary: [String: JSONValue]?
    let brandData: WebsiteCrawlBrandData?

    var resolvedFoodImageCandidateCount: Int {
        let crawlActivation = brandData?.activation
        return crawlActivation?.foodImageCandidates?.count ?? foodImageCandidates?.count ?? 0
    }

    var activationDraft: ActivationDraft {
        let crawlActivation = brandData?.activation
        return ActivationDraft(
            foodImageCandidates: crawlActivation?.foodImageCandidates ?? foodImageCandidates,
            fallbackImageCandidates: crawlActivation?.fallbackImageCandidates ?? fallbackImageCandidates,
            imageScanSummary: crawlActivation?.imageScanSummary ?? imageScanSummary,
        )
    }
}

private struct WebsiteCrawlBrandData: Decodable {
    let activation: ActivationDraft?
}

func mobileActivationNetworkDraft(from updates: ActivationDraft) -> ActivationDraft {
    ActivationDraft(
        foodImageCandidates: updates.foodImageCandidates,
        fallbackImageCandidates: updates.fallbackImageCandidates,
        imageScanSummary: updates.imageScanSummary,
        selectedImageUrl: updates.selectedImageUrl,
        selectionMode: updates.selectionMode,
        activationStudioProjectId: updates.activationStudioProjectId,
        videoStatus: updates.videoStatus,
        videoSkipReason: updates.videoSkipReason,
        publishStatus: updates.publishStatus,
        publishTargets: updates.publishTargets,
        publishCompletedChannels: updates.publishCompletedChannels,
        publishFailedChannels: updates.publishFailedChannels,
        publishSkipReason: updates.publishSkipReason,
        menuPreviewAcknowledged: updates.menuPreviewAcknowledged,
        finishSetupConfirmed: updates.finishSetupConfirmed
    )
}

private struct MobileActivationUpdateBody: Encodable {
    let updates: ActivationDraft
}

private struct MobileOperationsUpdateBody: Encodable {
    let updates: OperationsDraft
}

private struct MobileVerificationUpdateBody: Encodable {
    let updates: VerificationDraft
}

private struct SavePlaceIDBody: Encodable {
    let restaurantId: String
    let placeId: String
    let clientSuggestedForwardNumber: String?
}

private struct ActivationProjectStartBody: Encodable {
    let selectedImageUrl: String

    enum CodingKeys: String, CodingKey {
        case selectedImageUrl = "selected_image_url"
    }
}

private struct GenerateWebsiteBody: Encodable {
    let restaurantId: String
}

private struct CompleteOnboardingBody: Encodable {
    let restaurantId: String
}

private struct BillingCheckoutBody: Encodable {
    let plan: String
    let callbackTarget: String
}

private struct POSConnectBody: Encodable {
    let provider: String
    let callbackTarget: String
    let flow: String?
    let returnTo: String?
}

private struct CloverPOSStartBody: Encodable {
    let provider: String
    let codeChallenge: String
    let flow: String?
    let returnTo: String?

    enum CodingKeys: String, CodingKey {
        case provider
        case codeChallenge = "code_challenge"
        case flow
        case returnTo = "return_to"
    }
}

private struct CloverPOSCompleteBody: Encodable {
    let code: String
    let state: String
    let merchantId: String
    let clientId: String?
    let codeVerifier: String

    enum CodingKeys: String, CodingKey {
        case code
        case state
        case merchantId = "merchant_id"
        case clientId = "client_id"
        case codeVerifier = "code_verifier"
    }
}

private struct StudioWebsiteImportBody: Encodable {
    let imageUrl: String
    let websiteUrl: String?
    let target: String
}

private struct StartAgentBody: Encodable {
    let businessObjective: String
    let tone: String
    let audience: String
    let platformFocus: String
    let additionalNotes: String
    let restart: Bool
}

private struct SendAgentMessageBody: Encodable {
    let text: String
    let questionId: String?
}

private struct PublishProjectBody: Encodable {
    let channels: [SocialChannel]
}

private struct SocialConnectBody: Encodable {
    let returnTo: String
    let callbackTarget: String
}

private struct FacebookNativeCompleteBody: Encodable {
    let userAccessToken: String
}

private struct FacebookPageSelectionBody: Encodable {
    let pageId: String
    let pendingSessionId: String
}

enum APIClientError: LocalizedError {
    case invalidResponse
    case invalidSignedUrl
    case decoding(Error)
    case server(statusCode: Int, code: String, message: String, retryAfterSeconds: Int? = nil)

    var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return "The server returned an invalid response."
        case .invalidSignedUrl:
            return "The upload URL was invalid."
        case .decoding:
            return "The data couldn’t be read because it isn’t in the correct format."
        case .server(_, _, let message, _):
            return message
        }
    }

    var code: String? {
        switch self {
        case .server(_, let code, _, _):
            return code
        default:
            return nil
        }
    }

    var statusCode: Int? {
        switch self {
        case .server(let statusCode, _, _, _):
            return statusCode
        default:
            return nil
        }
    }

    var retryAfterSeconds: Int? {
        switch self {
        case .server(_, _, _, let retryAfterSeconds):
            return retryAfterSeconds
        default:
            return nil
        }
    }
}

private extension String {
    var fileExtension: String {
        let mimeType = lowercased()
        if mimeType.contains("png") {
            return "png"
        }
        if mimeType.contains("webp") {
            return "webp"
        }
        return "jpg"
    }
}
