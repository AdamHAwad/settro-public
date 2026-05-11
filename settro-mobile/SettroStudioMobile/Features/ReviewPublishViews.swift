import SwiftUI
import AVKit

// MARK: - Draft Review

struct DraftReviewView: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @State private var captionText = ""
    @State private var suggestions: [String] = []
    @State private var isSaving = false
    @State private var didAppear = false

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: 0) {
                // Video/image preview — full visual impact
                VideoPreviewSection(project: project)
                    .settroAppear(didAppear)

                VStack(spacing: SettroTheme.Spacing.section) {
                    TitleStatusRow(project: project)
                        .settroAppear(didAppear, delay: 0.05)

                    CaptionSection(
                        captionText: $captionText,
                        suggestions: suggestions,
                        onSelectSuggestion: selectSuggestion,
                        onEditCaption: {
                            appModel.activeSheet = .captionEditor(projectID: projectID)
                        }
                    )
                    .settroAppear(didAppear, delay: 0.1)

                    ReviewActions(
                        projectID: projectID,
                        isSaving: isSaving,
                        onPublish: navigateToPublish,
                        onSave: saveCaption
                    )
                    .settroAppear(didAppear, delay: 0.15)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.top, SettroTheme.Spacing.xxl)
                .padding(.bottom, SettroTheme.Spacing.hero)
            }
        }
        .settroScreen()
        .navigationTitle("Review Draft")
        .navigationBarTitleDisplayMode(.inline)
        .task { loadCaption() }
        .task { await loadSuggestions() }
        .accessibilityIdentifier("draft.review")
        .onAppear { withAnimation(SettroTheme.Motion.appear) { didAppear = true } }
    }

    private func loadCaption() {
        captionText = project?.captionPreview ?? ""
    }

    private func selectSuggestion(_ suggestion: String) {
        withAnimation(SettroTheme.Motion.quick) {
            captionText = suggestion
        }
    }

    private func navigateToPublish() {
        Task {
            if captionText != project?.caption {
                _ = try? await appModel.updateProjectCaption(projectID: projectID, caption: captionText)
            }
            appModel.continueToPublish(for: projectID)
        }
    }

    private func saveCaption() {
        guard !isSaving else { return }
        isSaving = true
        Task {
            defer { isSaving = false }
            _ = try? await appModel.updateProjectCaption(projectID: projectID, caption: captionText)
        }
    }

    private func loadSuggestions() async {
        do {
            suggestions = try await appModel.fetchCaptionSuggestions(projectID: projectID)
        } catch {
            suggestions = project?.creativePackage?.captionSuggestions ?? []
        }
    }
}

// MARK: - Draft Review Subviews

private struct VideoPreviewSection: View {
    let project: StudioProject?

    private var videoURL: URL? {
        if let urlString = project?.previewVideoUrl ?? project?.lastGeneration?.sourceVideoUrl {
            return URL(string: urlString)
        }
        return nil
    }

    var body: some View {
        if let videoURL {
            VideoPlayer(player: AVPlayer(url: videoURL))
                .frame(height: 360)
                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous))
                .shadow(
                    color: SettroTheme.Shadows.heroColor,
                    radius: SettroTheme.Shadows.heroRadius,
                    y: SettroTheme.Shadows.heroY
                )
                .padding(.horizontal, SettroTheme.Spacing.lg)
        } else {
            SettroHeroImage(
                url: project?.inputImageUrl,
                showFade: true,
                scalingMode: StudioProjectImageLayout.heroImageScalingMode(for: project)
            )
                .frame(height: 360)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, SettroTheme.Spacing.lg)
        }
    }
}

private struct TitleStatusRow: View {
    let project: StudioProject?

    var body: some View {
        if let project {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                    Text(project.displayTitle)
                        .font(SettroTheme.Typography.screenTitle)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                    if let name = project.channelConnections != nil ? nil : nil as String? {
                        Text(name)
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                    }
                }

                Spacer()

                SettroStatusBadge(status: project.status)
            }
        }
    }
}

