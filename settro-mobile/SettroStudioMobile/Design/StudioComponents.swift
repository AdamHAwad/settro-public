import SwiftUI

enum SettroHeroImageScalingMode: Equatable {
    case fill
    case fit
    case stretch
}

// MARK: - Primary Button (Tactile, warm shadow on primary)

struct SettroButton: ButtonStyle {
    enum Variant {
        case primary
        case secondary
        case destructive
    }

    let variant: Variant

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(SettroTheme.Typography.bodyMedium)
            .tracking(SettroTheme.Tracking.wide)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 16)
            .background(fillColor(pressed: configuration.isPressed))
            .foregroundStyle(textColor)
            .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.button, style: .continuous))
            .shadow(
                color: variant == .primary ? SettroTheme.Shadows.buttonColor : .clear,
                radius: configuration.isPressed ? 4 : SettroTheme.Shadows.buttonRadius,
                y: configuration.isPressed ? 1 : SettroTheme.Shadows.buttonY
            )
            .scaleEffect(configuration.isPressed ? 0.975 : 1)
            .offset(y: configuration.isPressed ? 1 : 0)
            .animation(SettroTheme.Motion.quick, value: configuration.isPressed)
    }

    private func fillColor(pressed: Bool) -> Color {
        switch variant {
        case .primary:
            return pressed
                ? SettroTheme.ColorPalette.accent.opacity(0.85)
                : SettroTheme.ColorPalette.accent
        case .secondary:
            return pressed
                ? SettroTheme.ColorPalette.surface
                : SettroTheme.ColorPalette.surfaceElevated
        case .destructive:
            return pressed
                ? SettroTheme.ColorPalette.destructive.opacity(0.85)
                : SettroTheme.ColorPalette.destructive
        }
    }

    private var textColor: Color {
        switch variant {
        case .primary: SettroTheme.ColorPalette.background
        case .secondary: SettroTheme.ColorPalette.primaryText
        case .destructive: .white
        }
    }
}

// MARK: - Chip (Filter pills)

struct SettroChip: View {
    let label: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(label)
                .font(SettroTheme.Typography.captionMedium)
                .tracking(SettroTheme.Tracking.wide)
                .foregroundStyle(
                    isSelected
                        ? SettroTheme.ColorPalette.accent
                        : SettroTheme.ColorPalette.secondaryText
                )
                .padding(.horizontal, SettroTheme.Spacing.xl)
                .padding(.vertical, 10)
                .background(
                    isSelected
                        ? SettroTheme.ColorPalette.accentSubtle
                        : SettroTheme.ColorPalette.surfaceElevated
                )
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .animation(SettroTheme.Motion.quick, value: isSelected)
    }
}

// MARK: - Section Header (Uppercase tracked label — editorial)

struct SettroSectionHeader: View {
    let title: String
    let trailing: String?
    let action: (() -> Void)?

    init(_ title: String, trailing: String? = nil, action: (() -> Void)? = nil) {
        self.title = title
        self.trailing = trailing
        self.action = action
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .settroLabel()

            Spacer()

            if let trailing, let action {
                Button(trailing, action: action)
                    .font(SettroTheme.Typography.captionMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.accent)
            }
        }
    }
}

// MARK: - Status Badge (Refined pill with subtle glow)

struct SettroStatusBadge: View {
    let status: StudioProjectStatus

    var body: some View {
        Text(status.title)
            .font(SettroTheme.Typography.small)
            .tracking(SettroTheme.Tracking.wide)
            .textCase(.uppercase)
            .foregroundStyle(foregroundColor)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(backgroundColor)
            .clipShape(Capsule())
            .overlay(
                Capsule()
                    .strokeBorder(foregroundColor.opacity(0.15), lineWidth: 1)
            )
    }

    private var foregroundColor: Color {
        switch status {
        case .draft: SettroTheme.ColorPalette.secondaryText
        case .generating, .publishing: SettroTheme.ColorPalette.accent
        case .ready: SettroTheme.ColorPalette.accent
        case .failed: SettroTheme.ColorPalette.destructive
        case .published: SettroTheme.ColorPalette.success
        }
    }

    private var backgroundColor: Color {
        switch status {
        case .draft: SettroTheme.ColorPalette.surfaceElevated
        case .generating, .publishing: SettroTheme.ColorPalette.accentMuted
        case .ready: SettroTheme.ColorPalette.accentMuted
        case .failed: SettroTheme.ColorPalette.destructive.opacity(0.1)
        case .published: SettroTheme.ColorPalette.success.opacity(0.1)
        }
    }
}

