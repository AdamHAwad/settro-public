import Foundation

enum AppTab: Hashable {
    case studio
    case history
    case settings
}

enum StudioRoute: Hashable {
    case projectsHome
    case projectDetail(String)
    case sourcePicker(String)
    case agentChat(String)
    case generationStatus(String)
    case draftReview(String)
    case publishDestinations(String)
    case publishResult(String)
}

enum HistoryRoute: Hashable {
    case projectDetail(String)
}

enum SettingsRoute: Hashable {
    case connectionDetail(SocialChannel)
}

enum AppSheet: Hashable, Identifiable {
    case cameraPicker(projectID: String)
    case photoLibrary(projectID: String)
    case restaurantAssets(projectID: String)
    case sourceGallery(projectID: String)
    case captionEditor(projectID: String)
    case facebookPageSelection(projectID: String?, pendingSessionID: String)
    case connectInstagram(projectID: String?)
    case connectFacebook(projectID: String?)

    var id: String {
        switch self {
        case .cameraPicker(let projectID):
            return "camera-\(projectID)"
        case .photoLibrary(let projectID):
            return "library-\(projectID)"
        case .restaurantAssets(let projectID):
            return "assets-\(projectID)"
        case .sourceGallery(let projectID):
            return "gallery-\(projectID)"
        case .captionEditor(let projectID):
            return "caption-\(projectID)"
        case .facebookPageSelection(let projectID, let pendingSessionID):
            return "facebook-pages-\(projectID ?? "settings")-\(pendingSessionID)"
        case .connectInstagram(let projectID):
            return "connect-instagram-\(projectID ?? "settings")"
        case .connectFacebook(let projectID):
            return "connect-facebook-\(projectID ?? "settings")"
        }
    }
}

enum SocialChannel: String, Hashable, Codable, CaseIterable {
    case instagram
    case facebook

    var title: String {
        switch self {
        case .instagram:
            return "Instagram"
        case .facebook:
            return "Facebook"
        }
    }
}

enum POSProvider: String, Hashable, Codable, CaseIterable {
    case square
    case clover

    var title: String {
        switch self {
        case .square:
            return "Square"
        case .clover:
            return "Clover"
        }
    }
}

struct OnboardingPlaceSearchSuggestion: Codable, Equatable, Hashable, Identifiable {
    let placeId: String
    let primaryText: String
    let secondaryText: String

    var id: String { placeId }
}

struct OnboardingPlaceSearchLocationContext: Codable, Equatable, Hashable {
    let latitude: Double
    let longitude: Double
    let accuracyMeters: Double?
}

enum StudioProjectStatus: String, Hashable, Codable, CaseIterable {
    case draft
    case generating
    case ready
    case failed
    case publishing
    case published

    var title: String {
        switch self {
        case .draft:
            return "Draft"
        case .generating:
            return "Generating"
        case .ready:
            return "Ready"
        case .failed:
            return "Failed"
        case .publishing:
            return "Publishing"
        case .published:
            return "Published"
        }
    }
}

enum StudioAgentStatus: String, Hashable, Codable {
    case idle
    case analyzing
    case collecting
    case readyToGenerate = "ready_to_generate"
    case generating
    case postGenerate = "post_generate"
}

enum StudioHistoryFilter: String, CaseIterable, Hashable {
    case all = "All"
    case drafts = "Drafts"
    case published = "Published"
    case archived = "Archived"
}

enum StudioProjectFilter: String, CaseIterable, Hashable {
    case drafts = "Drafts"
    case generating = "Generating"
    case ready = "Ready"
    case published = "Published"
}

enum AuthIntent: Equatable {
    case signIn(loginHint: String? = nil)
    case signUp(restaurantName: String, referralCode: String?)
}

enum AppAccessState: Equatable {
    case signedOut
    case subscriptionRequired
    case onboardingRequired
    case studioReady
}

enum AccountRouteTarget: String, Codable, Equatable {
    case register = "/register"
    case subscribe = "/subscribe"
    case onboarding = "/onboarding"
    case dashboard = "/dashboard"
}

enum ProjectTimelineStep: String, CaseIterable, Hashable {
    case brief = "Source"
    case generate = "Generate"
    case review = "Review"
    case publish = "Publish"
}

enum StudioMessageRole: String, Codable, Hashable {
    case assistant
    case user
    case system
}

enum StudioMessageType: String, Codable, Hashable {
    case message
    case status
    case action
}

enum PublicationState: Equatable {
    case queued
    case success
    case partialFailure
    case failure
}

