import AVFoundation
import OSLog
import SwiftUI
import UIKit

// MARK: - Agent Chat

struct AgentChatView: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @State private var messageText = ""
    @State private var isSending = false
    @State private var isAutoStarting = false
    @FocusState private var isInputFocused: Bool
    private let logger = Logger(
        subsystem: "com.settro.SettroStudioMobile",
        category: "studio_agent"
    )

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    private var messages: [StudioAgentMessage] {
        project?.agentMessages ?? []
    }

    private var pendingResponse: AgentPendingResponse? {
        appModel.pendingAgentResponse(for: projectID)
    }

    private var pendingSourcePreview: PendingSourcePreview? {
        appModel.pendingSourcePreview(for: projectID)
    }

    private var projectError: String? {
        appModel.projectError(for: projectID)
    }

    private var startupTaskID: String {
        let agentStatus = project?.agentStatus?.rawValue ?? "none"
        let messageCount = messages.count
        let pendingKind = pendingResponse?.kind == .startup ? "startup" : "none"
        let errorKey = projectError ?? "none"
        return "\(agentStatus)|\(messageCount)|\(pendingKind)|\(errorKey)"
    }

    private var hasInteractiveMessage: Bool {
        project?.hasAgentInteractiveMessage == true
    }

    private var shouldShowStartupState: Bool {
        guard project?.hasAgentStartupError != true else { return false }
        return pendingResponse == nil &&
            (
                messages.isEmpty ||
                (
                    project?.isAgentStartupInProgress == true &&
                    !hasInteractiveMessage
                )
            )
    }

    private var isStartupPending: Bool {
        pendingResponse?.kind == .startup ||
        isAutoStarting ||
        project?.isAgentStartupInProgress == true
    }

    private var shouldShowProjectErrorBanner: Bool {
        projectError != nil && !shouldShowStartupState
    }

    private var isInputDisabled: Bool {
        isSending || isStartupPending || !hasInteractiveMessage
    }

    private var pendingResponseKindLabel: String {
        switch pendingResponse?.kind {
        case .startup:
            return "startup"
        case .reply:
            return "reply"
        case .none:
            return "none"
        }
    }

    private func trace(_ scope: String, details: String) {
        logger.notice(
            "\(studioAgentTraceMessage(scope: scope, details: details), privacy: .public)"
        )
    }

    private func traceError(_ scope: String, error: Error, details: String = "") {
        let suffix = details.isEmpty ? "" : " \(details)"
        logger.error(
            "\(studioAgentTraceMessage(scope: scope, details: "projectID=\(projectID) error=\(error.localizedDescription)\(suffix)"), privacy: .public)"
        )
    }

    private func projectSnapshot(_ project: StudioProject?) -> String {
        let pendingKind = pendingResponseKindLabel
        let autoStarting = isAutoStarting ? "true" : "false"
        let task = startupTaskID
        return "\(studioAgentTraceProjectSnapshot(project)) pendingKind=\(pendingKind) autoStarting=\(autoStarting) startupTaskID=\(task)"
    }

    private func shouldAttemptRecovery(using statusUpdatedAt: String?) -> Bool {
        guard let statusUpdatedAt,
              let updatedDate = Date.parseSettroTimestamp(statusUpdatedAt) else {
            return true
        }

        return Date().timeIntervalSince(updatedDate) >= studioAgentStartupRecoveryGracePeriod
    }

    var body: some View {
        VStack(spacing: 0) {
            // Message stream
            ScrollViewReader { proxy in
                ScrollView(showsIndicators: false) {
                    LazyVStack(spacing: SettroTheme.Spacing.lg) {
                        if let pendingSourcePreview {
                            AgentImagePreview(preview: pendingSourcePreview)
                                .padding(.top, SettroTheme.Spacing.sm)
                        } else if let imageURL = project?.inputImageUrl {
                            AgentImagePreview(url: imageURL)
                                .padding(.top, SettroTheme.Spacing.sm)
                        }

                        if shouldShowProjectErrorBanner, let projectError {
                            SettroErrorBanner(message: projectError)
                        }

                        if shouldShowStartupState {
                            AgentStartupStateCard(
                                isLoading: true,
                                detailMessage: projectError == nil
                                    ? "We’re restoring your first planning response."
                                    : "We hit a temporary planning issue and are restoring your first planning response."
                            )
                        }

                        ForEach(messages) { message in
                            AgentMessageBubble(message: message, onChipTap: sendChip)
                        }

                        if let pendingResponse {
                            AgentThinkingIndicator(text: pendingResponse.phrase)
                        }

                        // Scroll anchor
                        Color.clear
                            .frame(height: 1)
                            .id("bottom")
                    }
                    .padding(.horizontal, SettroTheme.Spacing.lg)
                    .padding(.top, SettroTheme.Spacing.sm)
                    .padding(.bottom, SettroTheme.Spacing.xxl)
                }
                .contentMargins(.top, SettroTheme.Spacing.xl, for: .scrollContent)
                .settroScreen(glow: true)
                .onChange(of: messages.count) { _, _ in
                    withAnimation(SettroTheme.Motion.gentle) {
                        proxy.scrollTo("bottom", anchor: .bottom)
                    }
                }
                .onChange(of: pendingResponse?.phrase) { _, _ in
                    withAnimation(SettroTheme.Motion.gentle) {
                        proxy.scrollTo("bottom", anchor: .bottom)
                    }
                }
            }

            // Generate action bar (when ready)
            if project?.isReadyToGenerate == true && !isStartupPending {
                GenerateActionBar(onGenerate: generate)
            }

            // Chat input bar
            AgentInputBar(
                text: $messageText,
                isSending: isInputDisabled,
                isFocused: $isInputFocused,
                onSend: sendMessage
            )
        }
        .navigationTitle("Studio Agent")
        .navigationBarTitleDisplayMode(.inline)
        .accessibilityIdentifier("agent.chat")
        .task(id: startupTaskID) {
            trace("view.task.begin", details: projectSnapshot(project))
            await autoStartIfNeeded()
            await pollStartupIfNeeded()
        }
    }

    /// Auto-start the agent with a default brief when entering chat for the first time.
    private func autoStartIfNeeded() async {
        guard let project else {
            trace("view.auto_start.skip", details: "projectID=\(projectID) reason=missing_project")
            return
        }

        guard pendingResponse?.kind != .startup,
              !project.hasAgentStartupError,
              !project.hasAgentInteractiveMessage,
              project.agentStatus == nil ||
              project.agentStatus == .idle ||
              project.requiresAgentStartupRecovery
        else {
            trace("view.auto_start.skip", details: "\(projectSnapshot(project))")
            return
        }

        isAutoStarting = true
        trace("view.auto_start.begin", details: projectSnapshot(project))
        defer {
            isAutoStarting = false
            trace("view.auto_start.end", details: "projectID=\(projectID)")
        }

        do {
            let recoveredProject = try await appModel.retryAgentStartup(projectID: projectID)
            trace("view.auto_start.result", details: projectSnapshot(recoveredProject))
        } catch {
            traceError("view.auto_start.error", error: error)
        }
    }

    private func latestAssistantMessageID(from project: StudioProject?) -> String? {
        project?.agentMessages?
            .reversed()
            .first(where: { message in
                message.role == .assistant &&
                (message.messageType == .message || message.messageType == .action)
            })?
            .id
    }

    private func pollStartupIfNeeded() async {
        guard let project,
              project.isAgentStartupInProgress,
              !project.hasAgentStartupError
        else {
            trace("view.poll.skip", details: projectSnapshot(project))
            return
        }

        var observedAssistantMessageID = latestAssistantMessageID(from: project)
        var consecutiveRefreshFailures = 0
        var lastObservedStatusUpdatedAt = project.agentStatusUpdatedAt
        trace("view.poll.begin", details: projectSnapshot(project))

        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else {
                trace("view.poll.cancelled", details: "projectID=\(projectID)")
                return
            }

            do {
                let refreshedProject = try await appModel.refreshProject(projectID: projectID)
                consecutiveRefreshFailures = 0
                lastObservedStatusUpdatedAt = refreshedProject.agentStatusUpdatedAt
                trace("view.poll.refresh", details: projectSnapshot(refreshedProject))
                if refreshedProject.requiresAgentStartupRecovery {
                    trace("view.poll.recovery_required", details: projectSnapshot(refreshedProject))
                    do {
                        let recoveredProject = try await appModel.retryAgentStartup(projectID: projectID)
                        lastObservedStatusUpdatedAt = recoveredProject.agentStatusUpdatedAt
                        trace("view.poll.recovery_result", details: projectSnapshot(recoveredProject))
                        if recoveredProject.hasAgentStartupError ||
                            recoveredProject.hasAgentInteractiveMessage ||
                            !recoveredProject.isAgentStartupInProgress {
                            return
                        }
                        continue
                    } catch {
                        traceError("view.poll.recovery_error", error: error)
                        return
                    }
                }

                if refreshedProject.hasAgentStartupError || !refreshedProject.isAgentStartupInProgress {
                    trace("view.poll.exit_terminal_state", details: projectSnapshot(refreshedProject))
                    return
                }

                let latestAssistantMessageID = latestAssistantMessageID(from: refreshedProject)
                if let observedAssistantMessageID {
                    if latestAssistantMessageID != nil && latestAssistantMessageID != observedAssistantMessageID {
                        trace("view.poll.exit_new_assistant_message", details: projectSnapshot(refreshedProject))
                        return
                    }
                } else if latestAssistantMessageID != nil {
                    trace("view.poll.exit_first_assistant_message", details: projectSnapshot(refreshedProject))
                    return
                }
            } catch {
                consecutiveRefreshFailures += 1
                let recoveryDue = shouldAttemptRecovery(using: lastObservedStatusUpdatedAt)
                traceError(
                    "view.poll.refresh_error",
                    error: error,
                    details: "consecutiveFailures=\(consecutiveRefreshFailures) recoveryDue=\(recoveryDue)"
                )
                if recoveryDue {
                    do {
                        let recoveredProject = try await appModel.retryAgentStartup(projectID: projectID)
                        observedAssistantMessageID = latestAssistantMessageID(from: recoveredProject)
                        lastObservedStatusUpdatedAt = recoveredProject.agentStatusUpdatedAt
                        consecutiveRefreshFailures = 0
                        trace("view.poll.refresh_error_recovery_result", details: projectSnapshot(recoveredProject))
                        if recoveredProject.hasAgentStartupError ||
                            recoveredProject.hasAgentInteractiveMessage ||
                            !recoveredProject.isAgentStartupInProgress {
                            return
                        }
                    } catch {
                        traceError("view.poll.refresh_error_recovery_failed", error: error)
                    }
                }
            }
        }
    }

    private func sendMessage() {
        let text = messageText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !isInputDisabled else { return }
        messageText = ""
        isSending = true
        Task {
            defer { isSending = false }
            _ = try? await appModel.sendAgentMessage(projectID: projectID, text: text)
        }
    }

    private func sendChip(_ chipText: String) {
        guard !isInputDisabled else { return }
        isSending = true
        Task {
            defer { isSending = false }
            // sendAgentMessage handles optimistic insert
            _ = try? await appModel.sendAgentMessage(projectID: projectID, text: chipText)
        }
    }

    private func generate() {
        Task {
            do {
                _ = try await appModel.generateProject(projectID: projectID)
                appModel.continueToGeneration(for: projectID)
            } catch {
                // AppModel persists the user-visible project error for this failure.
            }
        }
    }
}