// MARK: - Timeline Stepper (Refined with warm connectors)

struct SettroTimeline: View {
    let steps: [ProjectTimelineStep]
    let completedSteps: [ProjectTimelineStep]

    var body: some View {
        GeometryReader { proxy in
            let stepWidth = proxy.size.width / CGFloat(max(steps.count, 1))

            ZStack(alignment: .topLeading) {
                ForEach(Array(steps.enumerated()), id: \.element) { index, step in
                    if index < steps.count - 1 {
                        Rectangle()
                            .fill(
                                completedSteps.contains(step)
                                    ? SettroTheme.ColorPalette.accent.opacity(0.4)
                                    : SettroTheme.ColorPalette.separator
                            )
                            .frame(width: stepWidth, height: 1)
                            .offset(
                                x: (CGFloat(index) * stepWidth) + (stepWidth / 2),
                                y: 9
                            )
                    }
                }

                HStack(spacing: 0) {
                    ForEach(Array(steps.enumerated()), id: \.element) { index, step in
                        let isCompleted = completedSteps.contains(step)
                        let isCurrent = !isCompleted && (index == 0 || completedSteps.contains(steps[index - 1]))

                        VStack(spacing: SettroTheme.Spacing.sm) {
                            ZStack {
                                if isCurrent {
                                    Circle()
                                        .fill(SettroTheme.ColorPalette.accent.opacity(0.25))
                                        .frame(width: 18, height: 18)
                                }

                                Circle()
                                    .fill(dotColor(isCompleted: isCompleted, isCurrent: isCurrent))
                                    .frame(width: 8, height: 8)
                            }
                            .frame(width: 18, height: 18)

                            Text(step.rawValue)
                                .font(SettroTheme.Typography.small)
                                .tracking(SettroTheme.Tracking.wide)
                                .textCase(.uppercase)
                                .foregroundStyle(
                                    isCompleted
                                        ? SettroTheme.ColorPalette.accent
                                        : SettroTheme.ColorPalette.tertiaryText
                                )
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                                .multilineTextAlignment(.center)
                                .frame(maxWidth: .infinity, alignment: .center)
                        }
                        .frame(width: stepWidth)
                    }
                }
            }
        }
        .frame(height: 36)
        .padding(.vertical, SettroTheme.Spacing.lg)
        .padding(.horizontal, SettroTheme.Spacing.sm)
    }

    private func dotColor(isCompleted: Bool, isCurrent: Bool) -> Color {
        if isCompleted || isCurrent { return SettroTheme.ColorPalette.accent }
        return SettroTheme.ColorPalette.tertiaryText.opacity(0.5)
    }
}

// MARK: - Hero Image (Shimmer loading, gradient fade)

struct SettroHeroImage: View {
    let url: String?
    var showFade: Bool = false
    var scalingMode: SettroHeroImageScalingMode = .fill

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                SettroTheme.ColorPalette.surfaceElevated

                if let urlString = url, let imageURL = URL(string: urlString) {
                    AsyncImage(url: imageURL) { phase in
                        switch phase {
                        case .success(let image):
                            configuredImage(image, size: proxy.size)
                                .transition(.opacity.animation(SettroTheme.Motion.gentle))
                        case .failure:
                            imagePlaceholder
                                .frame(width: proxy.size.width, height: proxy.size.height)
                        default:
                            SettroShimmer()
                                .frame(width: proxy.size.width, height: proxy.size.height)
                        }
                    }
                } else {
                    imagePlaceholder
                        .frame(width: proxy.size.width, height: proxy.size.height)
                }
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
            .overlay {
                if showFade {
                    SettroTheme.Gradients.heroFade
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous))
        }
    }

    @ViewBuilder
    private func configuredImage(_ image: Image, size: CGSize) -> some View {
        switch scalingMode {
        case .fill:
            image
                .resizable()
                .aspectRatio(contentMode: .fill)
                .frame(width: size.width, height: size.height)
                .clipped()
        case .fit:
            image
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(width: size.width, height: size.height)
        case .stretch:
            image
                .resizable()
                .frame(width: size.width, height: size.height)
        }
    }

    private var imagePlaceholder: some View {
        SettroTheme.ColorPalette.surfaceElevated
            .overlay {
                Image(systemName: "photo")
                    .font(.system(size: 20, weight: .light))
                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
            }
    }
}

