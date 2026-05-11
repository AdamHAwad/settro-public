import Foundation

enum PreviewFixtures {
    static let session = MobileSession(
        user: .init(
            id: "owner_1",
            email: "owner@harborhearth.com",
            firstName: "Avery",
            lastName: "Cole",
            profilePictureUrl: nil
        ),
        restaurant: .init(
            id: "restaurant_1",
            name: "Harbor Hearth",
            role: "owner",
            subscriptionStatus: "active",
            subscriptionPlan: "growth"
        ),
        studio: .init(
            plan: "growth",
            quota: .init(weeklyCap: 2, used: 1, remaining: 1, resetAt: "2026-04-08T12:00:00Z")
        ),
        channelConnections: socialConnections
    )

    static let socialConnections = SocialConnections(
        instagram: .init(
            connected: true,
            displayName: "@harborhearth",
            needsReconnect: false,
            accountId: "ig_123",
            businessAccountId: "biz_123",
            pageId: nil
        ),
        facebook: .init(
            connected: false,
            displayName: "Harbor Hearth Dining Room",
            needsReconnect: true,
            accountId: nil,
            businessAccountId: nil,
            pageId: "fb_987"
        )
    )

    static let briefSeed = StudioBriefSeed(
        businessObjective: "Promote a dish",
        tone: "Luxe Premium",
        audience: "Local regulars",
        platformFocus: "Instagram first",
        additionalNotes: "Keep the atmosphere warm and premium."
    )

    static let draftProject = makeProject(
        id: "project_resume",
        status: .draft,
        agentStatus: .readyToGenerate,
        titleOverride: "Truffle Burrata Pizza",
        caption: "Hot stone, glossy burrata, and a table that fills itself.",
        inputImageUrl: "https://images.example.com/truffle-burrata.jpg",
        previewVideoUrl: nil,
        entryImageSource: "studio_upload",
        selectedChannels: [.instagram, .facebook],
        websiteCandidates: [
            .init(url: "https://images.example.com/burrata-hero.jpg", label: "Food"),
            .init(url: "https://images.example.com/dining-room.jpg", label: "Fallback"),
        ],
        agentMessages: [
            .init(
                id: "msg_1",
                projectId: "project_resume",
                restaurantId: "restaurant_1",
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
                id: "msg_2",
                projectId: "project_resume",
                restaurantId: "restaurant_1",
                role: .assistant,
                messageType: .action,
                content: "The concept is set. Generate when you’re ready.",
                chips: ["Adjust Tone", "Shorter Caption", "Generate"],
                questionId: nil,
                actionId: "generate",
                actionLabel: "Generate",
                metadata: nil
            ),
        ],
        lastGeneration: nil,
        publications: []
    )

    static let generatingProject = makeProject(
        id: "project_generating",
        status: .generating,
        agentStatus: .generating,
        titleOverride: "Honey Heat Wings",
        caption: "Sticky glaze. Fast cuts. The special people ask about twice.",
        inputImageUrl: "https://images.example.com/honey-heat.jpg",
        previewVideoUrl: nil,
        entryImageSource: "studio_upload",
        selectedChannels: [.instagram],
        websiteCandidates: [],
        agentMessages: [],
        lastGeneration: .init(
            id: "gen_1",
            status: .processing,
            sourceVideoPath: nil,
            sourceVideoUrl: nil,
            storyboardPlan: .init(currentPhase: "generating_multishot", currentShotIndex: 2, currentShotCount: 3),
            failureCode: nil,
            failureMessage: nil,
            startedAt: "2026-04-04T17:59:00Z",
            createdAt: "2026-04-04T18:00:00Z",
            completedAt: nil
        ),
        generationProgress: .init(
            fraction: 0.15,
            percent: 15,
            secondsRemaining: 180,
            estimatedCompletionAt: "2026-04-04T18:03:00Z",
            source: .historicalPhaseModel,
            confidence: .medium,
            sampleCount: 12,
            calculatedAt: "2026-04-04T18:00:00Z"
        ),
        publications: []
    )

    static let readyProject = makeProject(
        id: "project_ready",
        status: .ready,
        agentStatus: .postGenerate,
        titleOverride: "Espresso Tiramisu",
        caption: "Soft finish, bitter espresso edge, and a dining room that stays warm after dark.",
        inputImageUrl: "https://images.example.com/tiramisu.jpg",
        previewVideoUrl: "https://videos.example.com/tiramisu.mp4",
        entryImageSource: "website_import",
        selectedChannels: [.instagram, .facebook],
        websiteCandidates: [],
        agentMessages: [],
        lastGeneration: .init(
            id: "gen_2",
            status: .succeeded,
            sourceVideoPath: "restaurant_1/project_ready/output.mp4",
            sourceVideoUrl: "https://videos.example.com/tiramisu.mp4",
            storyboardPlan: .init(currentPhase: "assembling", currentShotIndex: nil, currentShotCount: 3),
            failureCode: nil,
            failureMessage: nil,
            startedAt: "2026-04-04T17:00:00Z",
            createdAt: "2026-04-04T17:00:00Z",
            completedAt: "2026-04-04T17:06:00Z"
        ),
        publications: []
    )

