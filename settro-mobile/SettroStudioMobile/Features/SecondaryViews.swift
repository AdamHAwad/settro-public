import SwiftUI

// MARK: - Studio Shell (Custom Tab Bar + Navigation)

struct StudioShellView: View {
    @Environment(AppModel.self) private var appModel
    @State private var isCreating = false

    var body: some View {
        @Bindable var appModel = appModel

        ZStack(alignment: .bottom) {
            // Tab content
            Group {
                switch appModel.selectedTab {
                case .studio:
                    studioTab
                case .history:
                    // History merged into Studio — redirect
                    studioTab
                case .settings:
                    settingsTab
                }
            }
            .padding(.bottom, 1) // prevent content from sitting under tab bar

            // Custom tab bar — hidden in agent chat so the input bar is accessible
            if !appModel.shouldHideTabBar {
                SettroTabBar(
                    selectedTab: $appModel.selectedTab,
                    isCreating: isCreating,
                    onCreate: createProject
                )
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(SettroTheme.Motion.quick, value: appModel.shouldHideTabBar)
        .sensoryFeedback(.selection, trigger: appModel.selectedTab)
        .sheet(item: $appModel.activeSheet) { sheet in
            SheetRouter(sheet: sheet)
        }
    }

    private var studioTab: some View {
        NavigationStack(path: Bindable(appModel).studioPath) {
            StudioHomeView()
                .navigationDestination(for: StudioRoute.self) { route in
                    StudioRouteDestination(route: route)
                }
        }
    }

    private var settingsTab: some View {
        NavigationStack(path: Bindable(appModel).settingsPath) {
            SettingsView()
                .navigationDestination(for: SettingsRoute.self) { route in
                    SettingsRouteDestination(route: route)
                }
        }
    }

    private func createProject() {
        guard !isCreating else { return }
        isCreating = true
        Task {
            defer { isCreating = false }
            do {
                let project = try await appModel.createProject()
                appModel.selectedTab = .studio
                appModel.beginSourceFlow(for: project.id)
            } catch {
                appModel.studioError = error.localizedDescription
            }
        }
    }
}

// MARK: - Custom Tab Bar (TikTok-style center create button)

private struct SettroTabBar: View {
    @Binding var selectedTab: AppTab
    let isCreating: Bool
    let onCreate: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            // Studio tab
            TabBarButton(
                icon: "sparkles.tv",
                label: "Studio",
                isSelected: selectedTab == .studio
            ) {
                selectedTab = .studio
            }

            // Center create button — raised circle
            CreateButton(isCreating: isCreating, action: onCreate)
                .offset(y: -18)

            // Settings tab
            TabBarButton(
                icon: "slider.horizontal.3",
                label: "Settings",
                isSelected: selectedTab == .settings
            ) {
                selectedTab = .settings
            }
        }
        .padding(.top, SettroTheme.Spacing.sm)
        .padding(.bottom, SettroTheme.Spacing.xs)
        .background {
            SettroTheme.ColorPalette.surface
                .shadow(color: Color.black.opacity(0.3), radius: 12, y: -4)
                .ignoresSafeArea(edges: .bottom)
        }
    }
}

private struct TabBarButton: View {
    let icon: String
    let label: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: 20, weight: isSelected ? .semibold : .regular))
                    .foregroundStyle(
                        isSelected
                            ? SettroTheme.ColorPalette.accent
                            : SettroTheme.ColorPalette.secondaryText
                    )

                Text(label)
                    .font(SettroTheme.Typography.small)
                    .foregroundStyle(
                        isSelected
                            ? SettroTheme.ColorPalette.accent
                            : SettroTheme.ColorPalette.secondaryText
                    )
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

private struct CreateButton: View {
    let isCreating: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle()
                    .fill(SettroTheme.ColorPalette.accent)
                    .frame(width: 56, height: 56)
                    .shadow(
                        color: SettroTheme.ColorPalette.accent.opacity(0.35),
                        radius: 12,
                        y: 4
                    )

                if isCreating {
                    ProgressView()
                        .tint(SettroTheme.ColorPalette.background)
                } else {
                    Image(systemName: "plus")
                        .font(.system(size: 24, weight: .semibold))
                        .foregroundStyle(SettroTheme.ColorPalette.background)
                }
            }
        }
        .buttonStyle(.plain)
        .disabled(isCreating)
        .frame(maxWidth: .infinity)
        .accessibilityLabel("New Reel")
    }
}