// MARK: - Shimmer (Skeletal loader — replaces all spinners for content)

struct SettroShimmer: View {
    @State private var phase: CGFloat = -1

    var body: some View {
        SettroTheme.ColorPalette.surfaceElevated
            .overlay {
                GeometryReader { geo in
                    LinearGradient(
                        colors: [
                            .clear,
                            SettroTheme.ColorPalette.secondaryText.opacity(0.08),
                            .clear
                        ],
                        startPoint: .leading,
                        endPoint: .trailing
                    )
                    .frame(width: geo.size.width * 0.6)
                    .offset(x: phase * geo.size.width)
                }
                .clipped()
            }
            .onAppear {
                withAnimation(
                    .linear(duration: SettroTheme.Motion.shimmerDuration)
                    .repeatForever(autoreverses: false)
                ) {
                    phase = 1.5
                }
            }
    }
}

// MARK: - Input Field (Focus ring, premium label)

struct SettroInputField: View {
    let label: String
    @Binding var text: String
    let placeholder: String
    let axis: Axis
    @FocusState private var isFocused: Bool

    init(_ label: String, text: Binding<String>, placeholder: String = "", axis: Axis = .horizontal) {
        self.label = label
        self._text = text
        self.placeholder = placeholder
        self.axis = axis
    }

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
            Text(label)
                .settroLabel()

            TextField(placeholder, text: $text, axis: axis)
                .font(SettroTheme.Typography.body)
                .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.vertical, SettroTheme.Spacing.md)
                .background(SettroTheme.ColorPalette.surfaceElevated)
                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous)
                        .strokeBorder(
                            isFocused
                                ? SettroTheme.ColorPalette.accent.opacity(0.4)
                                : Color.clear,
                            lineWidth: 1.5
                        )
                )
                .tint(SettroTheme.ColorPalette.accent)
                .focused($isFocused)
                .animation(SettroTheme.Motion.quick, value: isFocused)
        }
    }
}

// MARK: - Project Row (Premium spacing, larger thumbnail)

struct ProjectRowView: View {
    let project: StudioProject

    var body: some View {
        HStack(spacing: SettroTheme.Spacing.lg) {
            SettroHeroImage(
                url: project.inputImageUrl,
                scalingMode: StudioProjectImageLayout.heroImageScalingMode(for: project)
            )
                .frame(width: 64, height: 64)
                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous))

            VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                Text(project.displayTitle)
                    .font(SettroTheme.Typography.bodyMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                    .lineLimit(1)

                Text(project.updatedText)
                    .font(SettroTheme.Typography.caption)
                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
            }

            Spacer(minLength: 0)

            SettroStatusBadge(status: project.status)
        }
        .padding(SettroTheme.Spacing.lg)
        .padding(.vertical, SettroTheme.Spacing.xs)
        .settroCardSurface()
    }
}

// MARK: - Project Context Menu

/// Adds long-press context menu with Rename and Delete actions to any project row.
struct ProjectContextMenuModifier: ViewModifier {
    let project: StudioProject
    @Environment(AppModel.self) private var appModel
    @State private var showRenameAlert = false
    @State private var showDeleteConfirmation = false
    @State private var renameText = ""

    func body(content: Content) -> some View {
        content
            .contextMenu {
                Button {
                    renameText = project.titleOverride ?? project.displayTitle
                    showRenameAlert = true
                } label: {
                    Label("Rename", systemImage: "pencil")
                }

                Divider()

                Button(role: .destructive) {
                    showDeleteConfirmation = true
                } label: {
                    Label("Delete", systemImage: "trash")
                }
            }
            .alert("Rename Project", isPresented: $showRenameAlert) {
                TextField("Project name", text: $renameText)
                Button("Save") {
                    let name = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !name.isEmpty else { return }
                    Task {
                        _ = try? await appModel.renameProject(projectID: project.id, title: name)
                    }
                }
                Button("Cancel", role: .cancel) {}
            }
            .confirmationDialog(
                "Delete \"\(project.displayTitle)\"?",
                isPresented: $showDeleteConfirmation,
                titleVisibility: .visible
            ) {
                Button("Delete Project", role: .destructive) {
                    Task {
                        try? await appModel.deleteProject(projectID: project.id)
                    }
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("This project and its generated content will be permanently removed.")
            }
    }
}

extension View {
    func projectContextMenu(for project: StudioProject) -> some View {
        modifier(ProjectContextMenuModifier(project: project))
    }
}

// MARK: - Error Banner

struct SettroErrorBanner: View {
    let message: String

