import PhotosUI
import SwiftUI

// MARK: - Sheet Router

struct SheetRouter: View {
    let sheet: AppSheet
    @Environment(AppModel.self) private var appModel

    var body: some View {
        NavigationStack {
            sheetContent
                .environment(appModel)
        }
    }

    @ViewBuilder
    private var sheetContent: some View {
        switch sheet {
        case .cameraPicker(let projectID):
            CameraPickerSheet(projectID: projectID)
        case .photoLibrary(let projectID):
            PhotoLibrarySheet(projectID: projectID)
        case .restaurantAssets(let projectID):
            RestaurantAssetsSheet(projectID: projectID)
        case .sourceGallery(let projectID):
            SourceGallerySheet(projectID: projectID)
        case .captionEditor(let projectID):
            CaptionEditorSheet(projectID: projectID)
        case .facebookPageSelection(let projectID, let pendingSessionID):
            FacebookPageSelectionSheet(projectID: projectID, pendingSessionID: pendingSessionID)
        case .connectInstagram(let projectID):
            SocialConnectSheet(channel: .instagram, projectID: projectID)
        case .connectFacebook(let projectID):
            SocialConnectSheet(channel: .facebook, projectID: projectID)
        }
    }
}

// MARK: - Camera Picker Sheet

struct CameraPickerSheet: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.section) {
            Spacer()

            VStack(spacing: SettroTheme.Spacing.xl) {
                Image(systemName: "camera")
                    .font(.system(size: 40, weight: .ultraLight))
                    .foregroundStyle(SettroTheme.ColorPalette.accent)

                Text("Camera access is handled by the system camera picker.")
                    .font(SettroTheme.Typography.body)
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                    .multilineTextAlignment(.center)
                    .lineSpacing(3)
            }

            Spacer()
        }
        .padding(.horizontal, SettroTheme.Spacing.xxl)
        .settroScreen()
        .navigationTitle("Take Photo")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }
        }
    }
}

// MARK: - Photo Library Sheet