// MARK: - Route Destinations

private struct StudioRouteDestination: View {
    let route: StudioRoute
    @Environment(AppModel.self) private var appModel

    var body: some View {
        switch route {
        case .projectsHome:
            AllProjectsView()
        case .projectDetail(let id):
            ProjectDetailView(projectID: id)
        case .sourcePicker(let id):
            SourcePickerView(projectID: id)
        case .agentChat(let id):
            AgentChatView(projectID: id)
        case .generationStatus(let id):
            GenerationStatusView(projectID: id)
        case .draftReview(let id):
            DraftReviewView(projectID: id)
        case .publishDestinations(let id):
            PublishDestinationsView(projectID: id)
        case .publishResult(let id):
            PublishResultView(projectID: id)
        }
    }
}

private struct SettingsRouteDestination: View {
    let route: SettingsRoute

    var body: some View {
        switch route {
        case .connectionDetail(let channel):
            ConnectionDetailView(channel: channel)
        }
    }
}

// MARK: - All Projects View (Merged History + Projects)

struct AllProjectsView: View {
    @Environment(AppModel.self) private var appModel
    @State private var didAppear = false

    var body: some View {
        @Bindable var appModel = appModel

        ScrollView(showsIndicators: false) {
            VStack(spacing: SettroTheme.Spacing.xxl) {
                filterChips
                    .settroAppear(didAppear)

                if appModel.filteredHistoryProjects.isEmpty {
                    SettroEmptyState(
                        icon: "sparkles.tv",
                        title: "No projects yet",
                        message: "Create your first reel using the + button below."
                    )
                    .settroAppear(didAppear, delay: 0.05)
                } else {
                    projectList
                }
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.xl)
            .padding(.bottom, 100) // extra room for tab bar
        }
        .settroScreen()
        .navigationTitle("All Projects")
        .sensoryFeedback(.selection, trigger: appModel.selectedHistoryFilter)
        .refreshable {
            try? await appModel.refreshProjects()
        }
        .accessibilityIdentifier("projects.home")
        .onAppear { withAnimation(SettroTheme.Motion.appear) { didAppear = true } }
    }

    private var filterChips: some View {
        @Bindable var appModel = appModel

        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: SettroTheme.Spacing.sm) {
                ForEach(StudioHistoryFilter.allCases, id: \.self) { filter in
                    SettroChip(
                        label: filter.rawValue,
                        isSelected: appModel.selectedHistoryFilter == filter
                    ) {
                        appModel.selectedHistoryFilter = filter
                    }
                }
            }
        }
    }

    private var projectList: some View {
        LazyVStack(spacing: SettroTheme.Spacing.md) {
            ForEach(Array(appModel.filteredHistoryProjects.enumerated()), id: \.element.id) { index, project in
                Button {
                    appModel.openProject(project)
                } label: {
                    ProjectRowView(project: project)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("project.open.\(project.id)")
                .projectContextMenu(for: project)
                .settroAppear(didAppear, delay: Double(index) * 0.03)
            }
        }
    }
}

// MARK: - Settings View

struct SettingsView: View {
    @Environment(AppModel.self) private var appModel
    @State private var didAppear = false

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: SettroTheme.Spacing.section) {
                if let session = appModel.session {
                    AccountSection(session: session)
                        .settroAppear(didAppear)
                }

                SocialSection()
                    .settroAppear(didAppear, delay: 0.05)

                if let quota = appModel.quota {
                    QuotaSection(quota: quota)
                        .settroAppear(didAppear, delay: 0.1)
                }

                SettroGradientDivider()
                    .padding(.horizontal, SettroTheme.Spacing.xxl)

                SignOutSection()
                    .settroAppear(didAppear, delay: 0.15)
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.xl)
            .padding(.bottom, 100) // extra room for tab bar
        }
        .settroScreen()
        .navigationTitle("Settings")
        .accessibilityIdentifier("settings.root")
        .onAppear { withAnimation(SettroTheme.Motion.appear) { didAppear = true } }
    }
}