// MARK: - Agent Chat Subviews

private struct AgentImagePreview: View {
    private let source: PendingSourcePreview.Source

    init(url: String) {
        self.source = .remoteURL(url)
    }

    init(preview: PendingSourcePreview) {
        self.source = preview.source
    }

    var body: some View {
        previewContent
            .frame(height: 80)
            .frame(width: 120)
            .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous))
            .shadow(
                color: SettroTheme.Shadows.cardColor,
                radius: 8,
                y: 4
            )
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var previewContent: some View {
        switch source {
        case .remoteURL(let url):
            SettroHeroImage(url: url)
        case .localImageData(let data):
            if let image = UIImage(data: data) {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } else {
                SettroHeroImage(url: nil)
            }
        }
    }
}

private struct AgentMessageBubble: View {
    let message: StudioAgentMessage
    let onChipTap: (String) -> Void
    @State private var appeared = false

    var body: some View {
        VStack(alignment: alignment, spacing: SettroTheme.Spacing.md) {
            if message.messageType == .status {
                statusView
            } else {
                contentBubble
            }

            if let chips = message.chips, !chips.isEmpty {
                chipRow(chips)
            }
        }
        .frame(maxWidth: .infinity, alignment: frameAlignment)
        .opacity(appeared ? 1 : 0)
        .offset(y: appeared ? 0 : 12)
        .onAppear {
            withAnimation(SettroTheme.Motion.interactive) {
                appeared = true
            }
        }
    }

