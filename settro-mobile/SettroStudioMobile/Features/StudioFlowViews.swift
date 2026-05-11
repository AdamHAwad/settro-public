import SwiftUI
@preconcurrency import AVFoundation

enum StudioHomeLayout {
    static let heroImageHeight: CGFloat = 240
}

enum StudioProjectImageLayout {
    static func heroImageScalingMode(for _: StudioProject?) -> SettroHeroImageScalingMode {
        .stretch
    }
}

// MARK: - Studio Home

struct StudioHomeView: View {
    @Environment(AppModel.self) private var appModel
    @State private var didAppear = false

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: 0) {
                // Header — restaurant name, generous top breathing room
                HomeHeader(session: appModel.session)
                    .padding(.bottom, SettroTheme.Spacing.section)
                    .settroAppear(didAppear)

                if let error = appModel.studioError {
                    SettroErrorBanner(message: error)
                        .padding(.bottom, SettroTheme.Spacing.xxl)
                }

                // Hero project card — the visual anchor
                if let project = appModel.latestProject {
                    HeroProjectCard(project: project)
                        .padding(.bottom, SettroTheme.Spacing.section)
                        .settroAppear(didAppear, delay: 0.06)
                }

                // All Projects CTA
                Button {
                    appModel.openProjectsHome()
                } label: {
                    HStack(spacing: SettroTheme.Spacing.sm) {
                        Image(systemName: "rectangle.grid.1x2")
                            .font(.system(size: 14, weight: .medium))
                        Text("All Projects")
                    }
                }
                .buttonStyle(SettroButton(variant: .secondary))
                .padding(.bottom, SettroTheme.Spacing.section)
                .settroAppear(didAppear, delay: 0.12)

                // Recent activity
                if appModel.projects.count > 1 {
                    RecentActivitySection()
                        .settroAppear(didAppear, delay: 0.18)
                }
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.xl)
            .padding(.bottom, 100) // room for custom tab bar
        }
        .settroScreen(glow: true)
        .navigationTitle("Studio")
        .refreshable {
            try? await appModel.refreshProjects()
        }
        .accessibilityIdentifier("studio.home")
        .onAppear { withAnimation(SettroTheme.Motion.appear) { didAppear = true } }
    }
}

// MARK: - Studio Home Subviews

private struct HomeHeader: View {
    let session: MobileSession?

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
            if let name = session?.restaurant.name {
                Text(name)
                    .font(SettroTheme.Typography.largeTitle)
                    .settroHeadline()
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)
            }

            if let user = session?.user, let first = user.firstName {
                Text(first)
                    .font(SettroTheme.Typography.caption)
                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct HeroProjectCard: View {
    let project: StudioProject
    @Environment(AppModel.self) private var appModel

    var body: some View {
        Button {
            appModel.openProject(project)
        } label: {
            VStack(alignment: .leading, spacing: 0) {
                // Hero image with gradient fade at bottom
                SettroHeroImage(
                    url: project.inputImageUrl,
                    showFade: true,
                    scalingMode: StudioProjectImageLayout.heroImageScalingMode(for: project)
                )
                    .frame(height: StudioHomeLayout.heroImageHeight)
                    .frame(maxWidth: .infinity)

                // Metadata section with generous padding
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                            Text(project.displayTitle)
                                .font(SettroTheme.Typography.screenTitle)
                                .settroHeadline()
                                .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                                .lineLimit(1)

                            Text(project.displaySubtitle)
                                .font(SettroTheme.Typography.caption)
                                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                                .lineLimit(2)
                        }

                        Spacer(minLength: SettroTheme.Spacing.lg)

                        SettroStatusBadge(status: project.status)
                    }

                    SettroGradientDivider()

                    Text(project.updatedText)
                        .font(SettroTheme.Typography.small)
                        .tracking(SettroTheme.Tracking.wide)
                        .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                }
                .padding(SettroTheme.Spacing.xl)
            }
            .settroHeroSurface()
        }
        .buttonStyle(.plain)
    }
}

private struct RecentActivitySection: View {
    @Environment(AppModel.self) private var appModel

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.lg) {
            SettroSectionHeader("Recent", trailing: "View All") {
                appModel.openProjectsHome()
            }

            VStack(spacing: SettroTheme.Spacing.md) {
                ForEach(appModel.projects.prefix(3)) { project in
                    Button {
                        appModel.openProject(project)
                    } label: {
                        ProjectRowView(project: project)
                    }
                    .buttonStyle(.plain)
                    .projectContextMenu(for: project)
                }
            }
        }
    }
}