enum JSONValue: Codable, Equatable, Hashable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case object([String: JSONValue])
    case array([JSONValue])
    case null

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()

        if container.decodeNil() {
            self = .null
        } else if let value = try? container.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? container.decode(Double.self) {
            self = .number(value)
        } else if let value = try? container.decode(String.self) {
            self = .string(value)
        } else if let value = try? container.decode([String: JSONValue].self) {
            self = .object(value)
        } else if let value = try? container.decode([JSONValue].self) {
            self = .array(value)
        } else {
            throw DecodingError.typeMismatch(
                JSONValue.self,
                .init(codingPath: decoder.codingPath, debugDescription: "Unsupported JSON value")
            )
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()

        switch self {
        case .string(let value):
            try container.encode(value)
        case .number(let value):
            try container.encode(value)
        case .bool(let value):
            try container.encode(value)
        case .object(let value):
            try container.encode(value)
        case .array(let value):
            try container.encode(value)
        case .null:
            try container.encodeNil()
        }
    }

    var stringValue: String? {
        if case .string(let value) = self {
            return value
        }
        return nil
    }
}

enum OnboardingImageCandidateDecoder {
    struct Candidate: Equatable {
        let url: String
        let label: String?

        init(url: String, label: String?) {
            self.url = url
            self.label = label
        }
    }

    static func decode(
        _ raw: [JSONValue],
        fallbackLabel: String? = nil
    ) -> [Candidate] {
        raw.compactMap { value in
            if case .object(let dict) = value,
               case .string(let url) = dict["url"] {
                let label = dict["label"]?.stringValue ?? fallbackLabel
                return Candidate(url: url, label: label)
            }
            if case .string(let url) = value {
                return Candidate(url: url, label: fallbackLabel)
            }
            return nil
        }
    }
}

struct MobileSession: Codable, Equatable {
    struct User: Codable, Equatable {
        let id: String
        let email: String
        let firstName: String?
        let lastName: String?
        let profilePictureUrl: String?
    }

    struct Restaurant: Codable, Equatable {
        let id: String
        let name: String?
        let role: String?
        let subscriptionStatus: String?
        let subscriptionPlan: String?
    }

    struct StudioState: Codable, Equatable {
        let plan: String?
        let quota: StudioQuota
    }

    let user: User
    let restaurant: Restaurant
    let studio: StudioState
    let channelConnections: SocialConnections
}

struct StudioQuota: Codable, Equatable {
    let weeklyCap: Int
    let used: Int
    let remaining: Int
    let resetAt: String
}

struct SocialConnection: Codable, Equatable {
    let connected: Bool
    let displayName: String?
    let needsReconnect: Bool
    let accountId: String?
    let businessAccountId: String?
    let pageId: String?
}

struct SocialConnections: Codable, Equatable {
    let instagram: SocialConnection
    let facebook: SocialConnection

    static let empty = SocialConnections(
        instagram: .init(
            connected: false,
            displayName: nil,
            needsReconnect: false,
            accountId: nil,
            businessAccountId: nil,
            pageId: nil
        ),
        facebook: .init(
            connected: false,
            displayName: nil,
            needsReconnect: false,
            accountId: nil,
            businessAccountId: nil,
            pageId: nil
        )
    )
}

extension SocialConnections {
    var connectedChannels: [SocialChannel] {
        var channels: [SocialChannel] = []
        if instagram.connected {
            channels.append(.instagram)
        }
        if facebook.connected {
            channels.append(.facebook)
        }
        return channels
    }

    var connectedChannelIDs: [String] {
        connectedChannels.map(\.rawValue)
    }
}

struct ActivationDraft: Codable, Equatable {
    var foodImageCandidates: [JSONValue]?
    var fallbackImageCandidates: [JSONValue]?
    var imageScanSummary: [String: JSONValue]?
    var selectedImageUrl: String?
    var selectionMode: String?
    var activationStudioProjectId: String?
    var videoStatus: String?
    var videoSkipReason: String?
    var videoPreviewAcknowledged: Bool?
    var publishStatus: String?
    var publishTargets: [String]?
    var publishCompletedChannels: [String]?
    var publishFailedChannels: [String]?
    var publishSkipReason: String?
    var menuPreviewAcknowledged: Bool?
    var finishSetupConfirmed: Bool?

    enum CodingKeys: String, CodingKey {
        case foodImageCandidates = "food_image_candidates"
        case fallbackImageCandidates = "fallback_image_candidates"
        case imageScanSummary = "image_scan_summary"
        case selectedImageUrl = "selected_image_url"
        case selectionMode = "selection_mode"
        case activationStudioProjectId = "activation_studio_project_id"
        case videoStatus = "video_status"
        case videoSkipReason = "video_skip_reason"
        case videoPreviewAcknowledged = "video_preview_acknowledged"
        case publishStatus = "publish_status"
        case publishTargets = "publish_targets"
        case publishCompletedChannels = "publish_completed_channels"
        case publishFailedChannels = "publish_failed_channels"
        case publishSkipReason = "publish_skip_reason"
        case menuPreviewAcknowledged = "menu_preview_acknowledged"
        case finishSetupConfirmed = "finish_setup_confirmed"
    }

