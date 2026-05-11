import SwiftUI

enum SettroTheme {
    // MARK: - Color Palette (Amber Noir)

    enum ColorPalette {
        static let background = Color(red: 0.078, green: 0.071, blue: 0.063)       // #141210
        static let surface = Color(red: 0.118, green: 0.106, blue: 0.090)          // #1E1B17
        static let surfaceElevated = Color(red: 0.165, green: 0.149, blue: 0.125)  // #2A2620
        static let accent = Color(red: 0.831, green: 0.627, blue: 0.329)           // #D4A054
        static let accentSubtle = Color(red: 0.831, green: 0.627, blue: 0.329).opacity(0.15)
        static let accentMuted = Color(red: 0.831, green: 0.627, blue: 0.329).opacity(0.08)
        static let primaryText = Color(red: 0.949, green: 0.929, blue: 0.902)      // #F2EDE6
        static let secondaryText = Color(red: 0.549, green: 0.502, blue: 0.439)    // #8C8070
        static let tertiaryText = Color(red: 0.361, green: 0.329, blue: 0.282)     // #5C5448
        static let separator = Color(red: 0.180, green: 0.165, blue: 0.141)        // #2E2A24
        static let destructive = Color(red: 0.851, green: 0.310, blue: 0.267)      // #D94F44
        static let success = Color(red: 0.357, green: 0.651, blue: 0.404)          // #5BA668
        static let warning = Color(red: 0.851, green: 0.310, blue: 0.267)
        static let badgeProcessing = Color(red: 0.278, green: 0.494, blue: 0.863)   // #477EDF
        static let badgeGenerating = Color(red: 0.635, green: 0.561, blue: 0.918)   // #A28FEA
        static let badgeETA = Color(red: 0.361, green: 0.651, blue: 0.404)          // #5CA668
    }

    // MARK: - Typography (Outfit)
    //
    // Outfit is a geometric sans-serif from Google Fonts — approved by both
    // the taste-skill and frontend-design skill as a premium, non-generic choice.
    // Clean, modern character with enough personality to avoid the "system font" feel.
    //
    // Hierarchy uses weight and size contrast — not monospace or terminal aesthetics.

    enum Typography {
        // Display — bold, tight tracked, commanding
        static let largeTitle = Font.custom("Outfit-Bold", size: 34)
        static let screenTitle = Font.custom("Outfit-SemiBold", size: 24)

        // Section labels — medium weight, used with uppercase + wide tracking via .settroLabel()
        static let sectionHeader = Font.custom("Outfit-SemiBold", size: 12)

        // Body
        static let body = Font.custom("Outfit-Regular", size: 16)
        static let bodyMedium = Font.custom("Outfit-Medium", size: 16)
        static let bodyLarge = Font.custom("Outfit-Regular", size: 18)

        // Caption
        static let caption = Font.custom("Outfit-Regular", size: 13)
        static let captionMedium = Font.custom("Outfit-Medium", size: 13)

        // Small — for badges, metadata, timestamps (NOT monospaced)
        static let small = Font.custom("Outfit-Medium", size: 11)

        // Numbers — medium weight for data emphasis without terminal feel
        static let number = Font.custom("Outfit-SemiBold", size: 13)
        static let numberLarge = Font.custom("Outfit-Bold", size: 36)
    }

    // MARK: - Tracking (Letter Spacing)

    enum Tracking {
        static let tight: CGFloat = -0.4
        static let normal: CGFloat = 0
        static let wide: CGFloat = 1.2
        static let ultraWide: CGFloat = 2.5
    }

    // MARK: - Spacing (Art Gallery — VISUAL_DENSITY 3)
    //
    // "Lots of white space. Huge section gaps. Everything feels very expensive."
    // Gaps are deliberately generous. Content breathes.

    enum Spacing {
        static let xs: CGFloat = 4
        static let sm: CGFloat = 8
        static let md: CGFloat = 12
        static let lg: CGFloat = 16
        static let xl: CGFloat = 24
        static let xxl: CGFloat = 32
        static let section: CGFloat = 48
        static let hero: CGFloat = 64
    }

    // MARK: - Radii

    enum Radii {
        static let card: CGFloat = 20
        static let button: CGFloat = 14
        static let chip: CGFloat = 20
        static let input: CGFloat = 14
        static let heroImage: CGFloat = 16
        static let sheet: CGFloat = 24
    }

    // MARK: - Shadows (Warm-tinted, not neutral)