    private var alignment: HorizontalAlignment {
        message.role == .user ? .trailing : .leading
    }

    private var frameAlignment: Alignment {
        message.role == .user ? .trailing : .leading
    }

    private var statusView: some View {
        HStack(spacing: SettroTheme.Spacing.sm) {
            Circle()
                .fill(SettroTheme.ColorPalette.accent.opacity(0.5))
                .frame(width: 5, height: 5)

            Text(message.content)
                .font(SettroTheme.Typography.caption)
                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
        }
        .padding(.horizontal, SettroTheme.Spacing.md)
        .padding(.vertical, SettroTheme.Spacing.sm)
    }

    private var contentBubble: some View {
        Text(message.content)
            .font(SettroTheme.Typography.body)
            .foregroundStyle(SettroTheme.ColorPalette.primaryText)
            .lineSpacing(2)
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.vertical, SettroTheme.Spacing.md)
            .background(
                message.role == .user
                    ? SettroTheme.ColorPalette.accent.opacity(0.15)
                    : SettroTheme.ColorPalette.surface
            )
            .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
            .shadow(
                color: message.role == .user ? Color.clear : SettroTheme.Shadows.cardColor,
                radius: 8,
                y: 4
            )
            .frame(maxWidth: 300, alignment: frameAlignment)
    }

    private func chipRow(_ chips: [String]) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: SettroTheme.Spacing.sm) {
                ForEach(chips, id: \.self) { chip in
                    if chip.lowercased() == "generate" {
                        EmptyView()
                    } else {
                        Button(chip) { onChipTap(chip) }
                            .font(SettroTheme.Typography.captionMedium)
                            .tracking(SettroTheme.Tracking.wide)
                            .foregroundStyle(SettroTheme.ColorPalette.accent)
                            .padding(.horizontal, SettroTheme.Spacing.lg)
                            .padding(.vertical, 10)
                            .background(SettroTheme.ColorPalette.accentMuted)
                            .clipShape(Capsule())
                            .overlay(
                                Capsule()
                                    .strokeBorder(SettroTheme.ColorPalette.accent.opacity(0.15), lineWidth: 1)
                            )
                    }
                }
            }
        }
    }
}

private struct AgentStartupStateCard: View {
    let isLoading: Bool
    let detailMessage: String

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
            if isLoading {
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                    HStack(spacing: SettroTheme.Spacing.md) {
                        ProgressView()
                            .tint(SettroTheme.ColorPalette.accent)

                        VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                            Text("Preparing Studio Agent")
                                .font(SettroTheme.Typography.bodyMedium)
                                .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                            Text(detailMessage)
                                .font(SettroTheme.Typography.caption)
                                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        }
                    }
                }
            }
        }
        .padding(SettroTheme.Spacing.lg)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(SettroTheme.ColorPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
        .shadow(color: SettroTheme.Shadows.cardColor, radius: 8, y: 4)
    }
}

private struct GenerateActionBar: View {
    let onGenerate: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            SettroGradientDivider()

            Button("Generate Reel", action: onGenerate)
                .buttonStyle(SettroButton(variant: .primary))
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.vertical, SettroTheme.Spacing.lg)
        }
        .background(SettroTheme.ColorPalette.surface)
    }
}

/// Warm, premium chat input — rounded container with accent send button
private struct AgentInputBar: View {
    @Binding var text: String
    let isSending: Bool
    var isFocused: FocusState<Bool>.Binding
    let onSend: () -> Void

    private var canSend: Bool {
        !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !isSending
    }

    var body: some View {
        VStack(spacing: 0) {
            SettroGradientDivider()

            HStack(alignment: .bottom, spacing: SettroTheme.Spacing.md) {
                // Text field in a pill container
                HStack(spacing: 0) {
                    TextField("Message Studio Agent...", text: $text, axis: .vertical)
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                        .lineLimit(1...5)
                        .tint(SettroTheme.ColorPalette.accent)
                        .focused(isFocused)
                        .onSubmit(onSend)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.vertical, SettroTheme.Spacing.md)
                .background(SettroTheme.ColorPalette.surfaceElevated)
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .strokeBorder(
                            isFocused.wrappedValue
                                ? SettroTheme.ColorPalette.accent.opacity(0.3)
                                : SettroTheme.ColorPalette.accent.opacity(0.08),
                            lineWidth: 1
                        )
                )
                .animation(SettroTheme.Motion.quick, value: isFocused.wrappedValue)

                // Send button — warm accent circle
                Button(action: onSend) {
                    ZStack {
                        Circle()
                            .fill(
                                canSend
                                    ? SettroTheme.ColorPalette.accent
                                    : SettroTheme.ColorPalette.surfaceElevated
                            )
                            .frame(width: 36, height: 36)
                            .shadow(
                                color: canSend
                                    ? SettroTheme.ColorPalette.accent.opacity(0.25)
                                    : Color.clear,
                                radius: 8,
                                y: 2
                            )

                        Image(systemName: "arrow.up")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(
                                canSend
                                    ? SettroTheme.ColorPalette.background
                                    : SettroTheme.ColorPalette.tertiaryText
                            )
                    }
                    .animation(SettroTheme.Motion.interactive, value: canSend)
                }
                .disabled(!canSend)
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.vertical, SettroTheme.Spacing.md)
        }
        .background(SettroTheme.ColorPalette.surface)
    }
}