    init(
        foodImageCandidates: [JSONValue]? = nil,
        fallbackImageCandidates: [JSONValue]? = nil,
        imageScanSummary: [String: JSONValue]? = nil,
        selectedImageUrl: String? = nil,
        selectionMode: String? = nil,
        activationStudioProjectId: String? = nil,
        videoStatus: String? = nil,
        videoSkipReason: String? = nil,
        videoPreviewAcknowledged: Bool? = nil,
        publishStatus: String? = nil,
        publishTargets: [String]? = nil,
        publishCompletedChannels: [String]? = nil,
        publishFailedChannels: [String]? = nil,
        publishSkipReason: String? = nil,
        menuPreviewAcknowledged: Bool? = nil,
        finishSetupConfirmed: Bool? = nil
    ) {
        self.foodImageCandidates = foodImageCandidates
        self.fallbackImageCandidates = fallbackImageCandidates
        self.imageScanSummary = imageScanSummary
        self.selectedImageUrl = selectedImageUrl
        self.selectionMode = selectionMode
        self.activationStudioProjectId = activationStudioProjectId
        self.videoStatus = videoStatus
        self.videoSkipReason = videoSkipReason
        self.videoPreviewAcknowledged = videoPreviewAcknowledged
        self.publishStatus = publishStatus
        self.publishTargets = publishTargets
        self.publishCompletedChannels = publishCompletedChannels
        self.publishFailedChannels = publishFailedChannels
        self.publishSkipReason = publishSkipReason
        self.menuPreviewAcknowledged = menuPreviewAcknowledged
        self.finishSetupConfirmed = finishSetupConfirmed
    }
}

extension ActivationDraft {
    func merging(_ updates: ActivationDraft) -> ActivationDraft {
        ActivationDraft(
            foodImageCandidates: updates.foodImageCandidates ?? foodImageCandidates,
            fallbackImageCandidates: updates.fallbackImageCandidates ?? fallbackImageCandidates,
            imageScanSummary: updates.imageScanSummary ?? imageScanSummary,
            selectedImageUrl: updates.selectedImageUrl ?? selectedImageUrl,
            selectionMode: updates.selectionMode ?? selectionMode,
            activationStudioProjectId: updates.activationStudioProjectId ?? activationStudioProjectId,
            videoStatus: updates.videoStatus ?? videoStatus,
            videoSkipReason: updates.videoSkipReason ?? videoSkipReason,
            videoPreviewAcknowledged: updates.videoPreviewAcknowledged ?? videoPreviewAcknowledged,
            publishStatus: updates.publishStatus ?? publishStatus,
            publishTargets: updates.publishTargets ?? publishTargets,
            publishCompletedChannels: updates.publishCompletedChannels ?? publishCompletedChannels,
            publishFailedChannels: updates.publishFailedChannels ?? publishFailedChannels,
            publishSkipReason: updates.publishSkipReason ?? publishSkipReason,
            menuPreviewAcknowledged: updates.menuPreviewAcknowledged ?? menuPreviewAcknowledged,
            finishSetupConfirmed: updates.finishSetupConfirmed ?? finishSetupConfirmed
        )
    }
}

struct OperationsDraft: Codable, Equatable {
    var existingWebsiteUrl: String?
    var googlePlaceId: String?
    var primaryForwardNumber: String?
    var normalizedForwardNumber: String?
    var orderingSiteType: String?

    init(
        existingWebsiteUrl: String? = nil,
        googlePlaceId: String? = nil,
        primaryForwardNumber: String? = nil,
        normalizedForwardNumber: String? = nil,
        orderingSiteType: String? = nil
    ) {
        self.existingWebsiteUrl = existingWebsiteUrl
        self.googlePlaceId = googlePlaceId
        self.primaryForwardNumber = primaryForwardNumber
        self.normalizedForwardNumber = normalizedForwardNumber
        self.orderingSiteType = orderingSiteType
    }
}

extension OperationsDraft {
    func merging(_ updates: OperationsDraft) -> OperationsDraft {
        OperationsDraft(
            existingWebsiteUrl: updates.existingWebsiteUrl ?? existingWebsiteUrl,
            googlePlaceId: updates.googlePlaceId ?? googlePlaceId,
            primaryForwardNumber: updates.primaryForwardNumber ?? primaryForwardNumber,
            normalizedForwardNumber: updates.normalizedForwardNumber ?? normalizedForwardNumber,
            orderingSiteType: updates.orderingSiteType ?? orderingSiteType
        )
    }
}

struct VerificationDraft: Codable, Equatable {
    var legalBusinessName: String?
    var dbaName: String?
    var ein: String?
    var businessType: String?
    var companyType: String?
    var stockExchange: String?
    var stockTicker: String?
    var repFirstName: String?
    var repLastName: String?
    var repEmail: String?
    var repPhone: String?
    var repJobTitle: String?
    var repJobPosition: String?
    var streetAddress: String?
    var streetAddress2: String?
    var city: String?
    var state: String?
    var zipCode: String?