    enum Shadows {
        static let cardColor = Color(red: 0.06, green: 0.04, blue: 0.02).opacity(0.5)
        static let cardRadius: CGFloat = 20
        static let cardY: CGFloat = 10

        static let heroColor = Color(red: 0.06, green: 0.04, blue: 0.02).opacity(0.6)
        static let heroRadius: CGFloat = 32
        static let heroY: CGFloat = 16

        static let buttonColor = Color(red: 0.831, green: 0.627, blue: 0.329).opacity(0.2)
        static let buttonRadius: CGFloat = 12
        static let buttonY: CGFloat = 4
    }

    // MARK: - Gradients (Atmospheric depth)

    enum Gradients {
        /// Warm amber glow radiating from top — creates candlelit atmosphere
        static let ambientGlow = RadialGradient(
            colors: [
                ColorPalette.accent.opacity(0.08),
                ColorPalette.accent.opacity(0.03),
                Color.clear
            ],
            center: .top,
            startRadius: 20,
            endRadius: 500
        )

        /// Subtle vignette — darkens edges for depth
        static let vignette = RadialGradient(
            colors: [Color.clear, ColorPalette.background.opacity(0.6)],
            center: .center,
            startRadius: 200,
            endRadius: 600
        )

        /// Bottom fade on hero images — blends image into surface
        static let heroFade = LinearGradient(
            colors: [Color.clear, Color.clear, ColorPalette.surface.opacity(0.8), ColorPalette.surface],
            startPoint: .top,
            endPoint: .bottom
        )

        /// Surface to background vertical fade
        static let surfaceFade = LinearGradient(
            colors: [ColorPalette.surface, ColorPalette.background],
            startPoint: .top,
            endPoint: .bottom
        )

        /// Shimmer gradient for skeleton loaders
        static let shimmer = LinearGradient(
            colors: [
                ColorPalette.surfaceElevated.opacity(0.3),
                ColorPalette.surfaceElevated.opacity(0.7),
                ColorPalette.surfaceElevated.opacity(0.3)
            ],
            startPoint: .leading,
            endPoint: .trailing
        )
    }

    // MARK: - Motion (MOTION_INTENSITY 4 — Fluid)
    //
    // Spring physics for all interactive elements.
    // No linear easing. Premium, weighty feel.

    enum Motion {
        static let interactive = Animation.spring(response: 0.35, dampingFraction: 0.82)
        static let gentle = Animation.spring(response: 0.5, dampingFraction: 0.88)
        static let quick = Animation.spring(response: 0.25, dampingFraction: 0.8)
        static let status = Animation.easeInOut(duration: 0.3)
        static let appear = Animation.spring(response: 0.45, dampingFraction: 0.85)
        static let shimmerDuration: Double = 1.5
    }
}

// MARK: - Premium View Modifiers

extension View {
    /// Atmospheric screen background with optional warm ambient glow
    func settroScreen(glow: Bool = false) -> some View {
        self.background {
            ZStack {
                SettroTheme.ColorPalette.background.ignoresSafeArea()
                if glow {
                    SettroTheme.Gradients.ambientGlow
                        .ignoresSafeArea()
                }
            }
        }
    }

    /// Section header label style — uppercase, wide tracking, muted
    func settroLabel() -> some View {
        self
            .font(SettroTheme.Typography.sectionHeader)
            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            .textCase(.uppercase)
            .tracking(SettroTheme.Tracking.ultraWide)
    }

    /// Tight tracking for headlines
    func settroHeadline() -> some View {
        self.tracking(SettroTheme.Tracking.tight)
    }

    /// Card surface treatment with warm shadow
    func settroCardSurface() -> some View {
        self
            .background(SettroTheme.ColorPalette.surface)
            .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
            .shadow(
                color: SettroTheme.Shadows.cardColor,
                radius: SettroTheme.Shadows.cardRadius,
                y: SettroTheme.Shadows.cardY
            )
    }

    /// Elevated card surface (hero elements, featured content)
    func settroHeroSurface() -> some View {
        self
            .background(SettroTheme.ColorPalette.surface)
            .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
            .shadow(
                color: SettroTheme.Shadows.heroColor,
                radius: SettroTheme.Shadows.heroRadius,
                y: SettroTheme.Shadows.heroY
            )
    }

    /// Fade-in with scale for content appearance
    func settroAppear(_ isVisible: Bool, delay: Double = 0) -> some View {
        self
            .opacity(isVisible ? 1 : 0)
            .offset(y: isVisible ? 0 : 12)
            .animation(SettroTheme.Motion.appear.delay(delay), value: isVisible)
    }
}
