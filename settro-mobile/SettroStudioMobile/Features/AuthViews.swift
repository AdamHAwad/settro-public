import SwiftUI

// MARK: - Auth Landing View

struct AuthLandingView: View {
    @Environment(AppModel.self) private var appModel
    @State private var brandPulse = false
    @State private var didAppear = false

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
                    Spacer(minLength: 100)

                    // Brand mark — dramatic spacing, animated glow
                    brandMark
                        .padding(.bottom, SettroTheme.Spacing.hero)
                        .settroAppear(didAppear)

                    // Value proposition
                    VStack(spacing: SettroTheme.Spacing.md) {
                        Text("AI for Restaurants")
                            .font(SettroTheme.Typography.largeTitle)
                            .settroHeadline()
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                            .multilineTextAlignment(.center)
                            .settroAppear(didAppear, delay: 0.05)

                        Text("Turn one photo into a reel\nyour restaurant posts tonight.")
                            .font(SettroTheme.Typography.bodyLarge)
                            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                            .multilineTextAlignment(.center)
                            .lineSpacing(4)
                            .fixedSize(horizontal: false, vertical: true)
                            .settroAppear(didAppear, delay: 0.1)
                    }
                    .padding(.bottom, SettroTheme.Spacing.hero)

                    // Error states
                    errorSection
                        .padding(.bottom, SettroTheme.Spacing.xxl)
                        .settroAppear(didAppear, delay: 0.15)

                    // Auth CTAs
                    authSection
                        .settroAppear(didAppear, delay: 0.2)

                    Spacer(minLength: SettroTheme.Spacing.hero)
                }
                .padding(.horizontal, SettroTheme.Spacing.xxl)
            }
        }
        .navigationBarHidden(true)
        .accessibilityIdentifier("auth.landing")
        .onAppear {
            withAnimation(SettroTheme.Motion.appear) {
                didAppear = true
            }
        }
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

    // MARK: - Auth Section

    private var authSection: some View {
        VStack(spacing: SettroTheme.Spacing.lg) {
            // Sign In Button
            Button(action: { Task { await appModel.signIn() } }) {
                HStack(spacing: SettroTheme.Spacing.sm) {
                    if appModel.isAuthenticating {
                        ProgressView()
                            .tint(SettroTheme.ColorPalette.background)
                    }

                    Text(appModel.isAuthenticating ? "Connecting..." : "Sign In")
                }
            }
            .buttonStyle(SettroButton(variant: .primary))
            .disabled(appModel.isAuthenticating || appModel.configurationMessage != nil)
            .accessibilityIdentifier("auth.signIn")

            // Sign Up Button
            NavigationLink(destination: SignUpDetailsView()) {
                HStack(spacing: SettroTheme.Spacing.sm) {
                    Text("Create Account")
                }
            }
            .buttonStyle(SettroButton(variant: .secondary))
            .disabled(appModel.isAuthenticating || appModel.configurationMessage != nil)
            .accessibilityIdentifier("auth.signUp")

            Text("Sign in with your existing Settro account or create a new one.")
                .font(SettroTheme.Typography.caption)
                .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                .multilineTextAlignment(.center)
                .padding(.top, SettroTheme.Spacing.md)
        }
    }
}

// MARK: - Sign Up Details View

struct SignUpDetailsView: View {
    @Environment(AppModel.self) private var appModel
    @Environment(\.dismiss) private var dismiss
    @State private var restaurantName = ""
    @State private var referralCode = ""
    @State private var didAppear = false
    @FocusState private var focusedField: Field?

    private enum Field: Hashable {
        case restaurantName
        case referralCode
    }

    private var canSubmit: Bool {
        !restaurantName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: 0) {
                Spacer(minLength: SettroTheme.Spacing.section)

                // Header
                VStack(spacing: SettroTheme.Spacing.md) {
                    Text("Create Account")
                        .font(SettroTheme.Typography.largeTitle)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                        .multilineTextAlignment(.center)

                    Text("Tell us about your restaurant\nto get started with Settro.")
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        .multilineTextAlignment(.center)
                        .lineSpacing(3)
                }
                .padding(.bottom, SettroTheme.Spacing.section)
                .settroAppear(didAppear)

                // Form
                VStack(spacing: SettroTheme.Spacing.xl) {
                    SettroInputField(
                        "RESTAURANT NAME",
                        text: $restaurantName,
                        placeholder: "Your Restaurant"
                    )
                    .focused($focusedField, equals: .restaurantName)
                    .settroAppear(didAppear, delay: 0.05)

                    SettroInputField(
                        "REFERRAL CODE (OPTIONAL)",
                        text: $referralCode,
                        placeholder: "Enter code if you have one"
                    )
                    .focused($focusedField, equals: .referralCode)
                    .settroAppear(didAppear, delay: 0.08)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)

                // Error
                if let authError = appModel.authError {
                    SettroErrorBanner(message: authError)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.1)
                }

                // Submit
                Button(action: submit) {
                    HStack(spacing: SettroTheme.Spacing.sm) {
                        if appModel.isAuthenticating {
                            ProgressView()
                                .tint(SettroTheme.ColorPalette.background)
                        }
                        Text(appModel.isAuthenticating ? "Creating Account..." : "Continue")
                    }
                }
                .buttonStyle(SettroButton(variant: .primary))
                .disabled(!canSubmit || appModel.isAuthenticating)
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.top, SettroTheme.Spacing.section)
                .settroAppear(didAppear, delay: 0.12)

                Spacer(minLength: SettroTheme.Spacing.hero)
            }
        }
        .settroScreen(glow: true)
        .navigationTitle("Sign Up")
        .navigationBarTitleDisplayMode(.inline)
        .accessibilityIdentifier("auth.signUpDetails")
        .onAppear {
            focusedField = .restaurantName
            withAnimation(SettroTheme.Motion.appear) {
                didAppear = true
            }
        }
    }

    private func submit() {
        let name = restaurantName.trimmingCharacters(in: .whitespacesAndNewlines)
        let code = referralCode.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }

        Task {
            await appModel.signUp(
                restaurantName: name,
                referralCode: code.isEmpty ? nil : code
            )
        }
    }
}