    init(
        legalBusinessName: String? = nil,
        dbaName: String? = nil,
        ein: String? = nil,
        businessType: String? = nil,
        companyType: String? = nil,
        stockExchange: String? = nil,
        stockTicker: String? = nil,
        repFirstName: String? = nil,
        repLastName: String? = nil,
        repEmail: String? = nil,
        repPhone: String? = nil,
        repJobTitle: String? = nil,
        repJobPosition: String? = nil,
        streetAddress: String? = nil,
        streetAddress2: String? = nil,
        city: String? = nil,
        state: String? = nil,
        zipCode: String? = nil
    ) {
        self.legalBusinessName = legalBusinessName
        self.dbaName = dbaName
        self.ein = ein
        self.businessType = businessType
        self.companyType = companyType
        self.stockExchange = stockExchange
        self.stockTicker = stockTicker
        self.repFirstName = repFirstName
        self.repLastName = repLastName
        self.repEmail = repEmail
        self.repPhone = repPhone
        self.repJobTitle = repJobTitle
        self.repJobPosition = repJobPosition
        self.streetAddress = streetAddress
        self.streetAddress2 = streetAddress2
        self.city = city
        self.state = state
        self.zipCode = zipCode
    }
}

extension VerificationDraft {
    func merging(_ updates: VerificationDraft) -> VerificationDraft {
        VerificationDraft(
            legalBusinessName: updates.legalBusinessName ?? legalBusinessName,
            dbaName: updates.dbaName ?? dbaName,
            ein: updates.ein ?? ein,
            businessType: updates.businessType ?? businessType,
            companyType: updates.companyType ?? companyType,
            stockExchange: updates.stockExchange ?? stockExchange,
            stockTicker: updates.stockTicker ?? stockTicker,
            repFirstName: updates.repFirstName ?? repFirstName,
            repLastName: updates.repLastName ?? repLastName,
            repEmail: updates.repEmail ?? repEmail,
            repPhone: updates.repPhone ?? repPhone,
            repJobTitle: updates.repJobTitle ?? repJobTitle,
            repJobPosition: updates.repJobPosition ?? repJobPosition,
            streetAddress: updates.streetAddress ?? streetAddress,
            streetAddress2: updates.streetAddress2 ?? streetAddress2,
            city: updates.city ?? city,
            state: updates.state ?? state,
            zipCode: updates.zipCode ?? zipCode
        )
    }
}

struct MenuStatusSnapshot: Codable, Equatable {
    let status: String
    let itemCount: Int
    let categoryCount: Int
    let error: String?
    let startedAt: String?
    let lastSyncedAt: String?
    let websiteSlug: String?
    let unsupported: Bool
}

struct PosConnectResult: Equatable {
    let provider: POSProvider
    let flow: String?
}

enum BillingStatus: String, Equatable {
    case success
    case canceled
}

struct BillingResult: Equatable {
    let status: BillingStatus
}

struct MobileBillingPlan: Codable, Equatable, Identifiable {
    let id: String
    let name: String
    let priceMonthly: Int
    let features: [String]
    let hasCampaigns: Bool
    let hasPhone: Bool
}

struct MobileBillingPlansResponse: Codable, Equatable {
    let plans: [MobileBillingPlan]
}

struct BillingCheckoutSessionResponse: Codable, Equatable {
    let url: String
}

struct MobileAccountState: Codable, Equatable {
    struct User: Codable, Equatable {
        let id: String
        let email: String
        let firstName: String?
        let lastName: String?
        let profilePictureUrl: String?
    }

    struct Restaurant: Codable, Equatable {
        let id: String
        let name: String?
        let role: String?
        let subscriptionStatus: String?
        let subscriptionPlan: String?
    }

    struct Onboarding: Codable, Equatable {
        struct POS: Codable, Equatable {
            let connected: Bool
            let provider: String?
            let orderingSiteType: String?
            let installSource: String?
            let isCloverMarketplace: Bool
        }

        struct Website: Codable, Equatable {
            let slug: String?
            let generatedAt: String?
        }

        struct Branding: Codable, Equatable {
            let scrapedBrandData: [String: JSONValue]?
            let brandLogoPath: String?
            let brandLogoSourceUrl: String?
            let brandLogoStatus: String?
            let brandLogoError: String?
        }

        let totalSteps: Int
        let currentStep: Int
        let completed: Bool
        let websiteUrl: String?
        let googlePlaceId: String?
        let primaryForwardNumber: String?
        let requiresForwardNumber: Bool
        let verificationComplete: Bool
        let activation: ActivationDraft
        let menu: MenuStatusSnapshot
        let pos: POS
        let operations: OperationsDraft
        let verification: VerificationDraft
        let website: Website
        let branding: Branding
    }

    let user: User
    let restaurant: Restaurant
    let redirectTarget: AccountRouteTarget
    let channelConnections: SocialConnections
    let onboarding: Onboarding
}

struct StudioProjectsResponse: Codable, Equatable {
    let projects: [StudioProject]
    let quota: StudioQuotaEnvelope?
}

struct StudioProjectEnvelope: Codable, Equatable {
    let project: StudioProject
}

struct StudioProjectMutationResponse: Codable, Equatable {
    let project: StudioProject
    let quota: StudioQuotaEnvelope?
}