private struct CaptionSection: View {
    @Binding var captionText: String
    let suggestions: [String]
    let onSelectSuggestion: (String) -> Void
    let onEditCaption: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.lg) {
            SettroSectionHeader("Caption")

            // Caption display
            Text(captionText.isEmpty ? "Caption will appear here" : captionText)
                .font(SettroTheme.Typography.body)
                .lineSpacing(3)
                .foregroundStyle(
                    captionText.isEmpty
                        ? SettroTheme.ColorPalette.tertiaryText
                        : SettroTheme.ColorPalette.primaryText
                )
                .padding(SettroTheme.Spacing.xl)
                .frame(maxWidth: .infinity, alignment: .leading)
                .settroCardSurface()

            // Suggestions
            if !suggestions.isEmpty {
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
                    ForEach(suggestions, id: \.self) { suggestion in
                        Button {
                            onSelectSuggestion(suggestion)
                        } label: {
                            HStack(spacing: SettroTheme.Spacing.sm) {
                                Image(systemName: "text.quote")
                                    .font(.system(size: 10))
                                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)

                                Text(suggestion)
                                    .font(SettroTheme.Typography.caption)
                                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                                    .lineLimit(1)
                            }
                        }
                        .buttonStyle(.plain)
                    }
                }
            }

            // Edit button
            Button(action: onEditCaption) {
                HStack(spacing: SettroTheme.Spacing.sm) {
                    Image(systemName: "pencil")
                        .font(.system(size: 12, weight: .medium))
                    Text("Edit Caption")
                        .font(SettroTheme.Typography.captionMedium)
                        .tracking(SettroTheme.Tracking.wide)
                }
                .foregroundStyle(SettroTheme.ColorPalette.accent)
            }
        }
    }
}

private struct ReviewActions: View {
    let projectID: String
    let isSaving: Bool
    let onPublish: () -> Void
    let onSave: () -> Void

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.md) {
            Button("Publish", action: onPublish)
                .buttonStyle(SettroButton(variant: .primary))

            Button(isSaving ? "Saving" : "Save Draft", action: onSave)
                .buttonStyle(SettroButton(variant: .secondary))
                .disabled(isSaving)
        }
    }
}

// MARK: - Publish Destinations