private enum AgentThinkingPhase: CaseIterable {
    case left
    case centerLeft
    case right
    case centerRight

    var xOffset: CGFloat {
        switch self {
        case .left:
            return -7
        case .centerLeft, .centerRight:
            return 0
        case .right:
            return 7
        }
    }

    var opacity: Double {
        switch self {
        case .centerLeft, .centerRight:
            return 1
        case .left, .right:
            return 0.68
        }
    }
}

/// Lightweight assistant-status row for startup and reply latency.
private struct AgentThinkingIndicator: View {
    let text: String

    var body: some View {
        HStack(spacing: SettroTheme.Spacing.sm) {
            ForEach(0..<3, id: \.self) { _ in
                Circle()
                    .fill(SettroTheme.ColorPalette.tertiaryText.opacity(0.65))
                    .frame(width: 6, height: 6)
            }

            Text(text)
                .font(SettroTheme.Typography.caption)
                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
        }
        .padding(.horizontal, SettroTheme.Spacing.lg)
        .padding(.vertical, SettroTheme.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .phaseAnimator(AgentThinkingPhase.allCases) { content, phase in
            content
                .offset(x: phase.xOffset)
                .opacity(phase.opacity)
        } animation: { _ in
            .easeInOut(duration: 0.55)
        }
        .accessibilityLabel(text)
    }
}

// MARK: - Generation Status

struct GenerationStatusView: View {
    let projectID: String
    let readyActionTitle: String
    let onReadyAction: (() -> Void)?
    let isReadyActionDisabled: Bool
    @Environment(AppModel.self) private var appModel
    @State private var error: String?
    @State private var pulseGlow = false
    /// Tracks whether we've seen the ready transition (for unblur animation)
    @State private var hasTransitionedToReady = false

    init(
        projectID: String,
        readyActionTitle: String = "Review Draft",
        onReadyAction: (() -> Void)? = nil,
        isReadyActionDisabled: Bool = false
    ) {
        self.projectID = projectID
        self.readyActionTitle = readyActionTitle
        self.onReadyAction = onReadyAction
        self.isReadyActionDisabled = isReadyActionDisabled
    }

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    private var navigationTitle: String {
        generationNavigationTitle(
            projectStatus: project?.status,
            hasTransitionedToReady: hasTransitionedToReady
        )
    }

    var body: some View {
        ZStack {
            SettroTheme.ColorPalette.background.ignoresSafeArea()

            // Warm glow for generating state
            if project?.status == .generating {
                RadialGradient(
                    colors: [
                        SettroTheme.ColorPalette.accent.opacity(pulseGlow ? 0.06 : 0.02),
                        Color.clear
                    ],
                    center: .center,
                    startRadius: 40,
                    endRadius: 300
                )
                .ignoresSafeArea()
                .animation(
                    .easeInOut(duration: 2.5).repeatForever(autoreverses: true),
                    value: pulseGlow
                )
            }

            if project?.status == .failed {
                // Failed — centered with actions at bottom
                VStack(spacing: SettroTheme.Spacing.section) {
                    Spacer()
                    GenerationFailedContent(project: project)
                    Spacer()
                    VStack(spacing: SettroTheme.Spacing.md) {
                        if let error {
                            SettroErrorBanner(message: error)
                        }
                        Button("Try Again") {
                            appModel.continueToAgent(for: projectID)
                        }
                        .buttonStyle(SettroButton(variant: .primary))
                    }
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.bottom, SettroTheme.Spacing.section)
            } else if project?.status == .ready || hasTransitionedToReady {
                // Ready — seamless video reveal
                GenerationReadyContent(
                    project: project,
                    hasTransitionedToReady: $hasTransitionedToReady,
                    readyActionTitle: readyActionTitle,
                    onReadyAction: onReadyAction ?? {
                        appModel.continueToDraftReview(for: projectID)
                    },
                    isReadyActionDisabled: isReadyActionDisabled
                )
            } else {
                // Generating — blurred preview with progress
                VStack(spacing: 0) {
                    GenerationProgressContent(project: project)
                }
                .padding(.top, SettroTheme.Spacing.md)
            }
        }
        .navigationTitle(navigationTitle)
        .navigationBarTitleDisplayMode(.inline)
        .task { await pollGeneration() }
        .accessibilityIdentifier("generation.status")
        .onAppear { pulseGlow = true }
        .onChange(of: project?.status) { _, newStatus in
            if newStatus == .ready {
                hasTransitionedToReady = true
            }
        }
    }