    static let publishedProject = makeProject(
        id: "project_published",
        status: .published,
        agentStatus: .postGenerate,
        titleOverride: "Cedar Salmon Plate",
        caption: "Smoke, citrus, and the kind of Friday table that disappears by 6 PM.",
        inputImageUrl: "https://images.example.com/salmon.jpg",
        previewVideoUrl: "https://videos.example.com/salmon.mp4",
        entryImageSource: "studio_upload",
        selectedChannels: [.instagram, .facebook],
        websiteCandidates: [],
        agentMessages: [],
        lastGeneration: .init(
            id: "gen_3",
            status: .succeeded,
            sourceVideoPath: "restaurant_1/project_published/output.mp4",
            sourceVideoUrl: "https://videos.example.com/salmon.mp4",
            storyboardPlan: nil,
            failureCode: nil,
            failureMessage: nil,
            startedAt: "2026-04-04T16:00:00Z",
            createdAt: "2026-04-04T16:00:00Z",
            completedAt: "2026-04-04T16:04:00Z"
        ),
        publications: [
            .init(
                id: "pub_1",
                channel: .instagram,
                status: .succeeded,
                platformPermalink: "https://instagram.com/p/example",
                failureCode: nil,
                failureMessage: nil,
                createdAt: "2026-04-04T16:05:00Z",
                completedAt: "2026-04-04T16:06:00Z"
            ),
            .init(
                id: "pub_2",
                channel: .facebook,
                status: .failed,
                platformPermalink: nil,
                failureCode: "channel_not_connected",
                failureMessage: "Reconnect Facebook before retrying.",
                createdAt: "2026-04-04T16:05:00Z",
                completedAt: "2026-04-04T16:06:00Z"
            ),
        ]
    )

    static let projects: [StudioProject] = [
        draftProject,
        generatingProject,
        readyProject,
        publishedProject,
    ]

    static func project(id: String) -> StudioProject {
        projects.first(where: { $0.id == id }) ?? draftProject
    }

    static func projectListResponse() -> StudioProjectsResponse {
        StudioProjectsResponse(
            projects: projects,
            quota: .init(
                weeklyCap: 2,
                used: 1,
                remaining: 1,
                resetAt: "2026-04-08T12:00:00Z",
                plan: "growth"
            )
        )
    }

    private static func makeProject(
        id: String,
        status: StudioProjectStatus,
        agentStatus: StudioAgentStatus?,
        titleOverride: String,
        caption: String,
        inputImageUrl: String?,
        previewVideoUrl: String?,
        entryImageSource: String?,
        selectedChannels: [SocialChannel],
        websiteCandidates: [StudioWebsiteCandidate],
        agentMessages: [StudioAgentMessage],
        lastGeneration: StudioGeneration?,
        generationProgress: StudioGenerationProgress? = nil,
        publications: [StudioPublication]
    ) -> StudioProject {
        StudioProject(
            id: id,
            restaurantId: "restaurant_1",
            createdBy: "owner_1",
            titleOverride: titleOverride,
            inputImagePath: "restaurant_1/\(id)/input.jpg",
            prompt: "{\"project_title\":\"\(titleOverride)\"}",
            templateId: "signature-dock",
            caption: caption,
            overlayText: "Tonight only",
            selectedChannels: selectedChannels,
            status: status,
            agentStatus: agentStatus,
            creativePackage: .init(
                selectedCreativeMode: "Luxe Premium",
                restaurantContextSummary: "Upscale neighborhood dining room with warm lighting.",
                imageAnalysis: .init(
                    subjectName: titleOverride,
                    dishType: titleOverride,
                    summary: "Premium plated dish with glossy highlights."
                ),
                questionAnswers: [
                    "business_objective": "Promote a dish",
                    "platform_focus": "Instagram first",
                ],
                conceptSummary: "Open tight on the hero dish, then widen into the dining-room reveal.",
                shotPlan: [
                    .init(
                        beatId: "beat_1",
                        intent: "Show the glossy finish",
                        camera: "macro",
                        motion: "slow push",
                        sensoryGoal: "Rich texture"
                    ),
                ],
                seedancePrompt: "Render a premium food reel",
                captionDraft: caption,
                captionSuggestions: [
                    "Glossy finish, warm light, full room.",
                    "The plate that sells the table.",
                ],
                overlayHeadlineDraft: "Tonight only",
                overlaySupportingDraft: "Order now",
                readyToGenerate: status != .draft || inputImageUrl != nil
            ),
            sourceContextSnapshot: .object([
                "source_type": .string(entryImageSource ?? "studio_upload"),
            ]),
            entryImageSource: entryImageSource,
            agentMessages: agentMessages,
            lastGenerationId: lastGeneration?.id,
            createdAt: "2026-04-04T15:00:00Z",
            updatedAt: "2026-04-04T18:15:00Z",
            lastGeneration: lastGeneration,
            generationProgress: generationProgress,
            publications: publications,
            inputImageUrl: inputImageUrl,
            previewVideoUrl: previewVideoUrl,
            websiteUrl: "https://harborhearth.com",
            websiteCandidates: websiteCandidates,
            websiteScanSummary: .object([
                "total_images": .number(12),
            ]),
            channelConnections: .init(instagram: true, facebook: false)
        )
    }
}
