import SwiftUI

// MARK: - Subscription Plan Selection View

struct SubscriptionPlanSelectionView: View {
    @Environment(AppModel.self) private var appModel
    @State private var plans: [MobileBillingPlan] = []
    @State private var isLoading = true
    @State private var selectedPlanID: String?
    @State private var isCheckingOut = false
    @State private var error: String?
    @State private var didAppear = false

    var body: some View {
        ZStack {
            SettroTheme.ColorPalette.background.ignoresSafeArea()
            SettroTheme.Gradients.ambientGlow.ignoresSafeArea()

            ScrollView(showsIndicators: false) {
                VStack(spacing: 0) {
                    Spacer(minLength: SettroTheme.Spacing.hero)

                    VStack(spacing: SettroTheme.Spacing.md) {
                        Text("Choose Your Plan")
                            .font(SettroTheme.Typography.largeTitle)
                            .settroHeadline()
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                            .multilineTextAlignment(.center)

                        Text("Start creating restaurant content\nthat drives real results.")
                            .font(SettroTheme.Typography.body)
                            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                            .multilineTextAlignment(.center)
                            .lineSpacing(3)
                    }
                    .settroAppear(didAppear)
                    .padding(.bottom, SettroTheme.Spacing.section)

                    if isLoading {
                        loadingState
                    } else {
                        plansList
                    }

                    if let error {
                        SettroErrorBanner(message: error)
                            .padding(.horizontal, SettroTheme.Spacing.lg)
                            .padding(.top, SettroTheme.Spacing.xl)
                            .settroAppear(didAppear)
                    }

                    continueButton
                        .settroAppear(didAppear, delay: 0.15)

                    Spacer(minLength: SettroTheme.Spacing.hero)
                }
            }
        }
        .navigationBarHidden(true)
        .task { await loadPlans() }
        .onAppear {
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .accessibilityIdentifier("subscription.selection")
    }

    // MARK: - Loading State

    private var loadingState: some View {
        VStack(spacing: SettroTheme.Spacing.md) {
            ForEach(0..<2, id: \.self) { _ in
                SettroShimmer()
                    .frame(height: 200)
                    .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
            }
        }
        .padding(.horizontal, SettroTheme.Spacing.lg)
    }

    // MARK: - Plans List

    private var plansList: some View {
        VStack(spacing: SettroTheme.Spacing.lg) {
            ForEach(Array(plans.enumerated()), id: \.element.id) { index, plan in
                SubscriptionPlanCard(
                    plan: plan,
                    isSelected: selectedPlanID == plan.id,
                    onSelect: { selectedPlanID = plan.id }
                )
                .settroAppear(didAppear, delay: Double(index) * 0.06)
            }
        }
        .padding(.horizontal, SettroTheme.Spacing.lg)
    }

    // MARK: - Continue Button

    private var continueButton: some View {
        Button(action: checkout) {
            HStack(spacing: SettroTheme.Spacing.sm) {
                if isCheckingOut {
                    ProgressView()
                        .tint(SettroTheme.ColorPalette.background)
                }
                Text(isCheckingOut ? "Opening checkout..." : "Continue")
            }
        }
        .buttonStyle(SettroButton(variant: .primary))
        .disabled(selectedPlanID == nil || isCheckingOut || isLoading)
        .padding(.horizontal, SettroTheme.Spacing.lg)
        .padding(.top, SettroTheme.Spacing.section)
    }

    // MARK: - Actions

    private func loadPlans() async {
        isLoading = true
        defer { isLoading = false }
        do {
            plans = try await appModel.fetchBillingPlans()
            if selectedPlanID == nil {
                selectedPlanID = plans.first?.id
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func checkout() {
        guard let selectedPlanID else { return }
        isCheckingOut = true
        error = nil
        Task {
            defer { isCheckingOut = false }
            do {
                let result = try await appModel.startBillingCheckout(plan: selectedPlanID)
                if result.status == .success {
                    _ = try? await appModel.refreshAccountState()
                }
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - Subscription Plan Card

private struct SubscriptionPlanCard: View {
    let plan: MobileBillingPlan
    let isSelected: Bool
    let onSelect: () -> Void

    var body: some View {
        Button(action: onSelect) {
            VStack(alignment: .leading, spacing: SettroTheme.Spacing.lg) {
                // Header
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                        Text(plan.name)
                            .font(SettroTheme.Typography.screenTitle)
                            .settroHeadline()
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                        if plan.hasCampaigns {
                            Text("Most Popular")
                                .font(SettroTheme.Typography.small)
                                .tracking(SettroTheme.Tracking.wide)
                                .textCase(.uppercase)
                                .foregroundStyle(SettroTheme.ColorPalette.accent)
                        }
                    }

                    Spacer()

                    // Price
                    HStack(alignment: .firstTextBaseline, spacing: 2) {
                        Text("$\(plan.priceMonthly)")
                            .font(SettroTheme.Typography.numberLarge)
                            .settroHeadline()
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                        Text("/mo")
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                    }
                }

                // Divider
                Rectangle()
                    .fill(SettroTheme.ColorPalette.separator)
                    .frame(height: 1)

                // Features
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                    ForEach(plan.features, id: \.self) { feature in
                        HStack(spacing: SettroTheme.Spacing.sm) {
                            Image(systemName: "checkmark")
                                .font(.system(size: 11, weight: .bold))
                                .foregroundStyle(SettroTheme.ColorPalette.accent)

                            Text(feature)
                                .font(SettroTheme.Typography.body)
                                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        }
                    }
                }

                // Additional badges
                HStack(spacing: SettroTheme.Spacing.sm) {
                    if plan.hasPhone {
                        FeatureBadge(icon: "phone.fill", text: "AI Phone")
                    }
                    if plan.hasCampaigns {
                        FeatureBadge(icon: "sparkles", text: "Campaigns")
                    }
                }
                .padding(.top, SettroTheme.Spacing.sm)
            }
            .padding(SettroTheme.Spacing.xl)
            .background(SettroTheme.ColorPalette.surface)
            .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous)
                    .strokeBorder(
                        isSelected
                            ? SettroTheme.ColorPalette.accent
                            : SettroTheme.ColorPalette.separator,
                        lineWidth: isSelected ? 2 : 1
                    )
            )
            .shadow(
                color: isSelected
                    ? SettroTheme.ColorPalette.accent.opacity(0.12)
                    : SettroTheme.Shadows.cardColor,
                radius: isSelected ? 16 : SettroTheme.Shadows.cardRadius,
                y: SettroTheme.Shadows.cardY
            )
        }
        .buttonStyle(.plain)
        .animation(SettroTheme.Motion.quick, value: isSelected)
    }
}

// MARK: - Feature Badge

private struct FeatureBadge: View {
    let icon: String
    let text: String

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 10))
            Text(text)
                .font(SettroTheme.Typography.small)
        }
        .foregroundStyle(SettroTheme.ColorPalette.accent)
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(SettroTheme.ColorPalette.accentMuted)
        .clipShape(Capsule())
    }
}