    private func pollGeneration() async {
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            guard project?.status == .generating else { return }
            do {
                _ = try await appModel.refreshProject(projectID: projectID)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

func generationNavigationTitle(
    projectStatus: StudioProjectStatus?,
    hasTransitionedToReady: Bool
) -> String {
    if projectStatus == .ready || hasTransitionedToReady {
        return "Generated"
    }

    return "Generating"
}

private struct GenerationProgressContent: View {
    let project: StudioProject?
    @State private var appeared = false
    @State private var generationPulseLoop: GenerationPulseLoop?
    @State private var minimumFractionFloor: Double = 0
    @State private var sparkFlareCount: Int = 0
    @Environment(\.hapticsPlayer) private var hapticsPlayer

    private func presentation(at now: Date) -> GenerationProgressPresentation {
        GenerationProgressEstimator.presentation(
            for: project,
            now: now,
            minimumFraction: minimumFractionFloor
        )
    }

    private func badges(at now: Date) -> [GenerationPreviewBadgeModel] {
        GenerationProgressEstimator.generatingPreviewBadges(
            for: project,
            now: now,
            minimumFraction: minimumFractionFloor
        )
    }

    var body: some View {
        GeometryReader { geo in
            TimelineView(.periodic(from: .now, by: 1)) { timeline in
                let livePresentation = presentation(at: timeline.date)

                VStack(spacing: 0) {
                    GenerationProgressPreview(
                        imageURL: project?.inputImageUrl,
                        badges: badges(at: timeline.date),
                        sparkFlareCount: sparkFlareCount
                    )
                    .aspectRatio(9/16, contentMode: .fit)
                    .frame(
                        maxWidth: .infinity,
                        maxHeight: GenerationPreviewLayoutMetrics.previewMaxHeight(
                            in: geo.size,
                            footerReserve: footerReserve(for: livePresentation)
                        ),
                        alignment: .top
                    )
                    .padding(.horizontal, SettroTheme.Spacing.lg)
                    .accessibilityIdentifier("generation.preview")

                    Spacer(minLength: SettroTheme.Spacing.lg)

                    if let fraction = livePresentation.fraction,
                       livePresentation.showsPredictiveProgress {
                        GenerationProgressBar(fraction: fraction)
                            .padding(.horizontal, SettroTheme.Spacing.lg)
                            .padding(.bottom, GenerationPreviewLayoutMetrics.bottomClearance)
                    } else {
                        Spacer(minLength: GenerationPreviewLayoutMetrics.bottomClearance)
                    }
                }
                .onAppear {
                    syncMinimumFractionFloor(using: livePresentation)
                }
                .onChange(of: timeline.date) { _, _ in
                    syncMinimumFractionFloor(using: livePresentation)
                }
                .onChange(of: project?.generationProgress?.calculatedAt) { _, _ in
                    syncMinimumFractionFloor(using: livePresentation)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .opacity(appeared ? 1 : 0)
        }
        .onAppear {
            withAnimation(SettroTheme.Motion.appear) { appeared = true }
            startHapticPulses()
        }
        .onChange(of: project?.lastGeneration?.id) { _, _ in
            minimumFractionFloor = 0
        }
        .onDisappear {
            generationPulseLoop?.stop()
            generationPulseLoop = nil
        }
    }

    private func footerReserve(for presentation: GenerationProgressPresentation) -> CGFloat {
        if presentation.showsPredictiveProgress {
            return GenerationPreviewLayoutMetrics.bottomClearance + 52
        }

        return GenerationPreviewLayoutMetrics.bottomClearance + SettroTheme.Spacing.lg
    }

    private func syncMinimumFractionFloor(using presentation: GenerationProgressPresentation) {
        guard let fraction = presentation.fraction else { return }
        guard fraction > minimumFractionFloor else { return }
        minimumFractionFloor = fraction
    }

    /// Keep the generation heartbeat alive until the preview exits.
    /// Only the very first pulse triggers the visual spark flare.
    private func startHapticPulses() {
        generationPulseLoop?.stop()
        let pulseLoop = GenerationPulseLoop(
            player: hapticsPlayer,
            onFirstPulse: { sparkFlareCount += 1 }
        )
        generationPulseLoop = pulseLoop
        pulseLoop.start()
    }
}

enum GenerationPreviewLayoutMetrics {
    static let bottomClearance: CGFloat = 88
    static let minimumPreviewHeight: CGFloat = 320

    static func previewMaxHeight(in size: CGSize, footerReserve: CGFloat) -> CGFloat {
        let availableWidth = max(0, size.width - (SettroTheme.Spacing.lg * 2))
        let fullHeight = availableWidth * (16.0 / 9.0)
        let availableHeight = max(minimumPreviewHeight, size.height - footerReserve)
        return min(fullHeight, availableHeight)
    }
}

private struct GenerationPreviewBadge: View {
    let text: String
    let tone: GenerationPreviewBadgeTone

    var body: some View {
        Text(text)
            .font(SettroTheme.Typography.small)
            .tracking(SettroTheme.Tracking.wide)
            .foregroundStyle(SettroTheme.ColorPalette.primaryText)
            .lineLimit(1)
            .truncationMode(.tail)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(
                Capsule()
                    .fill(fillColor)
            )
            .overlay(
                Capsule()
                    .strokeBorder(strokeColor, lineWidth: 1)
            )
            .shadow(color: Color.black.opacity(0.18), radius: 8, y: 4)
    }

    private var fillColor: Color {
        switch tone {
        case .neutral:
            return SettroTheme.ColorPalette.background.opacity(0.88)
        case .processing:
            return SettroTheme.ColorPalette.badgeProcessing.opacity(0.92)
        case .generating:
            return SettroTheme.ColorPalette.badgeGenerating.opacity(0.92)
        case .eta:
            return SettroTheme.ColorPalette.badgeETA.opacity(0.92)
        }
    }

    private var strokeColor: Color {
        switch tone {
        case .neutral:
            return Color.white.opacity(0.08)
        case .processing, .generating, .eta:
            return Color.white.opacity(0.16)
        }
    }
}

private struct GenerationPreviewBadgeLayer: View {
    let badges: [GenerationPreviewBadgeModel]

    private var layout: GenerationPreviewBadgeLayout {
        GenerationPreviewBadgeLayout(badges: badges)
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: SettroTheme.Spacing.md) {
                badgeColumn(layout.topLeading, alignment: .leading)
                Spacer(minLength: SettroTheme.Spacing.md)
                badgeColumn(layout.topTrailing, alignment: .trailing)
            }
            .frame(maxWidth: .infinity, alignment: .top)

            Spacer(minLength: 0)

            HStack(alignment: .bottom, spacing: SettroTheme.Spacing.md) {
                badgeColumn(layout.bottomLeading, alignment: .leading)
                Spacer(minLength: SettroTheme.Spacing.md)
                badgeColumn(layout.bottomTrailing, alignment: .trailing)
            }
            .frame(maxWidth: .infinity, alignment: .bottom)
        }
        .padding(SettroTheme.Spacing.md)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func badgeColumn(
        _ badges: [GenerationPreviewBadgeModel],
        alignment: HorizontalAlignment
    ) -> some View {
        VStack(alignment: alignment, spacing: SettroTheme.Spacing.sm) {
            ForEach(badges) { badge in
                GenerationPreviewBadge(text: badge.text, tone: badge.tone)
            }
        }
    }
}

private struct GenerationProgressPreview: View {
    let imageURL: String?
    let badges: [GenerationPreviewBadgeModel]
    var sparkFlareCount: Int = 0

    var body: some View {
        GeometryReader { geo in
            ZStack {
                previewContent(blurRadius: 28)
                    .frame(width: geo.size.width, height: geo.size.height)
                    .clipped()

                GenerationSparkOverlay(flareCount: sparkFlareCount)
                    .frame(width: geo.size.width, height: geo.size.height)
                    .allowsHitTesting(false)

                GenerationPreviewBadgeLayer(badges: badges)
                    .allowsHitTesting(false)
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .clipped()
            .clipShape(
                RoundedRectangle(
                    cornerRadius: SettroTheme.Radii.heroImage,
                    style: .continuous
                )
            )
        }
    }

    @ViewBuilder
    private func previewContent(blurRadius: CGFloat) -> some View {
        if let imageURL, let remoteURL = URL(string: imageURL) {
            AsyncImage(url: remoteURL) { phase in
                switch phase {
                case .success(let image):
                    image
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                        .blur(radius: blurRadius)
                        .transition(.opacity.animation(SettroTheme.Motion.gentle))
                default:
                    SettroShimmer()
                }
            }
        } else {
            SettroShimmer()
        }
    }
}

// MARK: - Spark Overlay (Cinematic particle field)

/// A sparse constellation of warm sparks drifting over the blurred generation
/// preview.  On the very first haptic pulse a bold radial flare washes across
/// the frame and particles surge in size and brightness, then everything
/// settles to a soft ambient drift for the rest of the session.
private struct GenerationSparkOverlay: View {
    let flareCount: Int

    @State private var flareIntensity: Double = 0
    @State private var particles: [SparkParticle] = Self.makeParticles()

    private static let particleCount = 22
    private static let ambientOpacity: Double = 0.30

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
            let now = timeline.date.timeIntervalSinceReferenceDate
            Canvas { context, size in
                drawSparks(in: &context, size: size, now: now)
            }
        }
        .onChange(of: flareCount) { _, _ in
            triggerFlare()
        }
        .blendMode(.screen)
    }

    private func drawSparks(in context: inout GraphicsContext, size: CGSize, now: TimeInterval) {
        if flareIntensity > 0.01 {
            drawBloom(in: &context, size: size)
        }
        for particle in particles {
            drawParticle(particle, in: &context, size: size, now: now)
        }
    }

    private func drawBloom(in context: inout GraphicsContext, size: CGSize) {
        // Large, prominent warm wash — covers most of the frame
        let cx: CGFloat = size.width * 0.5
        let cy: CGFloat = size.height * 0.42
        let r: CGFloat = size.height * 0.55
        let bloomAlpha: Double = 0.22 * flareIntensity
        let bloomColor = Color(red: 0.831, green: 0.627, blue: 0.329).opacity(bloomAlpha)
        let rect = CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2)
        context.fill(Path(ellipseIn: rect), with: .color(bloomColor))

        // Inner hot core — tighter, brighter
        let coreR: CGFloat = size.height * 0.18
        let coreAlpha: Double = 0.14 * flareIntensity
        let coreColor = Color(red: 0.95, green: 0.78, blue: 0.48).opacity(coreAlpha)
        let coreRect = CGRect(x: cx - coreR, y: cy - coreR, width: coreR * 2, height: coreR * 2)
        context.fill(Path(ellipseIn: coreRect), with: .color(coreColor))
    }

    private func drawParticle(_ p: SparkParticle, in context: inout GraphicsContext, size: CGSize, now: TimeInterval) {
        let phase: Double = now * p.speed + p.offset
        let cycleY: Double = phase.truncatingRemainder(dividingBy: 1.3)
        let normalizedY: Double = cycleY / 1.3

        let x: Double = p.x * size.width + sin(phase * p.wobble) * 8
        let y: Double = size.height * (1.0 - normalizedY)

        let edgeFade: Double = min(normalizedY * 4, (1.0 - normalizedY) * 3, 1.0)
        let baseAlpha: Double = Self.ambientOpacity * p.brightness * edgeFade
        // During flare: particles push to near full brightness
        let flareBoost: Double = flareIntensity * 0.7 * p.brightness
        let alpha: Double = min(baseAlpha + flareBoost, 0.95)
        guard alpha > 0.02 else { return }

        // Particles swell dramatically during flare
        let sparkSize: Double = p.size * (1.0 + flareIntensity * 1.2)
        let rect = CGRect(
            x: x - sparkSize * 0.5,
            y: y - sparkSize * 0.5,
            width: sparkSize,
            height: sparkSize
        )

        let r: Double = 0.831 + Double(p.warmShift) * 0.12
        let g: Double = 0.627 - Double(p.warmShift) * 0.06
        let b: Double = 0.329 - Double(p.warmShift) * 0.10
        let sparkColor = Color(red: r, green: g, blue: b).opacity(alpha)

        context.fill(Path(ellipseIn: rect), with: .color(sparkColor))
    }

    private func triggerFlare() {
        // Sharp punch in
        withAnimation(.easeOut(duration: 0.2)) {
            flareIntensity = 1.0
        }
        // Hold at peak briefly, then slow cinematic fade
        withAnimation(.easeIn(duration: 1.8).delay(0.4)) {
            flareIntensity = 0
        }
    }

    private static func makeParticles() -> [SparkParticle] {
        (0..<particleCount).map { i in
            let golden: Double = 0.6180339887
            let seed: Double = Double(i)
            return SparkParticle(
                x: (seed * golden).truncatingRemainder(dividingBy: 1.0),
                speed: 0.06 + (seed * 0.0618).truncatingRemainder(dividingBy: 0.08),
                offset: seed * 2.39996,
                wobble: 1.2 + (seed * golden * 3).truncatingRemainder(dividingBy: 1.5),
                size: 2.5 + (seed * 0.809).truncatingRemainder(dividingBy: 2.5),
                brightness: 0.5 + (seed * golden * 7).truncatingRemainder(dividingBy: 0.5),
                warmShift: Float((seed * 0.314).truncatingRemainder(dividingBy: 1.0))
            )
        }
    }
}

private struct SparkParticle {
    let x: Double          // Horizontal position 0…1
    let speed: Double      // Vertical drift speed
    let offset: Double     // Phase offset for stagger
    let wobble: Double     // Horizontal oscillation frequency
    let size: Double       // Diameter in points
    let brightness: Double // 0…1 individual glow intensity
    let warmShift: Float   // 0…1 color temperature variation
}

private struct GenerationProgressBar: View {
    let fraction: Double

    private var clampedFraction: Double {
        min(max(fraction, 0), 1)
    }

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(SettroTheme.ColorPalette.surfaceElevated)
                    .frame(height: 4)

                Capsule()
                    .fill(SettroTheme.ColorPalette.primaryText)
                    .frame(width: progressWidth(in: geo.size.width), height: 4)
                    .animation(SettroTheme.Motion.gentle, value: clampedFraction)

                Circle()
                    .fill(SettroTheme.ColorPalette.primaryText)
                    .frame(width: 12, height: 12)
                    .offset(x: thumbOffset(in: geo.size.width))
                    .animation(SettroTheme.Motion.gentle, value: clampedFraction)
            }
            .frame(height: 12)
        }
        .frame(height: 12)
    }