// MARK: - Project Detail

struct ProjectDetailView: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @State private var error: String?
    @State private var didAppear = false
    @State private var showRenameAlert = false
    @State private var showDeleteConfirmation = false
    @State private var renameText = ""

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            if let project {
                ProjectDetailContent(project: project, error: error, didAppear: didAppear)
            } else {
                SettroEmptyState(
                    icon: "questionmark.folder",
                    title: "Project not found",
                    message: "This project may have been removed."
                )
            }
        }
        .settroScreen()
        .navigationTitle(project?.displayTitle ?? "Project")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button {
                        renameText = project?.titleOverride ?? project?.displayTitle ?? ""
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
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .font(.system(size: 17, weight: .medium))
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                }
                .accessibilityIdentifier("project.detail.menu")
            }
        }
        .alert("Rename Project", isPresented: $showRenameAlert) {
            TextField("Project name", text: $renameText)
            Button("Save") {
                let name = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !name.isEmpty else { return }
                Task {
                    _ = try? await appModel.renameProject(projectID: projectID, title: name)
                }
            }
            Button("Cancel", role: .cancel) {}
        }
        .confirmationDialog(
            "Delete \"\(project?.displayTitle ?? "Project")\"?",
            isPresented: $showDeleteConfirmation,
            titleVisibility: .visible
        ) {
            Button("Delete Project", role: .destructive) {
                Task {
                    try? await appModel.deleteProject(projectID: projectID)
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This project and its generated content will be permanently removed.")
        }
        .task { await pollIfNeeded() }
        .accessibilityIdentifier("project.detail")
        .onAppear { withAnimation(SettroTheme.Motion.appear) { didAppear = true } }
    }

    private func pollIfNeeded() async {
        guard let project, project.status == .generating || project.status == .publishing else { return }
        while !Task.isCancelled {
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

private struct ProjectDetailContent: View {
    let project: StudioProject
    let error: String?
    let didAppear: Bool
    @Environment(AppModel.self) private var appModel

    var body: some View {
        VStack(spacing: 0) {
            // Hero image — generous top breathing room, full-bleed with depth
            SettroHeroImage(
                url: project.inputImageUrl,
                showFade: true,
                scalingMode: StudioProjectImageLayout.heroImageScalingMode(for: project)
            )
                .frame(height: 280)
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous))
                .shadow(color: SettroTheme.Shadows.heroColor, radius: 20, y: 10)
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .settroAppear(didAppear)

            VStack(spacing: SettroTheme.Spacing.section) {
                // Title + Status — clear hierarchy
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(project.displayTitle)
                            .font(SettroTheme.Typography.largeTitle)
                            .settroHeadline()
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                            .lineLimit(2)

                        Spacer(minLength: SettroTheme.Spacing.md)

                        SettroStatusBadge(status: project.status)
                    }

                    // Concept summary — readable, not a wall
                    if !project.heroSubtitle.isEmpty {
                        Text(project.heroSubtitle)
                            .font(SettroTheme.Typography.body)
                            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                            .lineSpacing(4)
                            .lineLimit(3)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .settroAppear(didAppear, delay: 0.05)

                // Timeline stepper
                SettroTimeline(
                    steps: ProjectTimelineStep.allCases,
                    completedSteps: project.completedSteps
                )
                .settroAppear(didAppear, delay: 0.1)

                if let error {
                    SettroErrorBanner(message: error)
                }

                // Status-driven CTA
                projectCTA
                    .settroAppear(didAppear, delay: 0.15)
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.section)
        }
        .padding(.top, SettroTheme.Spacing.md)
        .padding(.bottom, 120) // clearance for tab bar
    }

    @ViewBuilder
    private var projectCTA: some View {
        switch project.status {
        case .draft:
            if project.inputImageUrl == nil {
                Button("Add Source Image") {
                    appModel.beginSourceFlow(for: project.id)
                }
                .buttonStyle(SettroButton(variant: .primary))
            } else if project.isReadyToGenerate {
                Button("Generate Reel") {
                    appModel.continueToGeneration(for: project.id)
                    Task { _ = try? await appModel.generateProject(projectID: project.id) }
                }
                .buttonStyle(SettroButton(variant: .primary))
            } else {
                Button("Start Studio Agent") {
                    appModel.continueToAgent(for: project.id)
                }
                .buttonStyle(SettroButton(variant: .primary))
            }
        case .generating:
            Button("View Progress") {
                appModel.continueToGeneration(for: project.id)
            }
            .buttonStyle(SettroButton(variant: .secondary))
        case .ready:
            Button("Review Draft") {
                appModel.continueToDraftReview(for: project.id)
            }
            .buttonStyle(SettroButton(variant: .primary))
        case .failed:
            Button("Try Again") {
                appModel.continueToAgent(for: project.id)
            }
            .buttonStyle(SettroButton(variant: .primary))
        case .publishing:
            Button("Publishing") {}
                .buttonStyle(SettroButton(variant: .secondary))
                .disabled(true)
        case .published:
            Button("View Result") {
                appModel.showPublishResult(for: project.id)
            }
            .buttonStyle(SettroButton(variant: .secondary))
        }
    }
}

// MARK: - Source Picker (Camera-first)

struct SourcePickerView: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @Environment(\.hapticsPlayer) private var haptics
    @State private var cameraManager = CameraSessionManager()
    @State private var isCapturing = false
    @State private var flashOn = false
    @State private var didAppear = false

    var body: some View {
        ZStack {
            // Full-bleed camera preview
            CameraPreviewLayer(session: cameraManager.session)
                .ignoresSafeArea()

            // Permission / error fallback
            if !cameraManager.isAuthorized {
                cameraPermissionOverlay
            }

            // Bottom controls overlay
            VStack {
                Spacer()

                controlBar
                    .padding(.bottom, SettroTheme.Spacing.xxl)
                    .opacity(didAppear ? 1 : 0)
                    .offset(y: didAppear ? 0 : 30)
            }
        }
        .navigationTitle("Source")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .sensoryFeedback(.selection, trigger: flashOn)
        .accessibilityIdentifier("source.picker")
        .task { await cameraManager.start() }
        .onDisappear { cameraManager.stop() }
        .onAppear { withAnimation(SettroTheme.Motion.appear) { didAppear = true } }
    }

    // MARK: - Bottom Control Bar

    private var controlBar: some View {
        HStack(alignment: .bottom) {
            // Gallery button — bottom left
            galleryButton

            Spacer()

            // Capture button — center
            captureButton

            Spacer()

            // Flash toggle — bottom right
            flashButton
        }
        .padding(.horizontal, SettroTheme.Spacing.xxl)
    }

    private var galleryButton: some View {
        Button {
            appModel.activeSheet = .sourceGallery(projectID: projectID)
        } label: {
            Image(systemName: "photo.on.rectangle")
                .font(.system(size: 22, weight: .medium))
                .foregroundStyle(Color.white)
                .frame(width: 52, height: 52)
                .background(Color.white.opacity(0.15))
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.2), lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
    }

    private var captureButton: some View {
        Button {
            capturePhoto()
        } label: {
            ZStack {
                // Outer ring
                Circle()
                    .strokeBorder(Color.white, lineWidth: 4)
                    .frame(width: 76, height: 76)

                // Inner fill
                Circle()
                    .fill(Color.white)
                    .frame(width: 64, height: 64)
                    .scaleEffect(isCapturing ? 0.85 : 1.0)
                    .animation(SettroTheme.Motion.interactive, value: isCapturing)
            }
            .shadow(color: Color.black.opacity(0.3), radius: 12, y: 4)
        }
        .buttonStyle(.plain)
        .disabled(isCapturing || !cameraManager.isAuthorized)
    }

    private var flashButton: some View {
        Button {
            flashOn.toggle()
            cameraManager.setFlash(flashOn)
        } label: {
            Image(systemName: flashOn ? "bolt.fill" : "bolt.slash")
                .font(.system(size: 18, weight: .medium))
                .foregroundStyle(flashOn ? SettroTheme.ColorPalette.accent : Color.white.opacity(0.6))
                .frame(width: 52, height: 52)
                .background(Color.white.opacity(0.15))
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.2), lineWidth: 1)
                )
                .animation(SettroTheme.Motion.quick, value: flashOn)
        }
        .buttonStyle(.plain)
    }

    // MARK: - Permission Overlay

    private var cameraPermissionOverlay: some View {
        ZStack {
            SettroTheme.ColorPalette.background.ignoresSafeArea()

            VStack(spacing: SettroTheme.Spacing.xxl) {
                Image(systemName: "camera")
                    .font(.system(size: 48, weight: .ultraLight))
                    .foregroundStyle(SettroTheme.ColorPalette.accent)

                VStack(spacing: SettroTheme.Spacing.md) {
                    Text("Camera access needed")
                        .font(SettroTheme.Typography.screenTitle)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                    Text("Allow camera access in Settings to capture source images, or use the gallery below.")
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        .multilineTextAlignment(.center)
                        .lineSpacing(3)
                }

                Button("Open Gallery") {
                    appModel.activeSheet = .sourceGallery(projectID: projectID)
                }
                .buttonStyle(SettroButton(variant: .primary))
            }
            .padding(.horizontal, SettroTheme.Spacing.xxl)
        }
    }

    // MARK: - Capture

    private func capturePhoto() {
        guard !isCapturing, cameraManager.isAuthorized else { return }
        isCapturing = true
        Task {
            defer { isCapturing = false }
            guard let data = await cameraManager.capturePhoto() else { return }
            haptics.play(.impact(.rigid))
            appModel.beginAgentFlowForUploadedImage(
                projectID: projectID,
                data: data,
                mimeType: "image/jpeg"
            )
        }
    }
}