    var body: some View {
        HStack(spacing: SettroTheme.Spacing.md) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(SettroTheme.ColorPalette.destructive)

            Text(message)
                .font(SettroTheme.Typography.caption)
                .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(SettroTheme.Spacing.lg)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(SettroTheme.ColorPalette.destructive.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.button, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SettroTheme.Radii.button, style: .continuous)
                .strokeBorder(SettroTheme.ColorPalette.destructive.opacity(0.15), lineWidth: 1)
        )
    }
}

// MARK: - Empty State (Composed, not just text)

struct SettroEmptyState: View {
    let icon: String
    let title: String
    let message: String
    var action: (() -> Void)?
    var actionLabel: String?

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.xl) {
            Image(systemName: icon)
                .font(.system(size: 32, weight: .ultraLight))
                .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)

            VStack(spacing: SettroTheme.Spacing.sm) {
                Text(title)
                    .font(SettroTheme.Typography.bodyMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)

                Text(message)
                    .font(SettroTheme.Typography.caption)
                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 260)
            }

            if let action, let actionLabel {
                Button(actionLabel, action: action)
                    .font(SettroTheme.Typography.captionMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.accent)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, SettroTheme.Spacing.hero)
    }
}

// MARK: - Social Connection Row

/// Brand marks adapted from the official Tabler Icons outline set.
/// Source SVGs:
/// - brand-instagram.svg
/// - brand-facebook.svg
struct SettroSocialBrandIcon: View {
    let channel: SocialChannel
    var color: Color = SettroTheme.ColorPalette.primaryText
    var size: CGFloat = 16
    var lineWidth: CGFloat = 2

    var body: some View {
        ZStack {
            switch channel {
            case .instagram:
                InstagramBrandShape()
                    .stroke(
                        color,
                        style: StrokeStyle(
                            lineWidth: scaledLineWidth,
                            lineCap: .round,
                            lineJoin: .round
                        )
                    )

                Circle()
                    .fill(color)
                    .frame(width: size * (2 / 24), height: size * (2 / 24))
                    .offset(x: size * (4.5 / 24), y: size * (-4.5 / 24))

            case .facebook:
                FacebookBrandShape()
                    .stroke(
                        color,
                        style: StrokeStyle(
                            lineWidth: scaledLineWidth,
                            lineCap: .round,
                            lineJoin: .round
                        )
                    )
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    private var scaledLineWidth: CGFloat {
        size * (lineWidth / 24)
    }
}

private struct InstagramBrandShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let scale = min(rect.width, rect.height) / 24
        let origin = CGPoint(
            x: rect.midX - (12 * scale),
            y: rect.midY - (12 * scale)
        )

        let roundedRect = CGRect(
            x: origin.x + (4 * scale),
            y: origin.y + (4 * scale),
            width: 16 * scale,
            height: 16 * scale
        )
        path.addRoundedRect(
            in: roundedRect,
            cornerSize: CGSize(width: 4 * scale, height: 4 * scale)
        )

        let innerCircle = CGRect(
            x: origin.x + (9 * scale),
            y: origin.y + (9 * scale),
            width: 6 * scale,
            height: 6 * scale
        )
        path.addEllipse(in: innerCircle)
        return path
    }
}

private struct FacebookBrandShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let scale = min(rect.width, rect.height) / 24
        let origin = CGPoint(
            x: rect.midX - (12 * scale),
            y: rect.midY - (12 * scale)
        )