    private func progressWidth(in totalWidth: CGFloat) -> CGFloat {
        max(4, min(totalWidth, totalWidth * clampedFraction))
    }

    private func thumbOffset(in totalWidth: CGFloat) -> CGFloat {
        let rawOffset = (totalWidth * clampedFraction) - 6
        return min(max(0, rawOffset), max(0, totalWidth - 6))
    }
}

// MARK: - Generation Ready (Blur → Video Reveal)

private struct GenerationReadyContent: View {
    let project: StudioProject?
    @Binding var hasTransitionedToReady: Bool
    let readyActionTitle: String
    let onReadyAction: () -> Void
    let isReadyActionDisabled: Bool

    @State private var blurRadius: CGFloat = 28
    @State private var videoOpacity: Double = 0
    @State private var isMuted = false
    @State private var player: AVPlayer?
    @State private var loopObserver: Any?
    @Environment(\.hapticsPlayer) private var hapticsPlayer
    private let playbackController = GenerationReadyPlaybackController()

    private var videoURL: URL? {
        if let urlString = project?.previewVideoUrl ?? project?.lastGeneration?.sourceVideoUrl {
            return URL(string: urlString)
        }
        return nil
    }

    var body: some View {
        GeometryReader { geo in
            VStack(spacing: 0) {
                // Unified preview container — same frame as generating state
                ZStack {
                    // Source image that unblurs
                    sourceImageLayer

                    // Video player fades in on top
                    if player != nil {
                        videoLayer
                            .opacity(videoOpacity)
                    }

                    GenerationPreviewBadgeLayer(
                        badges: GenerationProgressEstimator.readyPreviewBadges(for: project)
                    )
                    .allowsHitTesting(false)

                    // Mute/unmute button — bottom right, Instagram-style
                    if player != nil && videoOpacity > 0.5 {
                        VStack {
                            Spacer()
                            HStack {
                                Spacer()
                                muteButton
                                    .padding(SettroTheme.Spacing.md)
                            }
                        }
                        .transition(.opacity)
                    }
                }
                .aspectRatio(9/16, contentMode: .fit)
                .frame(
                    maxWidth: .infinity,
                    maxHeight: GenerationPreviewLayoutMetrics.previewMaxHeight(
                        in: geo.size,
                        footerReserve: footerReserve
                    ),
                    alignment: .top
                )
                .clipShape(
                    RoundedRectangle(
                        cornerRadius: SettroTheme.Radii.heroImage,
                        style: .continuous
                    )
                )
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .accessibilityIdentifier("generation.preview")

                Spacer(minLength: SettroTheme.Spacing.lg)

                Button(readyActionTitle, action: onReadyAction)
                    .buttonStyle(SettroButton(variant: .primary))
                    .disabled(isReadyActionDisabled)
                    .padding(.horizontal, SettroTheme.Spacing.lg)
                    .padding(.bottom, GenerationPreviewLayoutMetrics.bottomClearance)
                    .opacity(videoOpacity > 0.8 ? 1 : 0)
                    .animation(.easeIn(duration: 0.4), value: videoOpacity > 0.8)
                    .accessibilityIdentifier("generation.readyAction")
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        }
        .onAppear { beginReveal() }
        .onDisappear { tearDownPlayer() }
    }

    private var footerReserve: CGFloat {
        GenerationPreviewLayoutMetrics.bottomClearance + 72
    }

    // MARK: - Layers

    @ViewBuilder
    private var sourceImageLayer: some View {
        GeometryReader { geo in
            if let urlString = project?.inputImageUrl,
               let remoteURL = URL(string: urlString) {
                AsyncImage(url: remoteURL) { phase in
                    switch phase {
                    case .success(let image):
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                            .blur(radius: blurRadius)
                    default:
                        SettroShimmer()
                    }
                }
                .frame(width: geo.size.width, height: geo.size.height)
                .clipped()
            } else {
                SettroShimmer()
                    .frame(width: geo.size.width, height: geo.size.height)
            }
        }
    }

    @ViewBuilder
    private var videoLayer: some View {
        if let player {
            GeometryReader { geo in
                VideoPlayerView(player: player)
                    .frame(width: geo.size.width, height: geo.size.height)
                    .clipped()
            }
        }
    }

    private var muteButton: some View {
        Button {
            isMuted.toggle()
            playbackController.applyMuteState(isMuted, to: player)
            hapticsPlayer.play(.selection)
        } label: {
            Image(systemName: isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 32, height: 32)
                .background(.black.opacity(0.45))
                .clipShape(Circle())
        }
        .buttonStyle(.plain)
        .animation(SettroTheme.Motion.quick, value: isMuted)
        .accessibilityIdentifier("generation.audioToggle")
        .accessibilityLabel(isMuted ? "Unmute preview audio" : "Mute preview audio")
        .accessibilityValue(isMuted ? "muted" : "unmuted")
    }

    // MARK: - Reveal Sequence

    private func beginReveal() {
        // Phase 1: Unblur the source image over 2 seconds
        withAnimation(.easeOut(duration: 2.0)) {
            blurRadius = 0
        }

        // Phase 2: Set up video player and fade it in after unblur
        guard let videoURL else { return }
        let avPlayer = playbackController.makePlayer(
            for: videoURL,
            configuration: .initial(isMuted: isMuted)
        )
        self.player = avPlayer

        // Loop the video
        loopObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: avPlayer.currentItem,
            queue: .main
        ) { _ in
            avPlayer.seek(to: .zero)
            avPlayer.play()
        }

        // Start playback slightly before unblur finishes, cross-fade video in
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(1.6))
            avPlayer.play()
            withAnimation(.easeIn(duration: 0.8)) {
                videoOpacity = 1.0
            }
        }
    }

    private func tearDownPlayer() {
        player?.pause()
        if let observer = loopObserver {
            NotificationCenter.default.removeObserver(observer)
        }
        loopObserver = nil
        player = nil
    }
}