struct StudioQuotaEnvelope: Codable, Equatable {
    let weeklyCap: Int
    let used: Int
    let remaining: Int
    let resetAt: String
    let plan: String?

    var quota: StudioQuota {
        StudioQuota(
            weeklyCap: weeklyCap,
            used: used,
            remaining: remaining,
            resetAt: resetAt
        )
    }
}

struct StudioBriefSeed: Equatable, Codable {
    var businessObjective: String
    var tone: String
    var audience: String
    var platformFocus: String
    var additionalNotes: String
}

let studioAgentStartupRecoveryGracePeriod: TimeInterval = 90

struct StudioProject: Codable, Equatable, Identifiable {
    var id: String
    var restaurantId: String
    var createdBy: String
    var titleOverride: String?
    var inputImagePath: String
    var prompt: String?
    var templateId: String
    var caption: String
    var overlayText: String
    var selectedChannels: [SocialChannel]
    var status: StudioProjectStatus
    var agentStatus: StudioAgentStatus?
    var agentErrorCode: String? = nil
    var agentErrorMessage: String? = nil
    var agentErrorRetryable: Bool? = nil
    var agentStatusUpdatedAt: String? = nil
    var creativePackage: StudioCreativePackage?
    var sourceContextSnapshot: JSONValue?
    var entryImageSource: String?
    var agentMessages: [StudioAgentMessage]?
    var lastGenerationId: String?
    var createdAt: String
    var updatedAt: String
    var lastGeneration: StudioGeneration?
    var generationProgress: StudioGenerationProgress?
    var publications: [StudioPublication]?
    var inputImageUrl: String?
    var previewVideoUrl: String?
    var websiteUrl: String?
    var websiteCandidates: [StudioWebsiteCandidate]?
    var websiteScanSummary: JSONValue?
    var channelConnections: ProjectChannelConnections?

    var displayTitle: String {
        if let titleOverride = normalizedText(titleOverride), !titleOverride.isEmpty {
            return titleOverride
        }

        if let promptTitle = storedPromptProjectTitle(prompt), !promptTitle.isEmpty {
            return promptTitle
        }

        if let dishType = cleanedLabel(creativePackage?.imageAnalysis?.dishType, maxWords: 4),
           !dishType.isEmpty {
            return dishType
        }

        if let subjectName = cleanedLabel(creativePackage?.imageAnalysis?.subjectName, maxWords: 4),
           !subjectName.isEmpty {
            return subjectName
        }

        if let captionLead = captionLead(caption), !captionLead.isEmpty {
            return captionLead
        }

        if inputImageUrl != nil {
            return "Draft Reel"
        }

        return "New Reel"
    }

    var displaySubtitle: String {
        if let objective = creativePackage?.questionAnswers?["business_objective"], !objective.isEmpty {
            return objective
        }

        if let conceptSummary = normalizedText(creativePackage?.conceptSummary), !conceptSummary.isEmpty {
            return conceptSummary
        }

        return status.title
    }

    var updatedText: String {
        guard let updatedDate = Date.parseSettroTimestamp(updatedAt) else {
            return "Updated recently"
        }

        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .short
        return "Updated \(formatter.localizedString(for: updatedDate, relativeTo: Date()))"
    }

    var captionPreview: String {
        if let caption = normalizedText(caption), !caption.isEmpty {
            return caption
        }
        if let captionDraft = normalizedText(creativePackage?.captionDraft), !captionDraft.isEmpty {
            return captionDraft
        }
        return "Caption will appear here once Studio builds the concept."
    }

    var heroTitle: String {
        switch status {
        case .draft:
            return inputImageUrl == nil ? "Source image needed" : "Draft ready for Studio"
        case .generating:
            return "Generation in progress"
        case .ready:
            return "Draft ready"
        case .failed:
            return "Needs attention"
        case .publishing:
            return "Publishing"
        case .published:
            return "Published"
        }
    }

    var heroSubtitle: String {
        switch status {
        case .draft:
            if let summary = normalizedText(creativePackage?.conceptSummary), !summary.isEmpty {
                return summary
            }
            return inputImageUrl == nil
                ? "Upload or import a source image to start the Studio flow."
                : "Start the agent and let Studio turn this image into a concept."
        case .generating:
            return generationStatusMessage ?? "Studio is rendering the reel now."
        case .ready:
            return captionPreview
        case .failed:
            return generationFailureMessage ?? publicationFailureMessage ?? "The last run failed."
        case .publishing:
            return "Posting the approved reel to the selected channels."
        case .published:
            return publicationSummary
        }
    }

    var tags: [String] {
        var values = [status.title]
        if let entryImageSource = normalizedText(entryImageSource), !entryImageSource.isEmpty {
            values.append(entryImageSource == "website_import" ? "Website image" : "Uploaded")
        }
        return Array(values.prefix(2))
    }