// MARK: - Camera Preview (UIKit bridge)

@MainActor
struct CameraPreviewLayer: UIViewRepresentable {
    let session: AVCaptureSession

    func makeUIView(context: Context) -> CameraPreviewUIView {
        let view = CameraPreviewUIView()
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ uiView: CameraPreviewUIView, context: Context) {
        uiView.previewLayer.session = session
    }
}

final class CameraPreviewUIView: UIView {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}

// MARK: - Camera Session Manager

@MainActor
@Observable
final class CameraSessionManager: NSObject {
    let session: AVCaptureSession
    private(set) var isAuthorized = false
    private let photoOutput = AVCapturePhotoOutput()
    private let sessionQueue = DispatchQueue(label: "com.settro.camera-session")
    private let sessionBox: CaptureSessionBox
    private var captureDelegate: PhotoCaptureDelegate?

    override init() {
        let session = AVCaptureSession()
        self.session = session
        self.sessionBox = CaptureSessionBox(session: session)
        super.init()
    }

    func start() async {
        let status = AVCaptureDevice.authorizationStatus(for: .video)
        switch status {
        case .authorized:
            isAuthorized = true
        case .notDetermined:
            isAuthorized = await AVCaptureDevice.requestAccess(for: .video)
        default:
            isAuthorized = false
            return
        }

        guard isAuthorized else { return }
        configureSession()
    }