protocol GenerationReadyAudioSessionConfiguring {
    func configureForPlayback(
        category: AVAudioSession.Category,
        mode: AVAudioSession.Mode,
        options: AVAudioSession.CategoryOptions
    )
}

struct GenerationReadyPlaybackConfiguration: Equatable {
    let isMuted: Bool
    let audioSessionCategory: AVAudioSession.Category
    let audioSessionMode: AVAudioSession.Mode
    let audioSessionOptions: AVAudioSession.CategoryOptions

    static func initial(isMuted: Bool) -> GenerationReadyPlaybackConfiguration {
        GenerationReadyPlaybackConfiguration(
            isMuted: isMuted,
            audioSessionCategory: .playback,
            audioSessionMode: .moviePlayback,
            audioSessionOptions: []
        )
    }
}

struct GenerationReadyPlaybackController {
    private let audioSessionConfigurator: any GenerationReadyAudioSessionConfiguring

    init(
        audioSessionConfigurator: any GenerationReadyAudioSessionConfiguring = SystemGenerationReadyAudioSessionConfigurator()
    ) {
        self.audioSessionConfigurator = audioSessionConfigurator
    }

    func makePlayer(
        for videoURL: URL,
        configuration: GenerationReadyPlaybackConfiguration
    ) -> AVPlayer {
        audioSessionConfigurator.configureForPlayback(
            category: configuration.audioSessionCategory,
            mode: configuration.audioSessionMode,
            options: configuration.audioSessionOptions
        )
        let player = AVPlayer(url: videoURL)
        player.isMuted = configuration.isMuted
        return player
    }