    var completedSteps: [ProjectTimelineStep] {
        var steps: [ProjectTimelineStep] = []

        if inputImageUrl != nil || entryImageSource != nil {
            steps.append(.brief)
        }
        if status == .generating || status == .ready || status == .publishing || status == .published {
            steps.append(.generate)
        }
        if status == .ready || status == .publishing || status == .published {
            steps.append(.review)
        }
        if status == .published {
            steps.append(.publish)
        }

        return steps
    }

    var hasPreviewVideo: Bool {
        previewVideoUrl != nil || lastGeneration?.sourceVideoUrl != nil
    }

    var generationStatusMessage: String? {
        guard status == .generating else { return nil }
        let plan = lastGeneration?.storyboardPlan
        let phase = normalizedText(plan?.currentPhase)?.lowercased() ?? ""

        if phase == "generating_shot",
           let currentShotIndex = plan?.currentShotIndex,
           let shotCount = plan?.currentShotCount,
           currentShotIndex > 0 {
            return "Creating clip \(min(currentShotIndex, shotCount)) of \(shotCount)"
        }

        if phase == "preparing_start_frame" {
            return "Expanding source frame"
        }

        if phase == "assembling" {
            return "Stitching clips together into your final reel"
        }

        if phase == "generating_multishot" {
            return "Creating all 3 clips for your reel"
        }

        if phase == "retrying_text_artifacts" {
            return "Cleaning up video quality"
        }

        return "Creating your reel"
    }

    var generationFailureMessage: String? {
        normalizedText(lastGeneration?.failureMessage)
    }

    var publicationFailureMessage: String? {
        publications?
            .compactMap(\.failureMessage)
            .compactMap(normalizedText)
            .first
    }

    var isReadyToGenerate: Bool {
        creativePackage?.readyToGenerate == true &&
        status != .generating &&
        status != .publishing
    }

    var isAgentStartupInProgress: Bool {
        agentStatus == .analyzing || agentStatus == .collecting
    }

    var hasAgentStartupError: Bool {
        normalizedText(agentErrorMessage) != nil
    }

    var hasAgentInteractiveMessage: Bool {
        (agentMessages ?? []).contains { message in
            message.role == .assistant &&
            (message.messageType == .message || message.messageType == .action)
        }
    }

    private var isAgentStartupStateStale: Bool {
        guard let updatedAt = normalizedText(agentStatusUpdatedAt),
              let updatedDate = Date.parseSettroTimestamp(updatedAt) else {
            return true
        }

        return Date().timeIntervalSince(updatedDate) >= studioAgentStartupRecoveryGracePeriod
    }

    var requiresAgentStartupRecovery: Bool {
        status == .draft &&
        isAgentStartupInProgress &&
        !hasPreviewVideo &&
        !hasAgentStartupError &&
        isAgentStartupStateStale
    }

    var publicationState: PublicationState {
        if status == .publishing {
            return .queued
        }

        let publicationStatuses = publications?.map(\.status) ?? []
        let succeeded = publicationStatuses.filter { $0 == .succeeded }.count
        let failed = publicationStatuses.filter { $0 == .failed }.count

        if succeeded > 0 && failed > 0 {
            return .partialFailure
        }

        if succeeded > 0 && failed == 0 {
            return .success
        }

        if failed > 0 || status == .failed {
            return .failure
        }

        return .queued
    }

    var publicationSummary: String {
        let statuses = publications ?? []
        if status == .publishing {
            let pendingChannels = (
                statuses.isEmpty
                    ? selectedChannels
                    : statuses.map(\.channel)
            ).map(\.title)

            if pendingChannels.isEmpty {
                return "Publishing your selected channels."
            }

            return "Publishing to \(pendingChannels.joined(separator: " and "))."
        }

        if statuses.isEmpty {
            return "The publish request completed."
        }

        let succeededChannels = statuses
            .filter { $0.status == .succeeded }
            .map { $0.channel.title }
        let failedChannels = statuses
            .filter { $0.status == .failed }
            .map { $0.channel.title }

        if !succeededChannels.isEmpty && failedChannels.isEmpty {
            return "\(succeededChannels.joined(separator: " and ")) posted successfully."
        }

        if !succeededChannels.isEmpty && !failedChannels.isEmpty {
            return "\(succeededChannels.joined(separator: " and ")) posted. \(failedChannels.joined(separator: " and ")) need attention."
        }

        return "Publishing needs attention."
    }

    var publishResultPrimaryLink: String? {
        publications?
            .first(where: { $0.status == .succeeded })?
            .platformPermalink
    }
}

struct StudioGenerationProgress: Codable, Equatable {
    var fraction: Double
    var percent: Int
    var secondsRemaining: Int
    var estimatedCompletionAt: String
    var source: StudioGenerationProgressSource
    var confidence: StudioGenerationProgressConfidence
    var sampleCount: Int
    var calculatedAt: String
}

enum StudioGenerationProgressSource: String, Codable, Equatable {
    case historicalPhaseModel = "historical_phase_model"
}

enum StudioGenerationProgressConfidence: String, Codable, Equatable {
    case low
    case medium
    case high
}