    func stop() {
        let sessionBox = self.sessionBox
        sessionQueue.async {
            guard sessionBox.session.isRunning else { return }
            sessionBox.session.stopRunning()
        }
    }

    func setFlash(_ on: Bool) {
        guard let device = AVCaptureDevice.default(for: .video),
              device.hasTorch else { return }
        try? device.lockForConfiguration()
        device.torchMode = on ? .on : .off
        device.unlockForConfiguration()
    }

    func capturePhoto() async -> Data? {
        await withCheckedContinuation { continuation in
            let settings = AVCapturePhotoSettings()
            let delegate = PhotoCaptureDelegate { data in
                continuation.resume(returning: data)
            }
            self.captureDelegate = delegate
            photoOutput.capturePhoto(with: settings, delegate: delegate)
        }
    }

    private func configureSession() {
        session.beginConfiguration()
        session.sessionPreset = .photo

        guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: camera),
              session.canAddInput(input) else {
            session.commitConfiguration()
            return
        }
        session.addInput(input)

        if session.canAddOutput(photoOutput) {
            session.addOutput(photoOutput)
        }

        session.commitConfiguration()

        let sessionBox = self.sessionBox
        sessionQueue.async {
            guard !sessionBox.session.isRunning else { return }
            sessionBox.session.startRunning()
        }
    }
}

final class CaptureSessionBox: @unchecked Sendable {
    let session: AVCaptureSession

    init(session: AVCaptureSession) {
        self.session = session
    }
}

final class PhotoCaptureDelegate: NSObject, AVCapturePhotoCaptureDelegate {
    private let completion: (Data?) -> Void

    init(completion: @escaping (Data?) -> Void) {
        self.completion = completion
    }

    func photoOutput(
        _ output: AVCapturePhotoOutput,
        didFinishProcessingPhoto photo: AVCapturePhoto,
        error: Error?
    ) {
        completion(photo.fileDataRepresentation())
    }
}