        func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: origin.x + (x * scale), y: origin.y + (y * scale))
        }

        path.move(to: point(7, 10))
        path.addLine(to: point(7, 14))
        path.addLine(to: point(10, 14))
        path.addLine(to: point(10, 21))
        path.addLine(to: point(14, 21))
        path.addLine(to: point(14, 14))
        path.addLine(to: point(17, 14))
        path.addLine(to: point(18, 10))
        path.addLine(to: point(14, 10))
        path.addLine(to: point(14, 8))
        path.addArc(
            center: point(15, 8),
            radius: 1 * scale,
            startAngle: .degrees(180),
            endAngle: .degrees(270),
            clockwise: false
        )
        path.addLine(to: point(18, 7))
        path.addLine(to: point(18, 3))
        path.addLine(to: point(15, 3))
        path.addArc(
            center: point(15, 8),
            radius: 5 * scale,
            startAngle: .degrees(-90),
            endAngle: .degrees(180),
            clockwise: true
        )
        path.addLine(to: point(10, 10))
        path.addLine(to: point(7, 10))
        return path
    }
}

struct SocialConnectionRow: View {
    let channel: SocialChannel
    let connection: SocialConnection
    let isConnecting: Bool
    let onConnect: () -> Void

    init(
        channel: SocialChannel,
        connection: SocialConnection,
        isConnecting: Bool = false,
        onConnect: @escaping () -> Void
    ) {
        self.channel = channel
        self.connection = connection
        self.isConnecting = isConnecting
        self.onConnect = onConnect
    }

    var body: some View {
        HStack(spacing: SettroTheme.Spacing.lg) {
            SettroSocialBrandIcon(channel: channel, size: 18)
                .frame(width: 40, height: 40)
                .background(SettroTheme.ColorPalette.accentMuted)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            VStack(alignment: .leading, spacing: 2) {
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

            statusView
        }
        .padding(SettroTheme.Spacing.lg)
        .padding(.vertical, SettroTheme.Spacing.xs)
        .settroCardSurface()
    }

    @ViewBuilder
    private var statusView: some View {
        if isConnecting {
            HStack(spacing: SettroTheme.Spacing.xs) {
                ProgressView()
                    .controlSize(.small)
                    .tint(SettroTheme.ColorPalette.accent)
                Text("Connecting")
                    .font(SettroTheme.Typography.small)
                    .tracking(SettroTheme.Tracking.wide)
                    .textCase(.uppercase)
                    .foregroundStyle(SettroTheme.ColorPalette.accent)
            }
        } else if connection.needsReconnect {
            Button("Reconnect", action: onConnect)
                .font(SettroTheme.Typography.captionMedium)
                .foregroundStyle(SettroTheme.ColorPalette.destructive)
        } else if connection.connected {
            HStack(spacing: SettroTheme.Spacing.xs) {
                Circle()
                    .fill(SettroTheme.ColorPalette.success)
                    .frame(width: 6, height: 6)
                Text("Connected")
                    .font(SettroTheme.Typography.small)
                    .tracking(SettroTheme.Tracking.wide)
                    .textCase(.uppercase)
                    .foregroundStyle(SettroTheme.ColorPalette.success)
            }
        } else {
            Button("Connect", action: onConnect)
                .font(SettroTheme.Typography.captionMedium)
                .foregroundStyle(SettroTheme.ColorPalette.accent)
        }
    }
}

// MARK: - Preflight Check Row

struct PreflightCheckRow: View {
    let check: StudioPublishPreflightCheck

    var body: some View {
        HStack(spacing: SettroTheme.Spacing.md) {
            Image(systemName: check.isPassing ? "checkmark.circle.fill" : "xmark.circle.fill")
                .font(.system(size: 16))
                .foregroundStyle(
                    check.isPassing
                        ? SettroTheme.ColorPalette.success
                        : SettroTheme.ColorPalette.destructive
                )

            Text(check.title)
                .font(SettroTheme.Typography.body)
                .foregroundStyle(SettroTheme.ColorPalette.primaryText)

            Spacer()
        }
        .padding(.vertical, SettroTheme.Spacing.sm)
    }
}

// MARK: - Loading Indicator (For async operations, not content loading)

struct SettroActivityIndicator: View {
    let label: String

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.lg) {
            ProgressView()
                .tint(SettroTheme.ColorPalette.accent)
                .scaleEffect(0.9)

            Text(label)
                .font(SettroTheme.Typography.caption)
                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
        }
    }
}

// MARK: - Gradient Divider

struct SettroGradientDivider: View {
    var body: some View {
        LinearGradient(
            colors: [
                SettroTheme.ColorPalette.separator.opacity(0),
                SettroTheme.ColorPalette.separator,
                SettroTheme.ColorPalette.separator.opacity(0)
            ],
            startPoint: .leading,
            endPoint: .trailing
        )
        .frame(height: 1)
    }
}
