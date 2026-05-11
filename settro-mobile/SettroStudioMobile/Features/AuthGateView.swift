import SwiftUI

struct AuthGateView: View {
    @Environment(AppModel.self) private var appModel
    @State private var brandPulse = false

    var body: some View {
        ZStack {
            // Layered atmospheric background
            SettroTheme.ColorPalette.background.ignoresSafeArea()

            // Warm ambient glow — candlelit feel
            RadialGradient(
                colors: [
                    SettroTheme.ColorPalette.accent.opacity(0.06),
                    SettroTheme.ColorPalette.accent.opacity(0.02),
                    Color.clear
                ],
                center: UnitPoint(x: 0.5, y: 0.35),
                startRadius: 40,
                endRadius: 400
            )
            .ignoresSafeArea()

            ScrollView(showsIndicators: false) {
                VStack(spacing: 0) {
                    Spacer(minLength: 120)

                    // Brand mark — dramatic spacing, animated glow
                    brandMark
                        .padding(.bottom, SettroTheme.Spacing.hero)

                    // Value proposition
                    VStack(spacing: SettroTheme.Spacing.md) {
                        Text("Settro - AI for Restaurants")
                            .font(SettroTheme.Typography.largeTitle)
                            .settroHeadline()
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                            .multilineTextAlignment(.center)

                        Text("Turn one photo into a reel\nyour restaurant posts tonight.")
                            .font(SettroTheme.Typography.bodyLarge)
                            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                            .multilineTextAlignment(.center)
                            .lineSpacing(4)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.bottom, SettroTheme.Spacing.hero)

                    // Error states
                    errorSection
                        .padding(.bottom, SettroTheme.Spacing.xxl)

                    // Sign in CTA
                    signInSection

                    Spacer(minLength: SettroTheme.Spacing.hero)
                }
                .padding(.horizontal, SettroTheme.Spacing.xxl)
            }
        }
        .navigationBarHidden(true)
        .accessibilityIdentifier("auth.gate")
    }

    // MARK: - Brand Mark

    private var brandMark: some View {
        ZStack {
            // Subtle glow behind icon
            Circle()
                .fill(SettroTheme.ColorPalette.accent.opacity(brandPulse ? 0.08 : 0.04))
                .frame(width: 120, height: 120)
                .animation(
                    .easeInOut(duration: 3).repeatForever(autoreverses: true),
                    value: brandPulse
                )

            Image("SettroBrandMark")
                .resizable()
                .renderingMode(.original)
                .scaledToFit()
                .frame(width: 88, height: 88)
        }
        .onAppear { brandPulse = true }
    }

    // MARK: - Error Section

    @ViewBuilder
    private var errorSection: some View {
        if let configurationMessage = appModel.configurationMessage {
            SettroErrorBanner(message: configurationMessage)
        }

        if let authError = appModel.authError {
            SettroErrorBanner(message: authError)
        }
    }

    // MARK: - Sign In Section

    private var signInSection: some View {
        VStack(spacing: SettroTheme.Spacing.xl) {
            Button(action: { Task { await appModel.signIn() } }) {
                HStack(spacing: SettroTheme.Spacing.sm) {
                    if appModel.isAuthenticating {
                        ProgressView()
                            .tint(SettroTheme.ColorPalette.background)
                    }

                    Text(appModel.isAuthenticating ? "Connecting" : "Continue with Settro")
                }
            }
            .buttonStyle(SettroButton(variant: .primary))
            .disabled(appModel.isAuthenticating || appModel.configurationMessage != nil)
            .accessibilityIdentifier("auth.continue")

            Text("Sign in with your existing Settro account.")
                .font(SettroTheme.Typography.caption)
                .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
        }
    }
}