private struct AccountSection: View {
    let session: MobileSession

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.lg) {
            SettroSectionHeader("Account")

            VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                if let first = session.user.firstName, let last = session.user.lastName {
                    Text("\(first) \(last)")
                        .font(SettroTheme.Typography.screenTitle)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                }

                Text(session.user.email)
                    .font(SettroTheme.Typography.body)
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)

                if let name = session.restaurant.name {
                    HStack(spacing: SettroTheme.Spacing.sm) {
                        Circle()
                            .fill(SettroTheme.ColorPalette.accent)
                            .frame(width: 6, height: 6)

                        Text(name)
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                    }
                }
            }
            .padding(SettroTheme.Spacing.xl)
            .frame(maxWidth: .infinity, alignment: .leading)
            .settroCardSurface()
        }
    }
}

private struct SocialSection: View {
    @Environment(AppModel.self) private var appModel
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.lg) {
            SettroSectionHeader("Channels")

            SocialConnectionRow(
                channel: .instagram,
                connection: appModel.socialConnections.instagram,
                isConnecting: appModel.socialConnectInFlightChannel == .instagram,
                onConnect: { connectChannel(.instagram) }
            )

            SocialConnectionRow(
                channel: .facebook,
                connection: appModel.socialConnections.facebook,
                isConnecting: appModel.socialConnectInFlightChannel == .facebook,
                onConnect: { connectChannel(.facebook) }
            )

            if let error {
                SettroErrorBanner(message: error)
            }
        }
    }

    private func connectChannel(_ channel: SocialChannel) {
        error = nil
        Task {
            do {
                try await appModel.connectSocial(channel: channel)
            } catch {
                self.error = socialConnectErrorMessage(for: error, channel: channel)
            }
        }
    }
}

private struct QuotaSection: View {
    let quota: StudioQuota

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.lg) {
            SettroSectionHeader("Weekly Quota")

            VStack(spacing: SettroTheme.Spacing.xl) {
                // Usage display
                HStack(alignment: .firstTextBaseline) {
                    Text("\(quota.used)")
                        .font(SettroTheme.Typography.numberLarge)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                    Text("of \(quota.weeklyCap)")
                        .font(SettroTheme.Typography.number)
                        .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)

                    Spacer()
                }

                // Progress bar
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .fill(SettroTheme.ColorPalette.surfaceElevated)

                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .fill(SettroTheme.ColorPalette.accent)
                            .frame(
                                width: geo.size.width * CGFloat(min(quota.used, quota.weeklyCap)) / CGFloat(max(quota.weeklyCap, 1))
                            )
                    }
                }
                .frame(height: 6)

                HStack {
                    Text("\(quota.remaining) remaining")
                        .font(SettroTheme.Typography.number)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)

                    Spacer()

                    if let resetDate = Date.parseSettroTimestamp(quota.resetAt) {
                        Text("Resets \(resetDate, style: .relative)")
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                    }
                }
            }
            .padding(SettroTheme.Spacing.xl)
            .settroCardSurface()
        }
    }
}

private struct SignOutSection: View {
    @Environment(AppModel.self) private var appModel

    var body: some View {
        Button("Sign Out") {
            Task {
                await appModel.signOut()
            }
        }
        .buttonStyle(SettroButton(variant: .secondary))
        .accessibilityIdentifier("settings.signOut")
    }
}

// MARK: - Connection Detail View

struct ConnectionDetailView: View {
    let channel: SocialChannel
    @Environment(AppModel.self) private var appModel
    @State private var error: String?

    private var connection: SocialConnection {
        switch channel {
        case .instagram: appModel.socialConnections.instagram
        case .facebook: appModel.socialConnections.facebook
        }
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: SettroTheme.Spacing.section) {
                SocialConnectionRow(
                    channel: channel,
                    connection: connection,
                    isConnecting: appModel.socialConnectInFlightChannel == channel,
                    onConnect: { connectChannel() }
                )

                if let error {
                    SettroErrorBanner(message: error)
                }
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.xl)
        }
        .settroScreen()
        .navigationTitle(channel.title)
    }

    private func connectChannel() {
        error = nil
        Task {
            do {
                try await appModel.connectSocial(channel: channel)
            } catch {
                self.error = socialConnectErrorMessage(for: error, channel: channel)
            }
        }
    }
}