struct ProjectChannelConnections: Codable, Equatable {
    let instagram: Bool
    let facebook: Bool
}

struct StudioCreativePackage: Codable, Equatable {
    var selectedCreativeMode: String?
    var restaurantContextSummary: String?
    var imageAnalysis: StudioImageAnalysis?
    var questionAnswers: [String: String]?
    var conceptSummary: String?
    var shotPlan: [StudioShotBeat]?
    var seedancePrompt: String?
    var captionDraft: String?
    var captionSuggestions: [String]?
    var overlayHeadlineDraft: String?
    var overlaySupportingDraft: String?
    var readyToGenerate: Bool?
    var seedancePlanningCanon: StudioSeedancePlanningCanon? = nil
    var generationPackage: StudioGenerationPackage? = nil
}

struct StudioSeedancePlanningCanon: Codable, Equatable {
    let compilerVersion: String?
    let plannerVersion: String?
}

struct StudioGenerationPackage: Codable, Equatable {
    let compilerVersion: String?
    let plannerVersion: String?
    let renderStrategy: String?
    let mainPrompt: String?
}

struct StudioImageAnalysis: Codable, Equatable {
    let subjectName: String?
    let dishType: String?
    let summary: String?
}

struct StudioShotBeat: Codable, Equatable {
    let beatId: String?
    let intent: String?
    let camera: String?
    let motion: String?
    let sensoryGoal: String?
}

struct StudioAgentMessage: Codable, Equatable, Identifiable {
    var id: String
    var projectId: String
    var restaurantId: String
    var role: StudioMessageRole
    var messageType: StudioMessageType
    var content: String
    var chips: [String]?
    var questionId: String?
    var actionId: String?
    var actionLabel: String?
    var metadata: JSONValue?
}

struct StudioGeneration: Codable, Equatable, Identifiable {
    var id: String
    var status: StudioGenerationStatus
    var sourceVideoPath: String?
    var sourceVideoUrl: String?
    var storyboardPlan: StudioStoryboardPlan?
    var failureCode: String?
    var failureMessage: String?
    var startedAt: String? = nil
    var createdAt: String
    var completedAt: String?
}

enum StudioGenerationStatus: String, Codable, Equatable {
    case queued
    case submitted
    case processing
    case succeeded
    case failed
    case timedOut = "timed_out"
}

struct StudioStoryboardPlan: Codable, Equatable {
    let currentPhase: String?
    let currentShotIndex: Int?
    let currentShotCount: Int?
}

struct StudioPublication: Codable, Equatable, Identifiable {
    var id: String
    var channel: SocialChannel
    var status: StudioPublicationStatus
    var platformPermalink: String?
    var failureCode: String?
    var failureMessage: String?
    var createdAt: String
    var completedAt: String?

    var displayState: StudioPublicationDisplayState {
        switch status {
        case .queued, .processing:
            return .pending
        case .succeeded:
            return .success
        case .failed:
            return .failure
        }
    }
}

enum StudioPublicationStatus: String, Codable, Equatable {
    case queued
    case processing
    case succeeded
    case failed
}

enum StudioPublicationDisplayState: Equatable {
    case pending
    case success
    case failure
}

struct StudioWebsiteCandidate: Codable, Equatable, Hashable, Identifiable {
    let url: String
    let kind: String?
    let label: String

    var id: String { url }

    init(url: String, kind: String? = nil, label: String) {
        self.url = url
        self.kind = kind
        self.label = label
    }
}

struct StudioInputUpload: Codable, Equatable {
    let path: String
    let signedUrl: String
    let token: String?
}

struct OnboardingActivationImageUploadResponse: Codable, Equatable {
    let imageUrl: String
}

struct StudioQueueResponse: Codable, Equatable {
    let status: String
    let jobId: String?
    let requestId: String?
    let code: String?
    let channels: [SocialChannel]?
    let quota: StudioQuotaEnvelope?
}

struct CaptionSuggestionsResponse: Codable, Equatable {
    let suggestions: [String]
}

struct SocialConnectStartResponse: Codable, Equatable {
    let url: String
}

struct FacebookNativeCompleteResponse: Codable, Equatable {
    let status: String
    let pendingSessionId: String?
}

struct FacebookPendingPagesResponse: Codable, Equatable {
    let id: String
    let provider: String
    let expiresAt: String
    let callbackTarget: String?
    let candidatePages: [FacebookPendingPage]
}

struct FacebookPendingPage: Codable, Equatable, Hashable, Identifiable {
    let id: String
    let name: String?
}

struct FacebookPageSelectionResponse: Codable, Equatable {
    let success: Bool
    let redirectUrl: String?
}

struct StudioPublishPreflightCheck: Equatable, Identifiable {
    let id: String
    let title: String
    let isPassing: Bool
}

struct StudioPublishPreflightState: Equatable {
    let checks: [StudioPublishPreflightCheck]
    let blockedChannels: [SocialChannel]
    let canPublish: Bool
    let primaryBlockReason: String?
}