struct PublishDestinationsView: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @State private var selectedChannels: [SocialChannel] = []
    @State private var isPublishing = false
    @State private var error: String?
    @State private var didAppear = false

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    private var preflight: StudioPublishPreflightState {
        project?.publishPreflight(
            selectedChannels: selectedChannels,
            socialConnections: appModel.socialConnections
        ) ?? StudioPublishPreflightState(checks: [], blockedChannels: [], canPublish: false, primaryBlockReason: nil)
    }

    private var selectedChannelTriggerKey: String {
        selectedChannels
            .map(\.rawValue)
            .sorted()
            .joined(separator: ",")
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: SettroTheme.Spacing.section) {
                // Header
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                    Text("Publish Destinations")
                        .font(SettroTheme.Typography.screenTitle)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                    Text("Choose where to publish your reel.")
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .settroAppear(didAppear)

                // Channel toggles
                VStack(spacing: SettroTheme.Spacing.md) {
                    ForEach(SocialChannel.allCases, id: \.self) { channel in
                        ChannelToggleRow(
                            channel: channel,
                            isSelected: selectedChannels.contains(channel),
                            connection: channel == .instagram
                                ? appModel.socialConnections.instagram
                                : appModel.socialConnections.facebook,
                            isConnecting: appModel.socialConnectInFlightChannel == channel,
                            onToggle: { toggleChannel(channel) },
                            onConnect: { connectChannel(channel) }
                        )
                    }
                }
                .settroAppear(didAppear, delay: 0.05)

                // Preflight checks
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.lg) {
                    SettroSectionHeader("Preflight")

                    VStack(spacing: SettroTheme.Spacing.sm) {
                        ForEach(preflight.checks) { check in
                            PreflightCheckRow(check: check)
                        }
                    }
                }
                .settroAppear(didAppear, delay: 0.1)

                if let error {
                    SettroErrorBanner(message: error)
                }

                // Publish CTA
                VStack(spacing: SettroTheme.Spacing.md) {
                    Button(action: publish) {
                        HStack(spacing: SettroTheme.Spacing.sm) {
                            if isPublishing {
                                ProgressView()
                                    .tint(SettroTheme.ColorPalette.background)
                            }
                            Text(isPublishing ? "Publishing" : "Publish Now")
                        }
                    }
                    .buttonStyle(SettroButton(variant: .primary))
                    .disabled(!preflight.canPublish || isPublishing)

                    if let reason = preflight.primaryBlockReason {
                        Text(reason)
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.destructive)
                            .multilineTextAlignment(.center)
                    }
                }
                .settroAppear(didAppear, delay: 0.15)
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.xl)
            .padding(.bottom, SettroTheme.Spacing.hero)
        }
        .settroScreen()
        .navigationTitle("Publish")
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(
            .selection,
            trigger: selectedChannelTriggerKey,
            condition: { oldValue, newValue in
                !oldValue.isEmpty && oldValue != newValue
            }
        )
        .onAppear {
            selectedChannels = project?.selectedChannels ?? [.instagram]
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .accessibilityIdentifier("publish.destinations")
    }

    private func toggleChannel(_ channel: SocialChannel) {
        withAnimation(SettroTheme.Motion.quick) {
            if selectedChannels.contains(channel) {
                selectedChannels.removeAll { $0 == channel }
            } else {
                selectedChannels.append(channel)
            }
        }
    }

    private func connectChannel(_ channel: SocialChannel) {
        error = nil
        Task {
            do {
                try await appModel.connectSocial(channel: channel, projectID: projectID)
            } catch {
                self.error = socialConnectErrorMessage(for: error, channel: channel)
            }
        }
    }

    private func publish() {
        guard !isPublishing else { return }
        isPublishing = true
        Task {
            defer { isPublishing = false }
            do {
                _ = try await appModel.updateProjectChannels(projectID: projectID, channels: selectedChannels)
                _ = try await appModel.publishProject(projectID: projectID, channels: selectedChannels)
                appModel.showPublishResult(for: projectID)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

private struct ChannelToggleRow: View {
    let channel: SocialChannel
    let isSelected: Bool
    let connection: SocialConnection
    let isConnecting: Bool
    let onToggle: () -> Void
    let onConnect: () -> Void

    var body: some View {
        HStack(spacing: SettroTheme.Spacing.lg) {
            Button(action: onToggle) {
                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(
                        isSelected
                            ? SettroTheme.ColorPalette.accent
                            : SettroTheme.ColorPalette.tertiaryText
                    )
                    .animation(SettroTheme.Motion.quick, value: isSelected)
            }

            VStack(alignment: .leading, spacing: 3) {
                Text(channel.title)
                    .font(SettroTheme.Typography.bodyMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                if connection.connected, let name = connection.displayName {
                    Text(name)
                        .font(SettroTheme.Typography.caption)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                }
            }

            Spacer()

            if isConnecting {
                HStack(spacing: SettroTheme.Spacing.xs) {
                    ProgressView()
                        .controlSize(.small)
                        .tint(SettroTheme.ColorPalette.accent)
                    Text("Connecting")
                        .font(SettroTheme.Typography.captionMedium)
                        .foregroundStyle(SettroTheme.ColorPalette.accent)
                }
            } else if !connection.connected || connection.needsReconnect {
                Button(
                    connection.needsReconnect ? "Reconnect" : "Connect",
                    action: onConnect
                )
                .font(SettroTheme.Typography.captionMedium)
                .foregroundStyle(
                    connection.needsReconnect
                        ? SettroTheme.ColorPalette.destructive
                        : SettroTheme.ColorPalette.accent
                )
            }
        }
        .padding(SettroTheme.Spacing.lg)
        .padding(.vertical, SettroTheme.Spacing.xs)
        .settroCardSurface()
    }
}

// MARK: - Publish Result

struct PublishResultView: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @State private var error: String?
    @State private var didAppear = false

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    var body: some View {
        ZStack {
            SettroTheme.ColorPalette.background.ignoresSafeArea()

            // Success glow
            if project?.publicationState == .success {
                RadialGradient(
                    colors: [
                        SettroTheme.ColorPalette.success.opacity(0.05),
                        Color.clear
                    ],
                    center: .center,
                    startRadius: 40,
                    endRadius: 300
                )
                .ignoresSafeArea()
            }

            VStack(spacing: SettroTheme.Spacing.section) {
                Spacer()

                resultContent
                    .settroAppear(didAppear)

                Spacer()

                Button("Done") {
                    appModel.studioPath = []
                    appModel.selectedTab = .studio
                }
                .buttonStyle(SettroButton(variant: .primary))
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .settroAppear(didAppear, delay: 0.1)
            }
            .padding(.bottom, SettroTheme.Spacing.section)
        }
        .navigationTitle("Result")
        .navigationBarTitleDisplayMode(.inline)
        .task { await pollPublish() }
        .accessibilityIdentifier("publish.result")
        .onAppear { withAnimation(SettroTheme.Motion.appear) { didAppear = true } }
    }

    @ViewBuilder
    private var resultContent: some View {
        let state = project?.publicationState ?? .queued

        VStack(spacing: SettroTheme.Spacing.xxl) {
            // Icon with animated entrance
            ResultIcon(state: state)

            VStack(spacing: SettroTheme.Spacing.md) {
                Text(resultTitle(for: state))
                    .font(SettroTheme.Typography.screenTitle)
                    .settroHeadline()
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                Text(project?.publicationSummary ?? "Processing your publish request.")
                    .font(SettroTheme.Typography.body)
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                    .multilineTextAlignment(.center)
                    .lineSpacing(3)
            }

            // Per-channel breakdown
            if let publications = project?.publications, !publications.isEmpty {
                PublicationDetails(publications: publications)
            }
        }
        .padding(.horizontal, SettroTheme.Spacing.xxl)
    }

    private func resultTitle(for state: PublicationState) -> String {
        switch state {
        case .queued: "Publishing"
        case .success: "Published"
        case .partialFailure: "Partially Published"
        case .failure: "Publish Failed"
        }
    }

    private func pollPublish() async {
        while !Task.isCancelled {
            guard project?.status == .publishing else { return }
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            do {
                _ = try await appModel.refreshProject(projectID: projectID)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

private struct ResultIcon: View {
    let state: PublicationState
    @State private var iconScale = false

    var body: some View {
        Group {
            if state == .queued {
                // Animated dots for loading (not a spinner)
                HStack(spacing: SettroTheme.Spacing.md) {
                    ForEach(0..<3, id: \.self) { index in
                        Circle()
                            .fill(SettroTheme.ColorPalette.accent)
                            .frame(width: 8, height: 8)
                            .scaleEffect(iconScale ? 1.0 : 0.4)
                            .animation(
                                .easeInOut(duration: 0.8)
                                    .repeatForever(autoreverses: true)
                                    .delay(Double(index) * 0.2),
                                value: iconScale
                            )
                    }
                }
                .onAppear { iconScale = true }
            } else {
                Image(systemName: resultIcon)
                    .font(.system(size: 48, weight: .light))
                    .foregroundStyle(resultColor)
                    .scaleEffect(iconScale ? 1.0 : 0.5)
                    .opacity(iconScale ? 1.0 : 0)
                    .animation(SettroTheme.Motion.interactive, value: iconScale)
                    .onAppear { iconScale = true }
            }
        }
    }

    private var resultIcon: String {
        switch state {
        case .queued: "arrow.up.circle"
        case .success: "checkmark.circle.fill"
        case .partialFailure: "exclamationmark.triangle"
        case .failure: "xmark.circle"
        }
    }

    private var resultColor: Color {
        switch state {
        case .queued: SettroTheme.ColorPalette.accent
        case .success: SettroTheme.ColorPalette.success
        case .partialFailure: SettroTheme.ColorPalette.accent
        case .failure: SettroTheme.ColorPalette.destructive
        }
    }
}

private struct PublicationDetails: View {
    let publications: [StudioPublication]

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.md) {
            ForEach(publications) { pub in
                let displayState = pub.displayState

                HStack(spacing: SettroTheme.Spacing.md) {
                    Image(systemName: iconName(for: displayState))
                        .font(.system(size: 16))
                        .foregroundStyle(iconColor(for: displayState))

                    VStack(alignment: .leading, spacing: 2) {
                        Text(pub.channel.title)
                            .font(SettroTheme.Typography.bodyMedium)
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                        if displayState == .failure,
                           let failure = pub.failureMessage {
                            Text(failure)
                                .font(SettroTheme.Typography.caption)
                                .foregroundStyle(SettroTheme.ColorPalette.destructive)
                        }
                    }

                    Spacer()
                }
                .padding(SettroTheme.Spacing.lg)
                .settroCardSurface()
            }
        }
    }

    private func iconName(for state: StudioPublicationDisplayState) -> String {
        switch state {
        case .pending:
            return "clock.fill"
        case .success:
            return "checkmark.circle.fill"
        case .failure:
            return "xmark.circle.fill"
        }
    }

    private func iconColor(for state: StudioPublicationDisplayState) -> Color {
        switch state {
        case .pending:
            return SettroTheme.ColorPalette.accent
        case .success:
            return SettroTheme.ColorPalette.success
        case .failure:
            return SettroTheme.ColorPalette.destructive
        }
    }
}