    func applyMuteState(_ isMuted: Bool, to player: AVPlayer?) {
        player?.isMuted = isMuted
    }
}

struct SystemGenerationReadyAudioSessionConfigurator: GenerationReadyAudioSessionConfiguring {
    private let logger = Logger(
        subsystem: "com.settro.SettroStudioMobile",
        category: "generation_preview_audio"
    )

    func configureForPlayback(
        category: AVAudioSession.Category,
        mode: AVAudioSession.Mode,
        options: AVAudioSession.CategoryOptions
    ) {
        let session = AVAudioSession.sharedInstance()

        do {
            try session.setCategory(category, mode: mode, options: options)
            try session.setActive(true)
        } catch {
            logger.error(
                "Failed to configure generation preview audio session: \(error.localizedDescription, privacy: .public)"
            )
            assertionFailure("Failed to configure generation preview audio session: \(error.localizedDescription)")
        }
    }
}

/// Minimal UIKit-backed video view — no controls, fills frame, loops
private struct VideoPlayerView: UIViewRepresentable {
    let player: AVPlayer

    func makeUIView(context: Context) -> UIView {
        let view = PlayerUIView(player: player)
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {}

    private class PlayerUIView: UIView {
        private let playerLayer = AVPlayerLayer()

        init(player: AVPlayer) {
            super.init(frame: .zero)
            playerLayer.player = player
            playerLayer.videoGravity = .resizeAspectFill
            layer.addSublayer(playerLayer)
        }

        required init?(coder: NSCoder) {
            fatalError()
        }

        override func layoutSubviews() {
            super.layoutSubviews()
            playerLayer.frame = bounds
        }
    }
}

private struct GenerationFailedContent: View {
    let project: StudioProject?

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.xxl) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 40, weight: .light))
                .foregroundStyle(SettroTheme.ColorPalette.destructive)

            VStack(spacing: SettroTheme.Spacing.md) {
                Text("Generation failed")
                    .font(SettroTheme.Typography.screenTitle)
                    .settroHeadline()
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                Text(project?.generationFailureMessage ?? "Something went wrong. Try adjusting the brief and generating again.")
                    .font(SettroTheme.Typography.body)
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                    .multilineTextAlignment(.center)
                    .lineSpacing(3)
            }
        }
        .padding(.horizontal, SettroTheme.Spacing.xxl)
    }
}