private func normalizedText(_ value: String?) -> String? {
    let normalized = String(value ?? "")
        .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        .trimmingCharacters(in: .whitespacesAndNewlines)
    return normalized.isEmpty ? nil : normalized
}

private func storedPromptProjectTitle(_ prompt: String?) -> String? {
    guard
        let prompt,
        let data = prompt.data(using: .utf8),
        let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else {
        return nil
    }

    return normalizedText(object["project_title"] as? String)
}

private func cleanedLabel(_ value: String?, maxWords: Int) -> String? {
    guard let value = normalizedText(value) else { return nil }

    let sanitized = value
        .replacingOccurrences(
            of: "\\b(?:close[\\s-]?up|macro)\\s+of\\b",
            with: "",
            options: .regularExpression
        )
        .replacingOccurrences(
            of: "\\b(?:video|reel|ad|commercial|content|clip|shot|moment)\\b",
            with: "",
            options: .regularExpression
        )
        .replacingOccurrences(of: "[|•]+", with: " ", options: .regularExpression)
        .replacingOccurrences(of: "[^\\w\\s'-]", with: " ", options: .regularExpression)
        .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        .trimmingCharacters(in: .whitespacesAndNewlines)

    let withoutLeadArticle = sanitized.replacingOccurrences(
        of: "^(a|an|the)\\s+",
        with: "",
        options: .regularExpression
    )

    let words = withoutLeadArticle
        .split(separator: " ")
        .map(String.init)
        .prefix(maxWords)
    guard !words.isEmpty else { return nil }

    return words
        .map { word in
            let lower = word.lowercased()
            return lower.prefix(1).uppercased() + lower.dropFirst()
        }
        .joined(separator: " ")
}

private func captionLead(_ caption: String?) -> String? {
    guard let caption = normalizedText(caption) else { return nil }

    let head = caption
        .components(separatedBy: CharacterSet(charactersIn: ".!?"))
        .first?
        .replacingOccurrences(of: "\\bat\\s+[^.?!]+$", with: "", options: .regularExpression)
        .replacingOccurrences(
            of: "\\b(?:built|designed|made|crafted|optimized|engineered)\\s+to\\b.*$",
            with: "",
            options: .regularExpression
        )
        .trimmingCharacters(in: .whitespacesAndNewlines)

    return cleanedLabel(head, maxWords: 5)
}

extension StudioProject {
    func publishPreflight(
        selectedChannels: [SocialChannel],
        socialConnections: SocialConnections
    ) -> StudioPublishPreflightState {
        let validChannels = Array(NSOrderedSet(array: selectedChannels).array as? [SocialChannel] ?? [])
        let blockedChannels = validChannels.filter { channel in
            let connection: SocialConnection = switch channel {
            case .instagram:
                socialConnections.instagram
            case .facebook:
                socialConnections.facebook
            }
            return !connection.connected || connection.needsReconnect
        }

        let checks = [
            StudioPublishPreflightCheck(
                id: "publishable_video",
                title: "Generated video is ready",
                isPassing: hasPreviewVideo
            ),
            StudioPublishPreflightCheck(
                id: "channel_selected",
                title: "At least one channel is selected",
                isPassing: !validChannels.isEmpty
            ),
            StudioPublishPreflightCheck(
                id: "channel_connected",
                title: "Selected channels are connected",
                isPassing: !validChannels.isEmpty && blockedChannels.isEmpty
            ),
            StudioPublishPreflightCheck(
                id: "project_idle",
                title: "Project is not generating or publishing",
                isPassing: status != .generating && status != .publishing
            ),
        ]

        let primaryBlockReason: String?
        if !checks[0].isPassing {
            primaryBlockReason = "Generate a video successfully before publishing."
        } else if !checks[1].isPassing {
            primaryBlockReason = "Select at least one destination before publishing."
        } else if !checks[2].isPassing {
            if blockedChannels.count == 1, let first = blockedChannels.first {
                primaryBlockReason = "Reconnect \(first.title) before publishing."
            } else {
                primaryBlockReason = "Reconnect the selected channels before publishing."
            }
        } else if status == .publishing {
            primaryBlockReason = "Publishing is already in progress."
        } else if status == .generating {
            primaryBlockReason = "Generation is still running."
        } else {
            primaryBlockReason = nil
        }

        return StudioPublishPreflightState(
            checks: checks,
            blockedChannels: blockedChannels,
            canPublish: checks.allSatisfy(\.isPassing),
            primaryBlockReason: primaryBlockReason
        )
    }
}

extension Date {
    static func parseSettroTimestamp(_ value: String) -> Date? {
        let formatterWithFractionalSeconds = ISO8601DateFormatter()
        formatterWithFractionalSeconds.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatterWithFractionalSeconds.date(from: value) {
            return date
        }

        let formatterWithoutFractionalSeconds = ISO8601DateFormatter()
        formatterWithoutFractionalSeconds.formatOptions = [.withInternetDateTime]
        return formatterWithoutFractionalSeconds.date(from: value)
    }
}