struct PhotoLibrarySheet: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @Environment(\.hapticsPlayer) private var haptics
    @Environment(\.dismiss) private var dismiss
    @State private var selectedItem: PhotosPickerItem?
    @State private var isUploading = false
    @State private var error: String?

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.xxl) {
            if isUploading {
                Spacer()
                SettroActivityIndicator(label: "Uploading")
                Spacer()
            } else {
                PhotosPicker(
                    selection: $selectedItem,
                    matching: .images,
                    photoLibrary: .shared()
                ) {
                    VStack(spacing: SettroTheme.Spacing.xl) {
                        Image(systemName: "photo.on.rectangle")
                            .font(.system(size: 40, weight: .ultraLight))
                            .foregroundStyle(SettroTheme.ColorPalette.accent)

                        Text("Choose a photo")
                            .font(SettroTheme.Typography.bodyMedium)
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                }
            }
        }
        .settroScreen()
        .navigationTitle("Photo Library")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }
        }
        .onChange(of: selectedItem) { _, newItem in
            guard let newItem else { return }
            uploadSelectedPhoto(newItem)
        }
    }

    private func uploadSelectedPhoto(_ item: PhotosPickerItem) {
        isUploading = true
        Task {
            defer { isUploading = false }
            do {
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    error = "Could not load the selected photo."
                    return
                }
                haptics.play(.impact(.light))
                dismiss()
                appModel.beginAgentFlowForUploadedImage(
                    projectID: projectID,
                    data: data,
                    mimeType: "image/jpeg"
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - Restaurant Assets Sheet

struct RestaurantAssetsSheet: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @Environment(\.hapticsPlayer) private var haptics
    @Environment(\.dismiss) private var dismiss
    @State private var isRefreshing = false
    @State private var isImporting = false
    @State private var error: String?

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    private var candidates: [StudioWebsiteCandidate] {
        project?.websiteCandidates ?? []
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: SettroTheme.Spacing.xxl) {
                if candidates.isEmpty && !isRefreshing {
                    SettroEmptyState(
                        icon: "globe",
                        title: "No website images found",
                        message: "Try refreshing to scan your restaurant website for images.",
                        action: { refreshAssets() },
                        actionLabel: "Refresh Website"
                    )
                } else {
                    candidateGrid
                }

                if let error {
                    SettroErrorBanner(message: error)
                }
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.xl)
            .padding(.bottom, SettroTheme.Spacing.section)
        }
        .settroScreen()
        .navigationTitle("Website Images")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }
            ToolbarItem(placement: .primaryAction) {
                Button {
                    refreshAssets()
                } label: {
                    if isRefreshing {
                        ProgressView()
                            .tint(SettroTheme.ColorPalette.accent)
                    } else {
                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 14, weight: .medium))
                    }
                }
                .disabled(isRefreshing)
            }
        }
    }

    private var candidateGrid: some View {
        LazyVGrid(columns: [
            GridItem(.flexible(), spacing: SettroTheme.Spacing.md),
            GridItem(.flexible(), spacing: SettroTheme.Spacing.md),
        ], spacing: SettroTheme.Spacing.md) {
            ForEach(candidates) { candidate in
                Button {
                    importCandidate(candidate)
                } label: {
                    SettroHeroImage(url: candidate.url)
                        .frame(height: 140)
                        .shadow(
                            color: SettroTheme.Shadows.cardColor,
                            radius: 8,
                            y: 4
                        )
                        .overlay {
                            if isImporting {
                                SettroTheme.ColorPalette.background.opacity(0.5)
                                    .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous))
                                ProgressView()
                                    .tint(SettroTheme.ColorPalette.accent)
                            }
                        }
                }
                .buttonStyle(.plain)
                .disabled(isImporting)
            }
        }
    }

    private func refreshAssets() {
        guard !isRefreshing else { return }
        isRefreshing = true
        Task {
            defer { isRefreshing = false }
            _ = try? await appModel.refreshWebsiteAssets(projectID: projectID)
        }
    }

    private func importCandidate(_ candidate: StudioWebsiteCandidate) {
        guard !isImporting else { return }
        isImporting = true
        error = nil
        Task {
            defer { isImporting = false }
            haptics.play(.impact(.light))
            dismiss()
            appModel.beginAgentFlowForWebsiteAsset(
                projectID: projectID,
                imageUrl: candidate.url,
                websiteUrl: project?.websiteUrl
            )
        }
    }
}

// MARK: - Source Gallery Sheet (Photos + Website tabs)

struct SourceGallerySheet: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @Environment(\.hapticsPlayer) private var haptics
    @Environment(\.dismiss) private var dismiss

    enum GalleryTab: String, CaseIterable {
        case photos = "Photos"
        case website = "Website"
    }

    @State private var selectedTab: GalleryTab = .photos
    @State private var selectedItem: PhotosPickerItem?
    @State private var isUploading = false
    @State private var isImporting = false
    @State private var isRefreshing = false
    @State private var error: String?

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    private var candidates: [StudioWebsiteCandidate] {
        project?.websiteCandidates ?? []
    }

    private var hasWebsite: Bool {
        project?.websiteUrl != nil
    }

    private var selectedChannelTrigger: String {
        selectedTab.rawValue
    }

    var body: some View {
        VStack(spacing: 0) {
            // Tab picker — only show if website is available
            if hasWebsite {
                galleryTabPicker
                    .padding(.top, SettroTheme.Spacing.md)
                    .padding(.horizontal, SettroTheme.Spacing.lg)
            }

            // Tab content
            Group {
                switch selectedTab {
                case .photos:
                    photosTabContent
                case .website:
                    websiteTabContent
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            if let error {
                SettroErrorBanner(message: error)
                    .padding(.horizontal, SettroTheme.Spacing.lg)
                    .padding(.bottom, SettroTheme.Spacing.md)
            }
        }
        .settroScreen()
        .navigationTitle("Gallery")
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(.selection, trigger: selectedChannelTrigger)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }
        }
    }

    // MARK: - Tab Picker

    private var galleryTabPicker: some View {
        HStack(spacing: 0) {
            ForEach(GalleryTab.allCases, id: \.self) { tab in
                Button {
                    withAnimation(SettroTheme.Motion.quick) {
                        selectedTab = tab
                    }
                } label: {
                    Text(tab.rawValue)
                        .font(SettroTheme.Typography.captionMedium)
                        .tracking(SettroTheme.Tracking.wide)
                        .foregroundStyle(
                            selectedTab == tab
                                ? SettroTheme.ColorPalette.primaryText
                                : SettroTheme.ColorPalette.tertiaryText
                        )
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, SettroTheme.Spacing.md)
                        .background(
                            selectedTab == tab
                                ? SettroTheme.ColorPalette.surfaceElevated
                                : Color.clear
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(3)
        .background(SettroTheme.ColorPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    // MARK: - Photos Tab

    private var photosTabContent: some View {
        VStack(spacing: SettroTheme.Spacing.xxl) {
            if isUploading {
                Spacer()
                SettroActivityIndicator(label: "Uploading")
                Spacer()
            } else {
                PhotosPicker(
                    selection: $selectedItem,
                    matching: .images,
                    photoLibrary: .shared()
                ) {
                    VStack(spacing: SettroTheme.Spacing.xl) {
                        Image(systemName: "photo.on.rectangle")
                            .font(.system(size: 40, weight: .ultraLight))
                            .foregroundStyle(SettroTheme.ColorPalette.accent)

                        Text("Choose a photo")
                            .font(SettroTheme.Typography.bodyMedium)
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                        Text("Tap to browse your photo library")
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
        }
        .onChange(of: selectedItem) { _, newItem in
            guard let newItem else { return }
            uploadSelectedPhoto(newItem)
        }
    }

    private func uploadSelectedPhoto(_ item: PhotosPickerItem) {
        isUploading = true
        error = nil
        Task {
            defer { isUploading = false }
            do {
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    error = "Could not load the selected photo."
                    return
                }
                haptics.play(.impact(.light))
                dismiss()
                appModel.beginAgentFlowForUploadedImage(
                    projectID: projectID,
                    data: data,
                    mimeType: "image/jpeg"
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    // MARK: - Website Tab

    private var websiteTabContent: some View {
        Group {
            if candidates.isEmpty && !isRefreshing {
                VStack(spacing: SettroTheme.Spacing.xxl) {
                    SettroEmptyState(
                        icon: "globe",
                        title: "No website images found",
                        message: "Refresh to scan your restaurant website for images.",
                        action: { refreshAssets() },
                        actionLabel: "Refresh Website"
                    )
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if isRefreshing {
                VStack {
                    Spacer()
                    SettroActivityIndicator(label: "Scanning website")
                    Spacer()
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView(showsIndicators: false) {
                    websiteCandidateGrid
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.xl)
                        .padding(.bottom, SettroTheme.Spacing.section)
                }
            }
        }
    }

    private var websiteCandidateGrid: some View {
        LazyVGrid(columns: [
            GridItem(.flexible(), spacing: SettroTheme.Spacing.md),
            GridItem(.flexible(), spacing: SettroTheme.Spacing.md),
        ], spacing: SettroTheme.Spacing.md) {
            ForEach(candidates) { candidate in
                Button {
                    importCandidate(candidate)
                } label: {
                    WebsiteGalleryTile(
                        url: candidate.url,
                        isImporting: isImporting
                    )
                }
                .buttonStyle(.plain)
                .disabled(isImporting)
            }
        }
    }

    private func refreshAssets() {
        guard !isRefreshing else { return }
        isRefreshing = true
        Task {
            defer { isRefreshing = false }
            _ = try? await appModel.refreshWebsiteAssets(projectID: projectID)
        }
    }

    private func importCandidate(_ candidate: StudioWebsiteCandidate) {
        guard !isImporting else { return }
        isImporting = true
        error = nil
        Task {
            defer { isImporting = false }
            haptics.play(.impact(.light))
            dismiss()
            appModel.beginAgentFlowForWebsiteAsset(
                projectID: projectID,
                imageUrl: candidate.url,
                websiteUrl: project?.websiteUrl
            )
        }
    }
}

private struct WebsiteGalleryTile: View {
    let url: String
    let isImporting: Bool

    var body: some View {
        Color.clear
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                SettroHeroImage(url: url)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .clipShape(
                RoundedRectangle(
                    cornerRadius: SettroTheme.Radii.heroImage,
                    style: .continuous
                )
            )
            .clipped()
            .shadow(
                color: SettroTheme.Shadows.cardColor,
                radius: 8,
                y: 4
            )
            .overlay {
                if isImporting {
                    RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous)
                        .fill(SettroTheme.ColorPalette.background.opacity(0.5))
                    ProgressView()
                        .tint(SettroTheme.ColorPalette.accent)
                }
            }
            .contentShape(
                RoundedRectangle(
                    cornerRadius: SettroTheme.Radii.heroImage,
                    style: .continuous
                )
            )
    }
}

// MARK: - Caption Editor Sheet

struct CaptionEditorSheet: View {
    let projectID: String
    @Environment(AppModel.self) private var appModel
    @Environment(\.dismiss) private var dismiss
    @State private var captionText = ""
    @State private var isSaving = false

    private var project: StudioProject? {
        appModel.project(for: projectID)
    }

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.xxl) {
            TextEditor(text: $captionText)
                .font(SettroTheme.Typography.body)
                .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                .scrollContentBackground(.hidden)
                .padding(SettroTheme.Spacing.lg)
                .background(SettroTheme.ColorPalette.surfaceElevated)
                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
                .frame(minHeight: 180)
                .tint(SettroTheme.ColorPalette.accent)

            Spacer()

            Button(action: saveCaption) {
                HStack(spacing: SettroTheme.Spacing.sm) {
                    if isSaving {
                        ProgressView()
                            .tint(SettroTheme.ColorPalette.background)
                    }
                    Text(isSaving ? "Saving" : "Save Caption")
                }
            }
            .buttonStyle(SettroButton(variant: .primary))
            .disabled(isSaving)
        }
        .padding(.horizontal, SettroTheme.Spacing.lg)
        .padding(.top, SettroTheme.Spacing.xl)
        .padding(.bottom, SettroTheme.Spacing.xxl)
        .settroScreen()
        .navigationTitle("Edit Caption")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }
        }
        .onAppear {
            captionText = project?.captionPreview ?? ""
        }
    }

    private func saveCaption() {
        guard !isSaving else { return }
        isSaving = true
        Task {
            defer { isSaving = false }
            _ = try? await appModel.updateProjectCaption(projectID: projectID, caption: captionText)
            dismiss()
        }
    }
}

// MARK: - Facebook Page Selection Sheet

struct FacebookPageSelectionSheet: View {
    let projectID: String?
    let pendingSessionID: String
    @Environment(AppModel.self) private var appModel
    @Environment(\.dismiss) private var dismiss
    @State private var pages: [FacebookPendingPage] = []
    @State private var isLoading = true
    @State private var isSelecting = false
    @State private var error: String?

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.xxl) {
            if isLoading {
                Spacer()
                SettroActivityIndicator(label: "Loading pages")
                Spacer()
            } else if pages.isEmpty {
                SettroEmptyState(
                    icon: "rectangle.portrait",
                    title: "No pages found",
                    message: "No Facebook pages were found for this account."
                )
            } else {
                pageList
            }

            if let error {
                SettroErrorBanner(message: error)
                    .padding(.horizontal, SettroTheme.Spacing.lg)
            }
        }
        .settroScreen()
        .navigationTitle("Select Page")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }
        }
        .task { await loadPages() }
    }

    private var pageList: some View {
        ScrollView(showsIndicators: false) {
            LazyVStack(spacing: SettroTheme.Spacing.md) {
                ForEach(pages) { page in
                    Button {
                        selectPage(page)
                    } label: {
                        HStack(spacing: SettroTheme.Spacing.lg) {
                            Image(systemName: "rectangle.portrait")
                                .font(.system(size: 16, weight: .medium))
                                .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                                .frame(width: 40, height: 40)
                                .background(SettroTheme.ColorPalette.accentMuted)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                            Text(page.name ?? "Unnamed Page")
                                .font(SettroTheme.Typography.bodyMedium)
                                .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                            Spacer()

                            if isSelecting {
                                ProgressView()
                                    .tint(SettroTheme.ColorPalette.accent)
                            } else {
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 11, weight: .semibold))
                                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                            }
                        }
                        .padding(SettroTheme.Spacing.lg)
                        .padding(.vertical, SettroTheme.Spacing.xs)
                        .settroCardSurface()
                    }
                    .buttonStyle(.plain)
                    .disabled(isSelecting)
                }
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.top, SettroTheme.Spacing.xl)
        }
    }

    private func loadPages() async {
        do {
            let response = try await appModel.fetchPendingFacebookPages(pendingSessionID: pendingSessionID)
            pages = response.candidatePages
        } catch {
            self.error = error.localizedDescription
        }
        isLoading = false
    }

    private func selectPage(_ page: FacebookPendingPage) {
        guard !isSelecting else { return }
        isSelecting = true
        Task {
            defer { isSelecting = false }
            do {
                try await appModel.selectFacebookPage(
                    pendingSessionID: pendingSessionID,
                    pageID: page.id,
                    projectID: projectID
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - Social Connect Sheet

struct SocialConnectSheet: View {
    let channel: SocialChannel
    let projectID: String?
    @Environment(AppModel.self) private var appModel
    @Environment(\.dismiss) private var dismiss
    @State private var isConnecting = false
    @State private var error: String?

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.section) {
            Spacer()

            VStack(spacing: SettroTheme.Spacing.xxl) {
                SettroSocialBrandIcon(
                    channel: channel,
                    color: SettroTheme.ColorPalette.primaryText,
                    size: 40
                )

                VStack(spacing: SettroTheme.Spacing.md) {
                    Text("Connect \(channel.title)")
                        .font(SettroTheme.Typography.screenTitle)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                    Text("Sign in to your \(channel.title) account to publish reels directly from Studio.")
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        .multilineTextAlignment(.center)
                        .lineSpacing(3)
                }
            }

            if let error {
                SettroErrorBanner(message: error)
            }

            Spacer()

            Button(action: connect) {
                HStack(spacing: SettroTheme.Spacing.sm) {
                    if isConnecting {
                        ProgressView()
                            .tint(SettroTheme.ColorPalette.background)
                    }
                    Text(isConnecting ? "Connecting" : "Connect \(channel.title)")
                }
            }
            .buttonStyle(SettroButton(variant: .primary))
            .disabled(isConnecting)
        }
        .padding(.horizontal, SettroTheme.Spacing.xxl)
        .padding(.bottom, SettroTheme.Spacing.section)
        .settroScreen()
        .navigationTitle("Connect")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }
        }
    }

    private func connect() {
        guard !isConnecting else { return }
        isConnecting = true
        Task {
            defer { isConnecting = false }
            do {
                try await appModel.connectSocial(channel: channel, projectID: projectID)
                dismiss()
            } catch {
                self.error = socialConnectErrorMessage(for: error, channel: channel)
            }
        }
    }
}
