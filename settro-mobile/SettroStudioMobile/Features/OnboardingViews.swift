import SwiftUI
@preconcurrency import AVFoundation
@preconcurrency import CoreLocation
import PhotosUI
import UIKit
@preconcurrency import WebKit

func onboardingVideoGenerationErrorMessage(for error: Error) -> String? {
    studioAgentStartupErrorMessage(for: error)
}

enum OnboardingFlowScreen: Equatable {
    case websiteScan
    case foodPhotoSelection
    case videoGeneration
    case socialConnect
    case operationsIdentityPOS
    case menuPreview
    case verificationBusiness
    case verificationRepresentative
    case verificationAddress
    case finish
}

private let orderedOnboardingFlowScreens: [OnboardingFlowScreen] = [
    .websiteScan,
    .foodPhotoSelection,
    .videoGeneration,
    .socialConnect,
    .operationsIdentityPOS,
    .menuPreview,
    .verificationBusiness,
    .verificationRepresentative,
    .verificationAddress,
    .finish,
]

func resolveOnboardingFlowScreen(onboarding: MobileAccountState.Onboarding?) -> OnboardingFlowScreen {
    guard let onboarding else {
        return .websiteScan
    }

    if onboarding.completed {
        return .finish
    }

    switch onboarding.currentStep {
    case 1:
        return .websiteScan
    case 2:
        return .foodPhotoSelection
    case 3:
        return .videoGeneration
    case 4:
        return .socialConnect
    case 5:
        return .operationsIdentityPOS
    case 6:
        return .menuPreview
    case 7:
        if !isVerificationBusinessComplete(onboarding.verification) {
            return .verificationBusiness
        }
        if !isVerificationRepresentativeComplete(onboarding.verification) {
            return .verificationRepresentative
        }
        if !isVerificationAddressComplete(onboarding.verification) {
            return .verificationAddress
        }
        return .finish
    case 8:
        return .finish
    default:
        return .finish
    }
}

func availableOnboardingFlowScreens(onboarding: MobileAccountState.Onboarding?) -> [OnboardingFlowScreen] {
    let currentScreen = resolveOnboardingFlowScreen(onboarding: onboarding)
    guard let currentIndex = orderedOnboardingFlowScreens.firstIndex(of: currentScreen) else {
        return [.websiteScan]
    }
    return Array(orderedOnboardingFlowScreens[...currentIndex])
}

func resolveDisplayedOnboardingFlowScreen(
    onboarding: MobileAccountState.Onboarding?,
    overrideScreen: OnboardingFlowScreen?
) -> OnboardingFlowScreen {
    let currentScreen = resolveOnboardingFlowScreen(onboarding: onboarding)
    guard let overrideScreen else {
        return currentScreen
    }

    let availableScreens = availableOnboardingFlowScreens(onboarding: onboarding)
    guard availableScreens.contains(overrideScreen), overrideScreen != currentScreen else {
        return currentScreen
    }

    return overrideScreen
}

private func normalizedOnboardingText(_ value: String?) -> String {
    value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
}

private func onboardingDigits(_ value: String?) -> String {
    normalizedOnboardingText(value).filter(\.isNumber)
}

@MainActor
func shouldHandleOnboardingKeyboardDismissTap(touchedView: UIView?) -> Bool {
    guard let touchedView else {
        return true
    }

    var candidate: UIView? = touchedView
    while let current = candidate {
        if current is UITextField || current is UITextView {
            return false
        }
        candidate = current.superview
    }

    return true
}

@MainActor
private func onboardingKeyboardDismissGestureHost(for view: UIView) -> UIView? {
    var candidate = view.superview
    var host: UIView?

    while let current = candidate {
        if current is UIWindow {
            break
        }
        host = current
        candidate = current.superview
    }

    return host
}

@MainActor
private struct OnboardingKeyboardDismissTapInstaller: UIViewRepresentable {
    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> ObserverView {
        let view = ObserverView()
        view.isUserInteractionEnabled = false
        view.onHierarchyChange = { observedView in
            context.coordinator.installIfNeeded(from: observedView)
        }
        return view
    }

    func updateUIView(_ uiView: ObserverView, context: Context) {
        uiView.onHierarchyChange = { observedView in
            context.coordinator.installIfNeeded(from: observedView)
        }
        context.coordinator.installIfNeeded(from: uiView)
    }

    static func dismantleUIView(_ uiView: ObserverView, coordinator: Coordinator) {
        uiView.onHierarchyChange = nil
        coordinator.detach()
    }

    final class ObserverView: UIView {
        var onHierarchyChange: ((UIView) -> Void)?

        override func didMoveToSuperview() {
            super.didMoveToSuperview()
            onHierarchyChange?(self)
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            onHierarchyChange?(self)
        }
    }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        private weak var gestureHost: UIView?
        private weak var gestureRecognizer: UITapGestureRecognizer?

        func installIfNeeded(from observedView: UIView) {
            guard let host = onboardingKeyboardDismissGestureHost(for: observedView) else {
                return
            }
            guard gestureHost !== host else {
                return
            }

            detach()

            let recognizer = UITapGestureRecognizer(target: self, action: #selector(handleTap(_:)))
            recognizer.cancelsTouchesInView = false
            recognizer.delegate = self
            host.addGestureRecognizer(recognizer)

            gestureHost = host
            gestureRecognizer = recognizer
        }

        func detach() {
            if let gestureRecognizer, let gestureHost {
                gestureHost.removeGestureRecognizer(gestureRecognizer)
            }
            gestureRecognizer = nil
            gestureHost = nil
        }

        @objc private func handleTap(_ recognizer: UITapGestureRecognizer) {
            guard recognizer.state == .ended else {
                return
            }

            gestureHost?.endEditing(true)
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            shouldHandleOnboardingKeyboardDismissTap(touchedView: touch.view)
        }
    }
}

private struct OnboardingInputScrollView<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        ScrollView(showsIndicators: false) {
            content
        }
        .scrollDismissesKeyboard(.interactively)
    }
}

private struct OnboardingKeyboardDismissOnTapModifier: ViewModifier {
    func body(content: Content) -> some View {
        content.background(OnboardingKeyboardDismissTapInstaller())
    }
}

private extension View {
    func onboardingKeyboardDismissOnTap() -> some View {
        modifier(OnboardingKeyboardDismissOnTapModifier())
    }
}

private struct OnboardingDropdownOption: Identifiable, Equatable {
    let value: String
    let label: String

    var id: String { value }
}

private let verificationBusinessTypeOptions: [OnboardingDropdownOption] = [
    .init(value: "corporation", label: "Corporation"),
    .init(value: "llc", label: "LLC"),
    .init(value: "partnership", label: "Partnership"),
    .init(value: "sole_proprietorship", label: "Sole Proprietorship"),
    .init(value: "nonprofit", label: "Non-profit"),
]

private let verificationRepresentativeJobPositionOptions: [OnboardingDropdownOption] = [
    .init(value: "owner", label: "Owner"),
    .init(value: "ceo", label: "CEO"),
    .init(value: "director", label: "Director"),
    .init(value: "vp", label: "VP"),
    .init(value: "cfo", label: "CFO"),
    .init(value: "general_counsel", label: "General Counsel"),
    .init(value: "other", label: "Other"),
]

private func formatVerificationBusinessEIN(_ value: String) -> String {
    let digits = String(value.filter(\.isNumber).prefix(9))
    guard digits.count > 2 else {
        return digits
    }

    return "\(digits.prefix(2))-\(digits.dropFirst(2))"
}

private func verificationBusinessTypeLabel(for value: String?) -> String? {
    let normalized = normalizedOnboardingText(value)
    guard !normalized.isEmpty else {
        return nil
    }

    return verificationBusinessTypeOptions.first {
        $0.value.caseInsensitiveCompare(normalized) == .orderedSame
    }?.label ?? normalized
}

private func formatVerificationRepresentativePhone(_ value: String) -> String {
    var digits = value.filter(\.isNumber)
    if digits.count > 10, digits.first == "1" {
        digits.removeFirst()
    }
    digits = String(digits.prefix(10))
    if digits.count <= 3 {
        return digits
    }
    if digits.count <= 6 {
        return "(\(digits.prefix(3))) \(digits.dropFirst(3).prefix(3))"
    }

    return "(\(digits.prefix(3))) \(digits.dropFirst(3).prefix(3))-\(digits.dropFirst(6))"
}

private func verificationRepresentativeJobPositionLabel(for value: String?) -> String? {
    let normalized = normalizedOnboardingText(value)
    guard !normalized.isEmpty else {
        return nil
    }

    return verificationRepresentativeJobPositionOptions.first {
        $0.value.caseInsensitiveCompare(normalized) == .orderedSame
            || $0.label.caseInsensitiveCompare(normalized) == .orderedSame
    }?.label ?? normalized
}

private func verificationRepresentativeJobPositionValue(
    repJobTitle: String?,
    repJobPosition: String?
) -> String {
    let normalizedPosition = normalizedOnboardingText(repJobPosition)
    let normalizedTitle = normalizedOnboardingText(repJobTitle)

    if let option = verificationRepresentativeJobPositionOptions.first(where: {
        $0.value.caseInsensitiveCompare(normalizedPosition) == .orderedSame
            || $0.label.caseInsensitiveCompare(normalizedPosition) == .orderedSame
    }) {
        return option.value
    }

    if let option = verificationRepresentativeJobPositionOptions.first(where: {
        $0.value.caseInsensitiveCompare(normalizedTitle) == .orderedSame
            || $0.label.caseInsensitiveCompare(normalizedTitle) == .orderedSame
    }) {
        return option.value
    }

    if !normalizedPosition.isEmpty {
        return normalizedPosition
    }

    return normalizedTitle
}

private struct VerificationBusinessEINField: View {
    @Binding var text: String
    @State private var isFocused = false

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
            Text("EIN")
                .settroLabel()

            VerificationBusinessEINTextField(
                text: $text,
                placeholder: "XX-XXXXXXX",
                isFocused: $isFocused
            )
            .frame(maxWidth: .infinity, minHeight: 22, alignment: .leading)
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
            .animation(SettroTheme.Motion.quick, value: isFocused)
        }
    }
}

private struct VerificationBusinessEINTextField: UIViewRepresentable {
    @Binding var text: String
    let placeholder: String
    @Binding var isFocused: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator(text: $text, isFocused: $isFocused)
    }

    func makeUIView(context: Context) -> UITextField {
        let textField = UITextField()
        textField.delegate = context.coordinator
        textField.keyboardType = .numberPad
        textField.autocorrectionType = .no
        textField.autocapitalizationType = .none
        textField.textContentType = .none
        textField.backgroundColor = .clear
        textField.borderStyle = .none
        textField.textColor = UIColor(SettroTheme.ColorPalette.primaryText)
        textField.tintColor = UIColor(SettroTheme.ColorPalette.accent)
        textField.font = UIFont(name: "Outfit-Regular", size: 16) ?? .systemFont(ofSize: 16)
        textField.attributedPlaceholder = NSAttributedString(
            string: placeholder,
            attributes: [.foregroundColor: UIColor(SettroTheme.ColorPalette.tertiaryText)]
        )
        textField.accessibilityIdentifier = "onboarding.verificationBusiness.ein"
        textField.addTarget(
            context.coordinator,
            action: #selector(Coordinator.handleEditingChanged),
            for: .editingChanged
        )
        textField.text = formatVerificationBusinessEIN(text)
        return textField
    }

    func updateUIView(_ textField: UITextField, context: Context) {
        let formattedText = formatVerificationBusinessEIN(text)
        if textField.text != formattedText {
            textField.text = formattedText
        }

        if textField.attributedPlaceholder?.string != placeholder {
            textField.attributedPlaceholder = NSAttributedString(
                string: placeholder,
                attributes: [.foregroundColor: UIColor(SettroTheme.ColorPalette.tertiaryText)]
            )
        }
    }

    final class Coordinator: NSObject, UITextFieldDelegate {
        @Binding private var text: String
        @Binding private var isFocused: Bool

        init(text: Binding<String>, isFocused: Binding<Bool>) {
            self._text = text
            self._isFocused = isFocused
        }

        @objc func handleEditingChanged(_ textField: UITextField) {
            applyFormattedText(
                to: textField,
                rawText: textField.text ?? "",
                digitCursorPosition: digitCount(in: textField.text ?? "")
            )
        }

        func textFieldDidBeginEditing(_ textField: UITextField) {
            isFocused = true
        }

        func textFieldDidEndEditing(_ textField: UITextField) {
            isFocused = false
            let formattedText = formatVerificationBusinessEIN(textField.text ?? "")
            if textField.text != formattedText {
                textField.text = formattedText
            }
            text = formattedText
        }

        func textField(
            _ textField: UITextField,
            shouldChangeCharactersIn range: NSRange,
            replacementString string: String
        ) -> Bool {
            let currentText = textField.text ?? ""
            let nextText = (currentText as NSString).replacingCharacters(in: range, with: string)
            let updatedCursorLocation = range.location + (string as NSString).length
            let digitCursorPosition = digitCount(
                in: String(nextText.prefix(updatedCursorLocation))
            )

            applyFormattedText(
                to: textField,
                rawText: nextText,
                digitCursorPosition: digitCursorPosition
            )
            return false
        }

        private func applyFormattedText(
            to textField: UITextField,
            rawText: String,
            digitCursorPosition: Int
        ) {
            let formattedText = formatVerificationBusinessEIN(rawText)
            textField.text = formattedText
            text = formattedText

            let caretOffset = caretOffset(in: formattedText, afterDigitCount: digitCursorPosition)
            if let position = textField.position(from: textField.beginningOfDocument, offset: caretOffset) {
                textField.selectedTextRange = textField.textRange(from: position, to: position)
            }
        }

        private func digitCount(in value: String) -> Int {
            value.filter(\.isNumber).count
        }

        private func caretOffset(in formattedText: String, afterDigitCount digitCount: Int) -> Int {
            guard digitCount > 0 else {
                return 0
            }

            var digitsSeen = 0
            for (index, character) in formattedText.enumerated() {
                if character.isNumber {
                    digitsSeen += 1
                }

                if digitsSeen == digitCount {
                    return index + 1
                }
            }

            return formattedText.count
        }
    }
}

private struct VerificationRepresentativePhoneField: View {
    @Binding var text: String
    @State private var isFocused = false

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
            Text("PHONE")
                .settroLabel()

            VerificationRepresentativePhoneTextField(
                text: $text,
                placeholder: "(555) 123-4567",
                isFocused: $isFocused
            )
            .frame(maxWidth: .infinity, minHeight: 22, alignment: .leading)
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
            .animation(SettroTheme.Motion.quick, value: isFocused)
        }
    }
}

private struct VerificationRepresentativePhoneTextField: UIViewRepresentable {
    @Binding var text: String
    let placeholder: String
    @Binding var isFocused: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator(text: $text, isFocused: $isFocused)
    }

    func makeUIView(context: Context) -> UITextField {
        let textField = UITextField()
        textField.delegate = context.coordinator
        textField.keyboardType = .phonePad
        textField.autocorrectionType = .no
        textField.autocapitalizationType = .none
        textField.textContentType = .telephoneNumber
        textField.backgroundColor = .clear
        textField.borderStyle = .none
        textField.textColor = UIColor(SettroTheme.ColorPalette.primaryText)
        textField.tintColor = UIColor(SettroTheme.ColorPalette.accent)
        textField.font = UIFont(name: "Outfit-Regular", size: 16) ?? .systemFont(ofSize: 16)
        textField.attributedPlaceholder = NSAttributedString(
            string: placeholder,
            attributes: [.foregroundColor: UIColor(SettroTheme.ColorPalette.tertiaryText)]
        )
        textField.accessibilityIdentifier = "onboarding.verificationRep.phone"
        textField.addTarget(
            context.coordinator,
            action: #selector(Coordinator.handleEditingChanged),
            for: .editingChanged
        )
        textField.text = formatVerificationRepresentativePhone(text)
        return textField
    }

    func updateUIView(_ textField: UITextField, context: Context) {
        let formattedText = formatVerificationRepresentativePhone(text)
        if textField.text != formattedText {
            textField.text = formattedText
        }

        if textField.attributedPlaceholder?.string != placeholder {
            textField.attributedPlaceholder = NSAttributedString(
                string: placeholder,
                attributes: [.foregroundColor: UIColor(SettroTheme.ColorPalette.tertiaryText)]
            )
        }
    }

    final class Coordinator: NSObject, UITextFieldDelegate {
        @Binding private var text: String
        @Binding private var isFocused: Bool

        init(text: Binding<String>, isFocused: Binding<Bool>) {
            self._text = text
            self._isFocused = isFocused
        }

        @objc func handleEditingChanged(_ textField: UITextField) {
            applyFormattedText(
                to: textField,
                rawText: textField.text ?? "",
                digitCursorPosition: digitCount(in: textField.text ?? "")
            )
        }

        func textFieldDidBeginEditing(_ textField: UITextField) {
            isFocused = true
        }

        func textFieldDidEndEditing(_ textField: UITextField) {
            isFocused = false
            let formattedText = formatVerificationRepresentativePhone(textField.text ?? "")
            if textField.text != formattedText {
                textField.text = formattedText
            }
            text = formattedText
        }

        func textField(
            _ textField: UITextField,
            shouldChangeCharactersIn range: NSRange,
            replacementString string: String
        ) -> Bool {
            let currentText = textField.text ?? ""
            let nextText = (currentText as NSString).replacingCharacters(in: range, with: string)
            let updatedCursorLocation = range.location + (string as NSString).length
            let digitCursorPosition = digitCount(
                in: String(nextText.prefix(updatedCursorLocation))
            )

            applyFormattedText(
                to: textField,
                rawText: nextText,
                digitCursorPosition: digitCursorPosition
            )
            return false
        }

        private func applyFormattedText(
            to textField: UITextField,
            rawText: String,
            digitCursorPosition: Int
        ) {
            let formattedText = formatVerificationRepresentativePhone(rawText)
            textField.text = formattedText
            text = formattedText

            let caretOffset = caretOffset(in: formattedText, afterDigitCount: digitCursorPosition)
            if let position = textField.position(from: textField.beginningOfDocument, offset: caretOffset) {
                textField.selectedTextRange = textField.textRange(from: position, to: position)
            }
        }

        private func digitCount(in value: String) -> Int {
            value.filter(\.isNumber).count
        }

        private func caretOffset(in formattedText: String, afterDigitCount digitCount: Int) -> Int {
            guard digitCount > 0 else {
                return 0
            }

            var digitsSeen = 0
            for (index, character) in formattedText.enumerated() {
                if character.isNumber {
                    digitsSeen += 1
                }

                if digitsSeen == digitCount {
                    return index + 1
                }
            }

            return formattedText.count
        }
    }
}

func resolveHostedMenuPreviewURL(
    onboarding: MobileAccountState.Onboarding?,
    appBaseURL: URL?
) -> URL? {
    guard
        let appBaseURL,
        let slug = resolvedHostedMenuPreviewSlug(onboarding: onboarding)
    else {
        return nil
    }

    var components = URLComponents(url: appBaseURL, resolvingAgainstBaseURL: false)
    components?.path = "/m/\(slug)"
    components?.query = nil
    components?.fragment = nil
    return components?.url
}

private func resolvedHostedMenuPreviewSlug(
    onboarding: MobileAccountState.Onboarding?
) -> String? {
    [onboarding?.menu.websiteSlug, onboarding?.website.slug]
        .lazy
        .compactMap { candidate in
            let normalized = normalizedOnboardingText(candidate)
            return normalized.isEmpty ? nil : normalized
        }
        .first
}

private func isVerificationBusinessComplete(_ verification: VerificationDraft) -> Bool {
    let companyType = normalizedOnboardingText(verification.companyType).lowercased()
    let legalBusinessName = normalizedOnboardingText(verification.legalBusinessName)
    let dbaName = normalizedOnboardingText(verification.dbaName)
    let einDigits = onboardingDigits(verification.ein)
    let businessType = normalizedOnboardingText(verification.businessType)
    let stockExchange = normalizedOnboardingText(verification.stockExchange)
    let stockTicker = normalizedOnboardingText(verification.stockTicker)

    guard legalBusinessName.count >= 2 else { return false }
    guard dbaName.count >= 2 else { return false }
    guard einDigits.count == 9 else { return false }
    guard !businessType.isEmpty else { return false }
    if companyType == "public" && (stockExchange.isEmpty || stockTicker.isEmpty) {
        return false
    }
    return true
}

private func isVerificationRepresentativeComplete(_ verification: VerificationDraft) -> Bool {
    let firstName = normalizedOnboardingText(verification.repFirstName)
    let lastName = normalizedOnboardingText(verification.repLastName)
    let email = normalizedOnboardingText(verification.repEmail)
    let phoneDigits = onboardingDigits(verification.repPhone)
    let jobTitle = normalizedOnboardingText(verification.repJobTitle)
    let jobPosition = normalizedOnboardingText(verification.repJobPosition)
    let emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

    guard !firstName.isEmpty, !lastName.isEmpty else { return false }
    guard email.wholeMatch(of: emailRegex) != nil else { return false }
    guard phoneDigits.count == 10 else { return false }
    guard !jobTitle.isEmpty, !jobPosition.isEmpty else { return false }
    return true
}

private func isVerificationAddressComplete(_ verification: VerificationDraft) -> Bool {
    let streetAddress = normalizedOnboardingText(verification.streetAddress)
    let city = normalizedOnboardingText(verification.city)
    let state = normalizedOnboardingText(verification.state)
    let zipDigits = onboardingDigits(verification.zipCode)

    guard !streetAddress.isEmpty, streetAddress.contains(where: \.isNumber) else { return false }
    guard city.count >= 2 else { return false }
    guard !state.isEmpty else { return false }
    guard zipDigits.count == 5 || zipDigits.count == 9 else { return false }
    return true
}

// MARK: - Onboarding Flow Container

struct OnboardingFlowView: View {
    @Environment(AppModel.self) private var appModel

    private var onboarding: MobileAccountState.Onboarding? {
        appModel.accountState?.onboarding
    }

    var body: some View {
        @Bindable var appModel = appModel

        NavigationStack {
            currentStep
                .onboardingKeyboardDismissOnTap()
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    if appModel.canNavigateToPreviousOnboardingScreen {
                        ToolbarItem(placement: .topBarLeading) {
                            Button(action: appModel.navigateToPreviousOnboardingScreen) {
                                Label("Back", systemImage: "chevron.left")
                            }
                            .accessibilityIdentifier("onboarding.nav.previous")
                        }
                    }

                    if appModel.canNavigateToNextOnboardingScreen {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button(action: appModel.navigateToNextOnboardingScreen) {
                                Label("Next", systemImage: "chevron.right")
                            }
                            .labelStyle(.titleOnly)
                            .accessibilityIdentifier("onboarding.nav.next")
                        }
                    }
                }
        }
        .sheet(item: $appModel.activeSheet) { sheet in
            SheetRouter(sheet: sheet)
                .environment(appModel)
        }
    }

    @ViewBuilder
    private var currentStep: some View {
        switch appModel.displayedOnboardingFlowScreen {
        case .websiteScan:
            WebsiteScanView()
        case .foodPhotoSelection:
            FoodPhotoSelectionView()
        case .videoGeneration:
            VideoGenerationView()
        case .socialConnect:
            SocialConnectView()
        case .operationsIdentityPOS:
            OperationsIdentityPOSView()
        case .menuPreview:
            MenuPreviewView()
        case .verificationBusiness:
            VerificationBusinessView()
        case .verificationRepresentative:
            VerificationRepresentativeView()
        case .verificationAddress:
            VerificationAddressView()
        case .finish:
            FinishSetupView()
        }
    }
}

// MARK: - Step 1: Website Scan

struct WebsiteScanView: View {
    @Environment(AppModel.self) private var appModel
    @State private var websiteURL = ""
    @State private var isSaving = false
    @State private var error: String?
    @State private var didAppear = false

    private var isShowingTransition: Bool {
        appModel.onboardingWebsiteScanTransition != nil
    }

    var body: some View {
        ZStack {
            OnboardingInputScrollView {
                VStack(spacing: 0) {
                    OnboardingStepHeader(
                        step: 1,
                        title: "Your Website",
                        subtitle: "We'll scan your site to learn about your restaurant and pull images."
                    )
                    .settroAppear(didAppear)

                    VStack(spacing: SettroTheme.Spacing.xl) {
                        SettroInputField(
                            "WEBSITE URL",
                            text: $websiteURL,
                            placeholder: "yourrestaurant.com"
                        )
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                        .keyboardType(.URL)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.05)

                        Text("We'll automatically extract your menu, photos, and business details.")
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, SettroTheme.Spacing.xxl)
                            .settroAppear(didAppear, delay: 0.07)
                    }

                    if let error {
                        SettroErrorBanner(message: error)
                            .padding(.horizontal, SettroTheme.Spacing.lg)
                            .padding(.top, SettroTheme.Spacing.lg)
                            .settroAppear(didAppear, delay: 0.09)
                    }

                    OnboardingContinueButton(
                        isLoading: isSaving,
                        isDisabled: websiteURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                        action: save
                    )
                    .settroAppear(didAppear, delay: 0.1)

                    OnboardingSkipButton(action: skipStep)
                        .settroAppear(didAppear, delay: 0.12)
                }
                .padding(.bottom, SettroTheme.Spacing.hero)
            }
            .settroScreen(glow: true)
            .navigationTitle("Setup")
            .onAppear {
                websiteURL = appModel.accountState?.onboarding.websiteUrl ?? ""
                withAnimation(SettroTheme.Motion.appear) { didAppear = true }
            }
            .accessibilityIdentifier("onboarding.website")

            // Full-screen loading overlay during website scan transition
            if isShowingTransition {
                WebsiteScanTransitionView()
                    .zIndex(1)
                    .transition(.asymmetric(
                        insertion: .opacity.animation(SettroTheme.Motion.gentle),
                        removal: .opacity.animation(SettroTheme.Motion.quick)
                    ))
            }
        }
        .animation(SettroTheme.Motion.gentle, value: isShowingTransition)
    }

    private func save() {
        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.scanOnboardingWebsite(
                    websiteURL.trimmingCharacters(in: .whitespacesAndNewlines)
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func skipStep() {
        error = "A website URL is required to start onboarding."
    }
}

// MARK: - Website Scan Transition Loading Screen

private struct WebsiteScanTransitionView: View {
    @Environment(AppModel.self) private var appModel
    @State private var pulseScale: CGFloat = 1.0
    @State private var pulseOpacity: Double = 0.6
    @State private var contentOffset: CGFloat = 20
    @State private var contentOpacity: Double = 0
    @State private var rotationAngle: Double = 0

    private var scannedURL: String {
        appModel.onboardingWebsiteScanTransition?.websiteURL ?? ""
    }

    var body: some View {
        ZStack {
            // Atmospheric background
            SettroTheme.ColorPalette.background.ignoresSafeArea()

            // Animated ambient glow that pulses
            RadialGradient(
                colors: [
                    SettroTheme.ColorPalette.accent.opacity(0.12 * pulseOpacity),
                    SettroTheme.ColorPalette.accent.opacity(0.04 * pulseOpacity),
                    Color.clear
                ],
                center: .center,
                startRadius: 50,
                endRadius: 400
            )
            .ignoresSafeArea()
            .animation(
                .easeInOut(duration: 2.0).repeatForever(autoreverses: true),
                value: pulseOpacity
            )

            VStack(spacing: SettroTheme.Spacing.xxl) {
                Spacer()

                // Central animated element
                ZStack {
                    // Outer pulsing ring
                    Circle()
                        .stroke(
                            SettroTheme.ColorPalette.accent.opacity(0.3 * pulseOpacity),
                            lineWidth: 1
                        )
                        .frame(width: 140, height: 140)
                        .scaleEffect(pulseScale)

                    // Middle ring
                    Circle()
                        .stroke(
                            SettroTheme.ColorPalette.accent.opacity(0.5),
                            lineWidth: 1.5
                        )
                        .frame(width: 100, height: 100)

                    // Inner rotating element
                    ZStack {
                        Circle()
                            .fill(SettroTheme.ColorPalette.accent.opacity(0.1))
                            .frame(width: 64, height: 64)

                        // Animated arc
                        ArcShape(startAngle: .degrees(rotationAngle), sweepAngle: .degrees(120))
                            .stroke(
                                SettroTheme.ColorPalette.accent,
                                style: StrokeStyle(lineWidth: 3, lineCap: .round)
                            )
                            .frame(width: 56, height: 56)

                        // Center icon
                        Image(systemName: "globe")
                            .font(.system(size: 24, weight: .medium))
                            .foregroundStyle(SettroTheme.ColorPalette.accent)
                    }
                }
                .padding(.bottom, SettroTheme.Spacing.xl)

                // Text content with staggered appearance
                VStack(spacing: SettroTheme.Spacing.lg) {
                    Text("Scanning your website")
                        .font(SettroTheme.Typography.screenTitle)
                        .settroHeadline()
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                    if !scannedURL.isEmpty {
                        Text(scannedURL)
                            .font(SettroTheme.Typography.captionMedium)
                            .foregroundStyle(SettroTheme.ColorPalette.accent)
                            .padding(.horizontal, SettroTheme.Spacing.xxl)
                            .multilineTextAlignment(.center)
                            .lineLimit(1)
                    }

                    Text("Extracting menu, photos, and business details…")
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, SettroTheme.Spacing.xxl)
                        .padding(.top, SettroTheme.Spacing.sm)
                }
                .opacity(contentOpacity)
                .offset(y: contentOffset)

                Spacer()

                // Progress indicator dots
                TimelineView(.animation(minimumInterval: 0.15, paused: false)) { context in
                    HStack(spacing: SettroTheme.Spacing.md) {
                        ForEach(0..<3) { index in
                            Circle()
                                .fill(SettroTheme.ColorPalette.accent)
                                .frame(width: 6, height: 6)
                                .opacity(dotOpacity(for: index, date: context.date))
                                .scaleEffect(dotScale(for: index, date: context.date))
                        }
                    }
                }
                .padding(.bottom, SettroTheme.Spacing.hero)
                .opacity(contentOpacity)
            }
        }
        .onAppear {
            // Start animations
            withAnimation(.easeOut(duration: 0.5)) {
                contentOpacity = 1
                contentOffset = 0
            }

            withAnimation(
                .easeInOut(duration: 1.5)
                .repeatForever(autoreverses: true)
            ) {
                pulseScale = 1.15
                pulseOpacity = 1.0
            }

            withAnimation(
                .linear(duration: 2.0)
                .repeatForever(autoreverses: false)
            ) {
                rotationAngle = 360
            }
        }
        .accessibilityIdentifier("onboarding.websiteScanTransition")
    }

    private func dotOpacity(for index: Int, date: Date) -> Double {
        let phase = (date.timeIntervalSince1970 + Double(index) * 0.3).truncatingRemainder(dividingBy: 1.5) / 1.5
        return 0.3 + 0.7 * sin(phase * .pi)
    }

    private func dotScale(for index: Int, date: Date) -> CGFloat {
        let phase = (date.timeIntervalSince1970 + Double(index) * 0.3).truncatingRemainder(dividingBy: 1.5) / 1.5
        return CGFloat(0.8 + 0.2 * sin(phase * .pi))
    }
}

// MARK: - Arc Shape for rotating indicator

private struct ArcShape: Shape {
    var startAngle: Angle
    var sweepAngle: Angle

    var animatableData: Double {
        get { startAngle.degrees }
        set { startAngle = .degrees(newValue) }
    }

    func path(in rect: CGRect) -> Path {
        var path = Path()
        let center = CGPoint(x: rect.midX, y: rect.midY)
        let radius = min(rect.width, rect.height) / 2

        path.addArc(
            center: center,
            radius: radius,
            startAngle: startAngle,
            endAngle: startAngle + sweepAngle,
            clockwise: false
        )

        return path
    }
}

// MARK: - Step 2: Food Photo Selection

struct FoodPhotoSelectionView: View {
    @Environment(AppModel.self) private var appModel
    @Environment(\.hapticsPlayer) private var haptics
    @State private var selectedURL: String?
    @State private var isSaving = false
    @State private var isUploading = false
    @State private var error: String?
    @State private var didAppear = false
    @State private var photosPickerItem: PhotosPickerItem?
    @State private var showCameraPicker = false

    private var foodCandidates: [ImageCandidate] {
        let raw = appModel.accountState?.onboarding.activation.foodImageCandidates ?? []
        let decoded = OnboardingImageCandidateDecoder.decode(raw, fallbackLabel: "Food")
        return Array(
            decoded
                .prefix(6)
                .map { ImageCandidate(url: $0.url, label: $0.label) }
        )
    }

    private var fallbackCandidates: [ImageCandidate] {
        let raw = appModel.accountState?.onboarding.activation.fallbackImageCandidates ?? []
        let decoded = OnboardingImageCandidateDecoder.decode(raw, fallbackLabel: "Food")
        return Array(
            decoded
                .prefix(6)
                .map { ImageCandidate(url: $0.url, label: $0.label) }
        )
    }

    private var candidates: [ImageCandidate] {
        foodCandidates.isEmpty ? fallbackCandidates : foodCandidates
    }

    private var hasSelection: Bool {
        selectedURL != nil
    }

    var body: some View {
        ZStack {
            SettroTheme.ColorPalette.background.ignoresSafeArea()
            SettroTheme.Gradients.ambientGlow.ignoresSafeArea()

            VStack(spacing: 0) {
                // Scrollable content area
                ScrollView(showsIndicators: false) {
                    VStack(spacing: 0) {
                        OnboardingStepHeader(
                            step: 2,
                            title: "Pick a Photo",
                            subtitle: "Choose a hero image for your first reel."
                        )
                        .settroAppear(didAppear)

                        // Source options (Camera + Library) - always visible
                        HStack(spacing: SettroTheme.Spacing.md) {
                            // Camera option
                            Button(action: { showCameraPicker = true }) {
                                VStack(spacing: SettroTheme.Spacing.sm) {
                                    Image(systemName: "camera.fill")
                                        .font(.system(size: 24, weight: .medium))
                                        .foregroundStyle(SettroTheme.ColorPalette.accent)

                                    Text("Camera")
                                        .font(SettroTheme.Typography.captionMedium)
                                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, SettroTheme.Spacing.lg)
                                .background(SettroTheme.ColorPalette.surface)
                                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous)
                                        .strokeBorder(SettroTheme.ColorPalette.separator, lineWidth: 1)
                                )
                            }
                            .buttonStyle(.plain)
                            .settroAppear(didAppear, delay: 0.03)

                            // Photo library option
                            PhotosPicker(
                                selection: $photosPickerItem,
                                matching: .images,
                                photoLibrary: .shared()
                            ) {
                                VStack(spacing: SettroTheme.Spacing.sm) {
                                    Image(systemName: "photo.on.rectangle")
                                        .font(.system(size: 24, weight: .medium))
                                        .foregroundStyle(SettroTheme.ColorPalette.accent)

                                    Text("Library")
                                        .font(SettroTheme.Typography.captionMedium)
                                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, SettroTheme.Spacing.lg)
                                .background(SettroTheme.ColorPalette.surface)
                                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous)
                                        .strokeBorder(SettroTheme.ColorPalette.separator, lineWidth: 1)
                                )
                            }
                            .settroAppear(didAppear, delay: 0.05)
                        }
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)

                        // Website-scraped candidates
                        if !candidates.isEmpty {
                            VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                                Text("From your website")
                                    .font(SettroTheme.Typography.caption)
                                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                                    .padding(.horizontal, SettroTheme.Spacing.lg)

                                LazyVGrid(
                                    columns: [
                                        GridItem(.flexible(), spacing: SettroTheme.Spacing.md),
                                        GridItem(.flexible(), spacing: SettroTheme.Spacing.md)
                                    ],
                                    spacing: SettroTheme.Spacing.md
                                ) {
                                    ForEach(Array(candidates.enumerated()), id: \.element.url) { index, candidate in
                                        SelectableImageTile(
                                            url: candidate.url,
                                            isSelected: selectedURL == candidate.url,
                                            onSelect: { selectedURL = candidate.url }
                                        )
                                        .settroAppear(didAppear, delay: 0.03 * Double(index + 2))
                                    }
                                }
                                .padding(.horizontal, SettroTheme.Spacing.lg)
                            }
                            .padding(.top, SettroTheme.Spacing.xl)
                        }

                        if let error {
                            SettroErrorBanner(message: error)
                                .padding(.horizontal, SettroTheme.Spacing.lg)
                                .padding(.top, SettroTheme.Spacing.lg)
                                .settroAppear(didAppear, delay: 0.1)
                        }

                    }
                }

                // Fixed bottom action area
                VStack(spacing: SettroTheme.Spacing.sm) {
                    OnboardingContinueButton(
                        isLoading: isSaving || isUploading,
                        isDisabled: !hasSelection,
                        topPadding: SettroTheme.Spacing.sm,
                        action: save
                    )

                    OnboardingSkipButton(
                        action: skipStep,
                        topPadding: SettroTheme.Spacing.sm
                    )
                        .disabled(isSaving || isUploading)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.bottom, SettroTheme.Spacing.xl)
                .background(
                    SettroTheme.ColorPalette.background
                        .shadow(color: SettroTheme.ColorPalette.background.opacity(0.8), radius: 20, y: -10)
                )
            }
        }
        .navigationTitle("Setup")
        .onAppear {
            selectedURL = appModel.accountState?.onboarding.activation.selectedImageUrl
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .onChange(of: photosPickerItem) { _, newItem in
            guard let newItem else { return }
            uploadSelectedPhoto(newItem)
        }
        .sheet(isPresented: $showCameraPicker) {
            CameraPickerForOnboarding { imageData in
                if let data = imageData {
                    uploadCapturedPhoto(data)
                }
            }
        }
        .accessibilityIdentifier("onboarding.foodPhoto")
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
                selectedURL = try await appModel.uploadOnboardingActivationImage(
                    data: data,
                    mimeType: "image/jpeg"
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func uploadCapturedPhoto(_ data: Data) {
        isUploading = true
        error = nil
        Task {
            defer { isUploading = false }
            do {
                haptics.play(.impact(.light))
                selectedURL = try await appModel.uploadOnboardingActivationImage(
                    data: data,
                    mimeType: "image/jpeg"
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func save() {
        guard let selectedURL else { return }
        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.updateOnboardingActivation(
                    ActivationDraft(
                        selectedImageUrl: selectedURL,
                        selectionMode: selectionMode(for: selectedURL),
                        activationStudioProjectId: nil,
                        videoStatus: nil,
                        videoSkipReason: nil,
                        videoPreviewAcknowledged: false,
                        publishStatus: nil,
                        publishTargets: nil,
                        publishCompletedChannels: nil,
                        publishFailedChannels: nil,
                        publishSkipReason: nil
                    )
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func skipStep() {
        isSaving = true
        Task {
            defer { isSaving = false }
            do {
                try await appModel.updateOnboardingActivation(
                    ActivationDraft(
                        selectedImageUrl: nil,
                        selectionMode: "skip_video",
                        activationStudioProjectId: nil,
                        videoStatus: "skipped",
                        videoSkipReason: "image_selection_skipped",
                        videoPreviewAcknowledged: false,
                        publishStatus: "skipped",
                        publishTargets: [],
                        publishCompletedChannels: [],
                        publishFailedChannels: [],
                        publishSkipReason: "video_skipped"
                    )
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func selectionMode(for selectedURL: String) -> String {
        if foodCandidates.contains(where: { $0.url == selectedURL }) {
            return "food_candidate"
        }
        if fallbackCandidates.contains(where: { $0.url == selectedURL }) {
            return "fallback_candidate"
        }
        return "user_upload"
    }
}

private struct ImageCandidate: Equatable {
    let url: String
    let label: String?
}

// MARK: - Selectable Image Tile (Matches WebsiteGalleryTile dimensions)

private struct SelectableImageTile: View {
    let url: String
    let isSelected: Bool
    let onSelect: () -> Void

    var body: some View {
        Button(action: onSelect) {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    SettroHeroImage(url: url)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous))
                .clipped()
                .shadow(
                    color: SettroTheme.Shadows.cardColor,
                    radius: 8,
                    y: 4
                )
                .overlay(
                    RoundedRectangle(cornerRadius: SettroTheme.Radii.heroImage, style: .continuous)
                        .strokeBorder(
                            isSelected ? SettroTheme.ColorPalette.accent : Color.clear,
                            lineWidth: 2.5
                        )
                )
                .overlay(alignment: .bottomTrailing) {
                    if isSelected {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.system(size: 22))
                            .foregroundStyle(SettroTheme.ColorPalette.accent)
                            .background(Circle().fill(SettroTheme.ColorPalette.background).padding(2))
                            .padding(SettroTheme.Spacing.sm)
                    }
                }
        }
        .buttonStyle(.plain)
        .animation(SettroTheme.Motion.quick, value: isSelected)
    }
}

// MARK: - Camera Picker for Onboarding

private struct CameraPickerForOnboarding: View {
    let onCapture: (Data?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var cameraManager = CameraSessionManager()
    @State private var isCapturing = false
    @State private var flashOn = false

    var body: some View {
        ZStack {
            CameraPreviewLayer(session: cameraManager.session)
                .ignoresSafeArea()

            if !cameraManager.isAuthorized {
                cameraPermissionOverlay
            }

            VStack {
                Spacer()

                HStack(alignment: .bottom) {
                    Spacer()

                    captureButton

                    Spacer()
                }
                .padding(.horizontal, SettroTheme.Spacing.xxl)
                .padding(.bottom, SettroTheme.Spacing.xxl)
            }
        }
        .navigationTitle("Take Photo")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
                    .foregroundStyle(Color.white)
            }
        }
        .task { await cameraManager.start() }
        .onDisappear { cameraManager.stop() }
    }

    private var captureButton: some View {
        Button {
            capturePhoto()
        } label: {
            ZStack {
                Circle()
                    .strokeBorder(Color.white, lineWidth: 4)
                    .frame(width: 76, height: 76)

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

                    Text("Allow camera access in Settings to capture photos.")
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        .multilineTextAlignment(.center)
                        .lineSpacing(3)
                }
            }
            .padding(.horizontal, SettroTheme.Spacing.xxl)
        }
    }

    private func capturePhoto() {
        guard !isCapturing, cameraManager.isAuthorized else { return }
        isCapturing = true
        Task {
            defer { isCapturing = false }
            guard let data = await cameraManager.capturePhoto() else { return }
            dismiss()
            onCapture(data)
        }
    }
}

// MARK: - Step 3: Video Generation

struct VideoGenerationView: View {
    @Environment(AppModel.self) private var appModel
    @Environment(\.scenePhase) private var scenePhase
    @State private var isBootstrapping = false
    @State private var isContinuing = false
    @State private var error: String?

    private var activation: ActivationDraft {
        appModel.accountState?.onboarding.activation ?? ActivationDraft()
    }

    private var projectID: String? {
        let normalized = activation.activationStudioProjectId?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return normalized?.isEmpty == false ? normalized : nil
    }

    private var project: StudioProject? {
        guard let projectID else { return nil }
        return appModel.project(for: projectID)
    }

    private var shouldShowGenerationStatus: Bool {
        guard let project else { return false }
        return project.status == .generating ||
            project.status == .publishing ||
            project.hasPreviewVideo
    }

    private var shouldPollProject: Bool {
        guard let project else { return false }
        return project.status == .generating || project.status == .publishing
    }

    private var pollingTaskID: String {
        let projectStatus = project?.status.rawValue ?? "none"
        return "\(projectID ?? "none"):\(projectStatus)"
    }

    private var isProjectMissing: Bool {
        projectID != nil && project == nil && !isBootstrapping
    }

    private var shouldShowInlineErrorBanner: Bool {
        guard error != nil else { return false }
        return projectID == nil || shouldShowGenerationStatus || isProjectMissing
    }

    private var projectLoadingView: some View {
        VStack(spacing: SettroTheme.Spacing.xl) {
            ProgressView()
                .tint(SettroTheme.ColorPalette.accent)
                .scaleEffect(1.2)

            VStack(spacing: SettroTheme.Spacing.md) {
                Text("Preparing Studio Agent")
                    .font(SettroTheme.Typography.body)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                Text("We’re loading your linked project and source photo.")
                    .font(SettroTheme.Typography.caption)
                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                    .multilineTextAlignment(.center)
            }
        }
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            Group {
                if let projectID, shouldShowGenerationStatus {
                    GenerationStatusView(
                        projectID: projectID,
                        readyActionTitle: isContinuing ? "Continuing..." : "Continue",
                        onReadyAction: continueToSocialConnect,
                        isReadyActionDisabled: isContinuing
                    )
                } else if let projectID {
                    AgentChatView(projectID: projectID)
                } else {
                    projectLoadingView
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .padding(.horizontal, SettroTheme.Spacing.xxl)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            VStack(spacing: SettroTheme.Spacing.md) {
                if isProjectMissing {
                    Text("Reloading your Studio project…")
                        .font(SettroTheme.Typography.caption)
                        .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                }

                if shouldShowInlineErrorBanner, let error {
                    SettroErrorBanner(message: error)
                    .padding(.horizontal, SettroTheme.Spacing.lg)
                }
            }
            .padding(.bottom, SettroTheme.Spacing.section)
        }
        .background(SettroTheme.ColorPalette.background)
        .task(id: projectID ?? "bootstrap") {
            await ensureActivationProjectLoaded()
        }
        .task(id: pollingTaskID) {
            await pollProjectIfNeeded()
        }
        .onChange(of: scenePhase) { _, newPhase in
            guard newPhase == .active else { return }
            Task {
                await ensureActivationProjectLoaded()
            }
        }
        .accessibilityIdentifier("onboarding.videoGeneration")
    }

    private func ensureActivationProjectLoaded() async {
        guard !isBootstrapping else { return }
        if projectID == nil {
            isBootstrapping = true
            do {
                _ = try await appModel.prepareOnboardingActivationProject()
                error = nil
            } catch {
                self.error = onboardingVideoGenerationErrorMessage(for: error)
            }
            isBootstrapping = false
            return
        }

        do {
            _ = try await appModel.prepareOnboardingActivationProject()
            error = nil
        } catch {
            if isProjectMissing || projectID == nil {
                self.error = onboardingVideoGenerationErrorMessage(for: error)
            } else {
                self.error = nil
            }
        }
    }

    private func pollProjectIfNeeded() async {
        guard let projectID, shouldPollProject else { return }

        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }

            do {
                let refreshedProject = try await appModel.refreshProject(projectID: projectID)
                if refreshedProject.status != .generating && refreshedProject.status != .publishing {
                    return
                }
            } catch {
                self.error = onboardingVideoGenerationErrorMessage(for: error)
                return
            }
        }
    }

    private func continueToSocialConnect() {
        guard !isContinuing else { return }

        isContinuing = true
        error = nil
        appModel.acknowledgeOnboardingVideoPreview()
        isContinuing = false
    }
}

// MARK: - Step 4: Social Connect

func onboardingHasRequiredSocialConnection(_ socialConnections: SocialConnections) -> Bool {
    socialConnections.connectedChannelIDs.count >= 1
}

func onboardingSocialConnectCompletionDraft(
    for socialConnections: SocialConnections
) -> ActivationDraft? {
    guard onboardingHasRequiredSocialConnection(socialConnections) else {
        return nil
    }

    let connectedChannels = socialConnections.connectedChannelIDs
    return ActivationDraft(
        publishStatus: "completed",
        publishTargets: connectedChannels,
        publishCompletedChannels: connectedChannels,
        publishFailedChannels: [],
        publishSkipReason: nil
    )
}

struct SocialConnectView: View {
    @Environment(AppModel.self) private var appModel
    @State private var isSaving = false
    @State private var error: String?
    @State private var didAppear = false

    private var hasRequiredSocialConnection: Bool {
        onboardingHasRequiredSocialConnection(appModel.socialConnections)
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: 0) {
                OnboardingStepHeader(
                    step: 4,
                    title: "Connect Socials",
                    subtitle: "Link your restaurant's accounts so we can publish directly."
                )
                .settroAppear(didAppear)

                VStack(spacing: SettroTheme.Spacing.md) {
                    SocialConnectionRow(
                        channel: .instagram,
                        connection: appModel.socialConnections.instagram,
                        isConnecting: appModel.socialConnectInFlightChannel == .instagram,
                        onConnect: { connectChannel(.instagram) }
                    )
                    .settroAppear(didAppear, delay: 0.05)

                    SocialConnectionRow(
                        channel: .facebook,
                        connection: appModel.socialConnections.facebook,
                        isConnecting: appModel.socialConnectInFlightChannel == .facebook,
                        onConnect: { connectChannel(.facebook) }
                    )
                    .settroAppear(didAppear, delay: 0.08)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.1)
                }

                OnboardingContinueButton(
                    isLoading: isSaving,
                    isDisabled: !hasRequiredSocialConnection,
                    action: advance
                )
                .grayscale(hasRequiredSocialConnection ? 0 : 1)
                .opacity(hasRequiredSocialConnection ? 1 : 0.6)
                .settroAppear(didAppear, delay: 0.12)
            }
            .padding(.bottom, SettroTheme.Spacing.hero)
        }
        .settroScreen(glow: true)
        .navigationTitle("Setup")
        .onAppear {
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .accessibilityIdentifier("onboarding.socialConnect")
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

    private func advance() {
        guard let activationUpdates = onboardingSocialConnectCompletionDraft(
            for: appModel.socialConnections
        ) else {
            error = "Connect Instagram or Facebook to continue."
            return
        }

        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.updateOnboardingActivation(activationUpdates)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}


// MARK: - Step 5: Operations / Identity / POS

@MainActor
protocol OnboardingPlaceSearchLocationProviding: AnyObject {
    func requestLocationContext() async -> OnboardingPlaceSearchLocationContext?
}

@MainActor
final class SystemOnboardingPlaceSearchLocationProvider: NSObject, CLLocationManagerDelegate, OnboardingPlaceSearchLocationProviding {
    private let locationManager = CLLocationManager()
    private var continuation: CheckedContinuation<OnboardingPlaceSearchLocationContext?, Never>?
    private var timeoutTask: Task<Void, Never>?
    private static let timeoutNanoseconds: UInt64 = 5_000_000_000

    override init() {
        super.init()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyHundredMeters
    }

    func requestLocationContext() async -> OnboardingPlaceSearchLocationContext? {
        if continuation != nil {
            return nil
        }

        return await withCheckedContinuation { continuation in
            self.continuation = continuation
            resolveAuthorizationStatus(locationManager.authorizationStatus)
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor [weak self] in
            guard let self, self.continuation != nil else {
                return
            }

            self.resolveAuthorizationStatus(manager.authorizationStatus)
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let location = locations.last(where: { location in
            CLLocationCoordinate2DIsValid(location.coordinate)
        })

        Task { @MainActor [weak self] in
            guard let self else {
                return
            }

            guard let location else {
                self.finish(with: nil)
                return
            }

            let accuracyMeters = location.horizontalAccuracy > 0 ? location.horizontalAccuracy : nil
            self.finish(
                with: OnboardingPlaceSearchLocationContext(
                    latitude: location.coordinate.latitude,
                    longitude: location.coordinate.longitude,
                    accuracyMeters: accuracyMeters
                )
            )
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor [weak self] in
            self?.finish(with: nil)
        }
    }

    private func resolveAuthorizationStatus(_ status: CLAuthorizationStatus) {
        switch status {
        case .authorizedAlways, .authorizedWhenInUse:
            startTimeout()
            locationManager.requestLocation()
        case .notDetermined:
            startTimeout()
            locationManager.requestWhenInUseAuthorization()
        case .denied, .restricted:
            finish(with: nil)
        @unknown default:
            finish(with: nil)
        }
    }

    private func startTimeout() {
        timeoutTask?.cancel()
        timeoutTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: Self.timeoutNanoseconds)
            self?.finish(with: nil)
        }
    }

    private func finish(with context: OnboardingPlaceSearchLocationContext?) {
        timeoutTask?.cancel()
        timeoutTask = nil

        let continuation = continuation
        self.continuation = nil
        continuation?.resume(returning: context)
    }
}

@MainActor
final class OnboardingPlaceSearchLocationSession {
    private let provider: any OnboardingPlaceSearchLocationProviding
    private let now: () -> Date
    private let cacheLifetime: TimeInterval
    private var cachedContext: OnboardingPlaceSearchLocationContext?
    private var cachedAt: Date?
    private var lookupTask: Task<OnboardingPlaceSearchLocationContext?, Never>?
    private var hasResolvedLookup = false

    init(
        provider: any OnboardingPlaceSearchLocationProviding = SystemOnboardingPlaceSearchLocationProvider(),
        now: @escaping () -> Date = Date.init,
        cacheLifetime: TimeInterval = 300
    ) {
        self.provider = provider
        self.now = now
        self.cacheLifetime = cacheLifetime
    }

    func currentFreshLocationContext() async -> OnboardingPlaceSearchLocationContext? {
        if let freshCachedContext = freshCachedContext() {
            return freshCachedContext
        }

        if let lookupTask {
            let context = await lookupTask.value
            cacheLocationContextIfNeeded(context)
            return freshCachedContext()
        }

        guard !hasResolvedLookup else {
            return nil
        }

        let lookupTask = Task { @MainActor [provider] in
            await provider.requestLocationContext()
        }
        self.lookupTask = lookupTask

        let context = await lookupTask.value
        self.lookupTask = nil
        hasResolvedLookup = true
        cacheLocationContextIfNeeded(context)
        return freshCachedContext()
    }

    private func cacheLocationContextIfNeeded(_ context: OnboardingPlaceSearchLocationContext?) {
        guard let context else {
            return
        }

        cachedContext = context
        cachedAt = now()
    }

    private func freshCachedContext() -> OnboardingPlaceSearchLocationContext? {
        guard
            let cachedContext,
            let cachedAt,
            now().timeIntervalSince(cachedAt) <= cacheLifetime
        else {
            return nil
        }

        return cachedContext
    }
}

struct OnboardingPlaceSearchState: Equatable {
    var searchText = ""
    private(set) var selectedPlaceId: String?
    private(set) var selectedPlaceLabel: String?
    private(set) var persistedPlaceId: String?
    private(set) var persistedPlaceLabel: String?
    private(set) var suggestions: [OnboardingPlaceSearchSuggestion] = []
    private(set) var isSearching = false
    private(set) var searchError: String?
    private(set) var sessionToken = Self.makeSessionToken()

    init(persistedPlaceId: String? = nil) {
        synchronizePersistedPlaceID(persistedPlaceId)
    }

    var trimmedSearchText: String {
        searchText.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var resolvedPlaceID: String? {
        let normalizedSearchText = Self.normalized(trimmedSearchText)
        guard let normalizedSearchText else {
            return nil
        }

        if normalizedSearchText == Self.normalized(selectedPlaceLabel ?? selectedPlaceId) {
            return Self.normalized(selectedPlaceId)
        }

        if normalizedSearchText == Self.normalized(persistedPlaceLabel ?? persistedPlaceId) {
            return Self.normalized(persistedPlaceId)
        }

        return nil
    }

    var requiresSelection: Bool {
        !trimmedSearchText.isEmpty && resolvedPlaceID == nil
    }

    var shouldSearch: Bool {
        trimmedSearchText.count >= 3 && resolvedPlaceID == nil
    }

    var hasUnpersistedSelection: Bool {
        guard
            let selectedPlaceId = Self.normalized(selectedPlaceId),
            Self.normalized(trimmedSearchText) == Self.normalized(selectedPlaceLabel ?? selectedPlaceId)
        else {
            return false
        }

        return selectedPlaceId != Self.normalized(persistedPlaceId)
    }

    mutating func updateSearchText(_ text: String) {
        searchText = text
        clearSearchResults()

        if !displayTextMatchesSelected(text) {
            selectedPlaceId = nil
            selectedPlaceLabel = nil
        }

        if Self.normalized(text) == nil {
            sessionToken = Self.makeSessionToken()
        }
    }

    mutating func beginSearch() {
        guard shouldSearch else {
            clearSearchResults()
            return
        }

        isSearching = true
        searchError = nil
        suggestions = []
    }

    mutating func applySuggestions(
        _ suggestions: [OnboardingPlaceSearchSuggestion],
        for query: String
    ) {
        guard Self.normalized(query) == Self.normalized(trimmedSearchText) else {
            return
        }

        isSearching = false
        searchError = nil
        self.suggestions = Array(suggestions.prefix(5))
    }

    mutating func applySearchFailure(_ message: String, for query: String) {
        guard Self.normalized(query) == Self.normalized(trimmedSearchText) else {
            return
        }

        isSearching = false
        suggestions = []
        searchError = message
    }

    mutating func selectSuggestion(_ suggestion: OnboardingPlaceSearchSuggestion) {
        selectedPlaceId = Self.normalized(suggestion.placeId)
        selectedPlaceLabel =
            Self.normalized(suggestion.primaryText)
            ?? Self.normalized(suggestion.secondaryText)
            ?? selectedPlaceId
        searchText = selectedPlaceLabel ?? suggestion.primaryText
        clearSearchResults()
        sessionToken = Self.makeSessionToken()
    }

    mutating func synchronizePersistedPlaceID(_ placeID: String?) {
        let normalizedPlaceID = Self.normalized(placeID)
        let currentResolvedPlaceID = resolvedPlaceID
        persistedPlaceId = normalizedPlaceID

        if normalizedPlaceID == currentResolvedPlaceID,
           let displayText = Self.normalized(trimmedSearchText) {
            persistedPlaceLabel = displayText
            return
        }

        persistedPlaceLabel = normalizedPlaceID
        if Self.normalized(trimmedSearchText) == nil {
            searchText = normalizedPlaceID ?? ""
        }
    }

    mutating func clearSearchResults() {
        suggestions = []
        isSearching = false
        searchError = nil
    }

    private func displayTextMatchesSelected(_ text: String) -> Bool {
        Self.normalized(text) == Self.normalized(selectedPlaceLabel ?? selectedPlaceId)
    }

    private static func normalized(_ value: String?) -> String? {
        guard let value else {
            return nil
        }

        let trimmedValue = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmedValue.isEmpty ? nil : trimmedValue
    }

    private static func makeSessionToken() -> String {
        UUID().uuidString.lowercased()
    }
}

struct OperationsIdentityPOSView: View {
    @Environment(AppModel.self) private var appModel
    @State private var placeSearch = OnboardingPlaceSearchState()
    @State private var forwardNumber = ""
    @State private var isSaving = false
    @State private var isConnectingPOS = false
    @State private var error: String?
    @State private var didAppear = false
    @State private var placeSearchTask: Task<Void, Never>?
    @State private var placeSearchLocationSession = OnboardingPlaceSearchLocationSession()

    private var posConnected: Bool {
        appModel.accountState?.onboarding.pos.connected ?? false
    }

    private var placeSearchTextBinding: Binding<String> {
        Binding(
            get: { placeSearch.searchText },
            set: { newValue in
                placeSearch.updateSearchText(newValue)
                schedulePlaceSearch(for: newValue)
            }
        )
    }

    var body: some View {
        OnboardingInputScrollView {
            VStack(spacing: 0) {
                OnboardingStepHeader(
                    step: 5,
                    title: "Business Identity",
                    subtitle: "Help customers find and contact you."
                )
                .settroAppear(didAppear)

                VStack(spacing: SettroTheme.Spacing.xxl) {
                    // Google Place Search Section
                    VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                        // Search field with attached results
                        PremiumPlaceSearchField(
                            label: "GOOGLE PLACE ID",
                            placeholder: "Search your restaurant",
                            text: placeSearchTextBinding,
                            isShowingResults: placeSearch.isSearching
                                || !placeSearch.suggestions.isEmpty
                                || placeSearch.searchError != nil
                        ) {
                            OnboardingPlaceSearchResultsView(
                                state: placeSearch,
                                onSelect: { suggestion in
                                    placeSearch.selectSuggestion(suggestion)
                                    error = nil
                                }
                            )
                        }

                        // Google attribution footer
                        HStack(spacing: SettroTheme.Spacing.xs) {
                            Text("Powered by")
                                .font(SettroTheme.Typography.small)
                                .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)

                            Image(systemName: "magnifyingglass")
                                .font(.system(size: 9, weight: .medium))
                                .foregroundStyle(SettroTheme.ColorPalette.secondaryText.opacity(0.8))

                            Text("Google")
                                .font(SettroTheme.Typography.small)
                                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                        }
                        .padding(.horizontal, SettroTheme.Spacing.sm)
                        .padding(.top, SettroTheme.Spacing.sm)
                    }
                    .settroAppear(didAppear, delay: 0.05)

                    if appModel.accountState?.onboarding.requiresForwardNumber == true {
                        SettroInputField(
                            "FORWARD NUMBER",
                            text: $forwardNumber,
                            placeholder: "(555) 123-4567"
                        )
                        .keyboardType(.phonePad)
                        .settroAppear(didAppear, delay: 0.08)
                    }

                    VStack(alignment: .leading, spacing: SettroTheme.Spacing.md) {
                        Text("POINT OF SALE")
                            .settroLabel()

                        if posConnected {
                            HStack(spacing: SettroTheme.Spacing.sm) {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(SettroTheme.ColorPalette.success)
                                Text("POS connected")
                                    .font(SettroTheme.Typography.body)
                                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                            }
                            .padding(SettroTheme.Spacing.lg)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .settroCardSurface()
                        } else {
                            HStack(spacing: SettroTheme.Spacing.md) {
                                POSConnectButton(
                                    provider: .square,
                                    isConnecting: isConnectingPOS,
                                    action: { connectPOS(.square) }
                                )
                                POSConnectButton(
                                    provider: .clover,
                                    isConnecting: isConnectingPOS,
                                    action: { connectPOS(.clover) }
                                )
                            }
                        }
                    }
                    .settroAppear(didAppear, delay: 0.1)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.12)
                }

                OnboardingContinueButton(isLoading: isSaving, isDisabled: false, action: save)
                    .settroAppear(didAppear, delay: 0.15)

                OnboardingSkipButton(action: skipStep)
                    .settroAppear(didAppear, delay: 0.17)
            }
            .padding(.bottom, SettroTheme.Spacing.hero)
        }
        .settroScreen(glow: true)
        .navigationTitle("Setup")
        .onAppear {
            syncLocalStateFromAccountState()
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .onDisappear {
            placeSearchTask?.cancel()
        }
        .accessibilityIdentifier("onboarding.operations")
    }

    private func save() {
        if placeSearch.requiresSelection {
            error = "Select your restaurant from the Google list or clear the search to continue."
            return
        }

        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                let resolvedPlaceID = placeSearch.resolvedPlaceID
                let trimmedForwardNumber = forwardNumber.trimmingCharacters(in: .whitespacesAndNewlines)
                let posProvider = appModel.accountState?.onboarding.pos.provider

                if let resolvedPlaceID {
                    try await appModel.saveOnboardingPlaceID(
                        resolvedPlaceID,
                        clientSuggestedForwardNumber: trimmedForwardNumber.isEmpty ? nil : trimmedForwardNumber
                    )
                }

                var operationsUpdate = OperationsDraft()
                if !trimmedForwardNumber.isEmpty {
                    operationsUpdate.primaryForwardNumber = trimmedForwardNumber
                }
                if let posProvider, !posProvider.isEmpty {
                    operationsUpdate.orderingSiteType = posProvider
                }

                if operationsUpdate.primaryForwardNumber != nil || operationsUpdate.orderingSiteType != nil {
                    try await appModel.updateOnboardingOperations(operationsUpdate)
                } else if resolvedPlaceID == nil {
                    _ = try await appModel.refreshAccountState()
                }

                syncLocalStateFromAccountState()
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func skipStep() {
        isSaving = true
        Task {
            defer { isSaving = false }
            _ = try? await appModel.refreshAccountState()
        }
    }

    private func connectPOS(_ provider: POSProvider) {
        guard let resolvedPlaceID = placeSearch.resolvedPlaceID else {
            error = placeSearch.trimmedSearchText.isEmpty
                ? "Select your restaurant (Google Place ID) before connecting \(provider.title)."
                : "Select your restaurant from the Google list before connecting \(provider.title)."
            return
        }

        isConnectingPOS = true
        error = nil
        Task {
            defer { isConnectingPOS = false }
            do {
                if placeSearch.hasUnpersistedSelection {
                    let trimmedForwardNumber = forwardNumber.trimmingCharacters(in: .whitespacesAndNewlines)
                    try await appModel.saveOnboardingPlaceID(
                        resolvedPlaceID,
                        clientSuggestedForwardNumber: trimmedForwardNumber.isEmpty ? nil : trimmedForwardNumber
                    )
                    syncLocalStateFromAccountState()
                }

                _ = try await appModel.connectPOS(provider: provider)
                syncLocalStateFromAccountState()
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func syncLocalStateFromAccountState() {
        let ops = appModel.accountState?.onboarding.operations
        placeSearch.synchronizePersistedPlaceID(ops?.googlePlaceId)
        forwardNumber = ops?.primaryForwardNumber ?? ""
    }

    private func schedulePlaceSearch(for query: String) {
        placeSearchTask?.cancel()

        guard placeSearch.shouldSearch else {
            placeSearch.clearSearchResults()
            return
        }

        let normalizedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let sessionToken = placeSearch.sessionToken

        placeSearchTask = Task {
            do {
                try await Task.sleep(nanoseconds: 300_000_000)
                guard !Task.isCancelled else {
                    return
                }

                await MainActor.run {
                    placeSearch.beginSearch()
                }

                let locationContext = await placeSearchLocationSession.currentFreshLocationContext()
                guard !Task.isCancelled else {
                    return
                }

                let suggestions = try await appModel.searchOnboardingPlaces(
                    normalizedQuery,
                    sessionToken: sessionToken,
                    locationContext: locationContext
                )
                guard !Task.isCancelled else {
                    return
                }

                await MainActor.run {
                    placeSearch.applySuggestions(suggestions, for: normalizedQuery)
                }
            } catch is CancellationError {
                return
            } catch {
                guard !Task.isCancelled else {
                    return
                }

                let message = error.localizedDescription
                await MainActor.run {
                    placeSearch.applySearchFailure(message, for: normalizedQuery)
                }
            }
        }
    }
}

private struct OnboardingPlaceSearchResultsView: View {
    let state: OnboardingPlaceSearchState
    let onSelect: (OnboardingPlaceSearchSuggestion) -> Void

    var body: some View {
        OnboardingDropdownSurface {
            if state.isSearching {
                searchLoadingState
            } else if let searchError = state.searchError {
                searchErrorState(message: searchError)
            } else if !state.suggestions.isEmpty {
                suggestionsList
            }
        }
    }

    // MARK: - Search Loading State (Skeleton)

    private var searchLoadingState: some View {
        VStack(spacing: 0) {
            // Animated shimmer header
            HStack(spacing: SettroTheme.Spacing.sm) {
                // Pulsing amber dot
                TimelineView(.animation(minimumInterval: 0.5, paused: false)) { context in
                    Circle()
                        .fill(SettroTheme.ColorPalette.accent)
                        .frame(width: 6, height: 6)
                        .opacity(loadingDotOpacity(for: context.date))
                }

                Text("Searching Google...")
                    .font(SettroTheme.Typography.captionMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)

                Spacer()
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.vertical, SettroTheme.Spacing.md)
            .background(SettroTheme.ColorPalette.surfaceElevated.opacity(0.3))

            // Skeleton rows matching result geometry
            ForEach(0..<3) { index in
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                    // Primary text skeleton
                    RoundedRectangle(cornerRadius: 3)
                        .fill(SettroTheme.ColorPalette.separator)
                        .frame(width: skeletonWidth(for: index, line: 0), height: 14)

                    // Secondary text skeleton
                    RoundedRectangle(cornerRadius: 3)
                        .fill(SettroTheme.ColorPalette.separator.opacity(0.6))
                        .frame(width: skeletonWidth(for: index, line: 1), height: 11)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.vertical, SettroTheme.Spacing.md)
                .overlay(alignment: .leading) {
                    // Shimmer effect overlay
                    skeletonShimmer(delay: Double(index) * 0.15)
                }

                if index < 2 {
                    Rectangle()
                        .fill(SettroTheme.ColorPalette.separator)
                        .frame(height: 1)
                        .padding(.leading, SettroTheme.Spacing.lg)
                }
            }
        }
    }

    private func skeletonWidth(for index: Int, line: Int) -> CGFloat {
        // Vary widths for natural skeleton appearance
        let widths: [[CGFloat]] = [
            [160, 200],  // Row 0
            [140, 180],  // Row 1
            [180, 150]   // Row 2
        ]
        return widths[safe: index]?[safe: line] ?? 150
    }

    private func skeletonShimmer(delay: Double) -> some View {
        TimelineView(.animation(minimumInterval: 0.05, paused: false)) { context in
            GeometryReader { geo in
                let phase = shimmerPhase(for: context.date, delay: delay)
                LinearGradient(
                    colors: [
                        .clear,
                        SettroTheme.ColorPalette.accent.opacity(0.08),
                        .clear
                    ],
                    startPoint: .leading,
                    endPoint: .trailing
                )
                .frame(width: geo.size.width * 0.4)
                .offset(x: phase * geo.size.width - geo.size.width * 0.2)
            }
        }
    }

    private func shimmerPhase(for date: Date, delay: Double) -> Double {
        let cycle = 1.5
        let adjustedTime = date.timeIntervalSince1970 + delay
        let phase = (adjustedTime.truncatingRemainder(dividingBy: cycle)) / cycle
        // Ease in-out
        return phase < 0.5 ? 2 * phase * phase : 1 - pow(-2 * phase + 2, 2) / 2
    }

    private func loadingDotOpacity(for date: Date) -> Double {
        let cycle = 1.2
        let phase = date.timeIntervalSince1970.truncatingRemainder(dividingBy: cycle) / cycle
        return 0.4 + 0.6 * sin(phase * .pi * 2)
    }

    // MARK: - Search Error State

    private func searchErrorState(message: String) -> some View {
        HStack(spacing: SettroTheme.Spacing.md) {
            Image(systemName: "exclamationmark.circle")
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(SettroTheme.ColorPalette.destructive)

            Text(message)
                .font(SettroTheme.Typography.caption)
                .foregroundStyle(SettroTheme.ColorPalette.destructive)

            Spacer()
        }
        .padding(SettroTheme.Spacing.lg)
        .background(SettroTheme.ColorPalette.destructive.opacity(0.05))
    }

    // MARK: - Suggestions List

    private var suggestionsList: some View {
        VStack(spacing: 0) {
            ForEach(Array(state.suggestions.enumerated()), id: \.element.id) { index, suggestion in
                SuggestionRow(
                    suggestion: suggestion,
                    isFirst: index == 0,
                    isLast: index == state.suggestions.count - 1,
                    onSelect: { onSelect(suggestion) }
                )

                if index < state.suggestions.count - 1 {
                    Rectangle()
                        .fill(SettroTheme.ColorPalette.separator)
                        .frame(height: 1)
                        .padding(.leading, SettroTheme.Spacing.lg)
                }
            }
        }
    }
}

// MARK: - Suggestion Row

private struct SuggestionRow: View {
    let suggestion: OnboardingPlaceSearchSuggestion
    let isFirst: Bool
    let isLast: Bool
    let onSelect: () -> Void

    @State private var isPressed = false

    var body: some View {
        Button(action: onSelect) {
            HStack(spacing: SettroTheme.Spacing.md) {
                // Location icon with subtle background
                ZStack {
                    Circle()
                        .fill(SettroTheme.ColorPalette.accentMuted)
                        .frame(width: 32, height: 32)

                    Image(systemName: "mappin.fill")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(SettroTheme.ColorPalette.accent)
                }

                // Text content
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                    Text(suggestion.primaryText)
                        .font(SettroTheme.Typography.bodyMedium)
                        .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                        .lineLimit(1)

                    if !suggestion.secondaryText.isEmpty {
                        Text(suggestion.secondaryText)
                            .font(SettroTheme.Typography.caption)
                            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                            .lineLimit(2)
                    }
                }

                Spacer(minLength: SettroTheme.Spacing.sm)

                // Selection indicator (chevron)
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.vertical, SettroTheme.Spacing.md)
            .background(rowBackground)
        }
        .buttonStyle(SuggestionRowButtonStyle(isPressed: $isPressed))
        .clipShape(
            UnevenRoundedRectangle(
                topLeadingRadius: isFirst ? SettroTheme.Radii.input : 0,
                bottomLeadingRadius: isLast ? SettroTheme.Radii.input : 0,
                bottomTrailingRadius: isLast ? SettroTheme.Radii.input : 0,
                topTrailingRadius: isFirst ? SettroTheme.Radii.input : 0,
                style: .continuous
            )
        )
    }

    private var rowBackground: some View {
        isPressed
            ? SettroTheme.ColorPalette.accent.opacity(0.08)
            : Color.clear
    }
}

// MARK: - Suggestion Row Button Style

private struct SuggestionRowButtonStyle: ButtonStyle {
    @Binding var isPressed: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.995 : 1)
            .onChange(of: configuration.isPressed) { _, pressed in
                withAnimation(SettroTheme.Motion.quick) {
                    isPressed = pressed
                }
            }
    }
}

private struct OnboardingDropdownSurface<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 0) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(SettroTheme.ColorPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous)
                .strokeBorder(SettroTheme.ColorPalette.separator, lineWidth: 1)
        )
    }
}

private struct OnboardingDropdownField: View {
    let label: String
    let placeholder: String
    let selectionLabel: String?
    let options: [OnboardingDropdownOption]
    @Binding var selection: String
    @Binding var isExpanded: Bool

    var body: some View {
        VStack(spacing: 0) {
            dropdownButton

            if isExpanded {
                OnboardingDropdownSurface {
                    VStack(spacing: 0) {
                        ForEach(Array(options.enumerated()), id: \.element.id) { index, option in
                            OnboardingDropdownOptionRow(
                                option: option,
                                isSelected: option.value.caseInsensitiveCompare(selection) == .orderedSame,
                                isFirst: index == 0,
                                isLast: index == options.count - 1
                            ) {
                                selection = option.value
                                withAnimation(SettroTheme.Motion.quick) {
                                    isExpanded = false
                                }
                            }

                            if index < options.count - 1 {
                                Rectangle()
                                    .fill(SettroTheme.ColorPalette.separator)
                                    .frame(height: 1)
                                    .padding(.leading, SettroTheme.Spacing.lg)
                            }
                        }
                    }
                }
                .padding(.top, 4)
                .transition(
                    .asymmetric(
                        insertion: .opacity.combined(with: .offset(y: -4))
                            .animation(SettroTheme.Motion.appear),
                        removal: .opacity.animation(SettroTheme.Motion.quick)
                    )
                )
            }
        }
    }

    private var dropdownButton: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
            Text(label)
                .settroLabel()

            Button {
                withAnimation(SettroTheme.Motion.quick) {
                    isExpanded.toggle()
                }
            } label: {
                HStack(spacing: SettroTheme.Spacing.md) {
                    Text(selectionLabel ?? placeholder)
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(
                            selectionLabel == nil
                                ? SettroTheme.ColorPalette.tertiaryText
                                : SettroTheme.ColorPalette.primaryText
                        )

                    Spacer(minLength: SettroTheme.Spacing.sm)

                    Image(systemName: isExpanded ? "chevron.up" : "chevron.down")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(
                            isExpanded
                                ? SettroTheme.ColorPalette.accent
                                : SettroTheme.ColorPalette.tertiaryText
                        )
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.vertical, SettroTheme.Spacing.md)
                .background(SettroTheme.ColorPalette.surfaceElevated)
                .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous)
                        .strokeBorder(
                            isExpanded
                                ? SettroTheme.ColorPalette.accent.opacity(0.4)
                                : Color.clear,
                            lineWidth: 1.5
                        )
                )
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .buttonStyle(.plain)
        }
    }
}

private struct OnboardingDropdownOptionRow: View {
    let option: OnboardingDropdownOption
    let isSelected: Bool
    let isFirst: Bool
    let isLast: Bool
    let onSelect: () -> Void

    @State private var isPressed = false

    var body: some View {
        Button(action: onSelect) {
            HStack(spacing: SettroTheme.Spacing.md) {
                Text(option.label)
                    .font(SettroTheme.Typography.bodyMedium)
                    .foregroundStyle(
                        isSelected
                            ? SettroTheme.ColorPalette.accent
                            : SettroTheme.ColorPalette.primaryText
                    )

                Spacer(minLength: SettroTheme.Spacing.sm)

                if isSelected {
                    Image(systemName: "checkmark")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(SettroTheme.ColorPalette.accent)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.vertical, SettroTheme.Spacing.md)
            .background(
                isPressed
                    ? SettroTheme.ColorPalette.accent.opacity(0.08)
                    : Color.clear
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(SuggestionRowButtonStyle(isPressed: $isPressed))
        .clipShape(
            UnevenRoundedRectangle(
                topLeadingRadius: isFirst ? SettroTheme.Radii.input : 0,
                bottomLeadingRadius: isLast ? SettroTheme.Radii.input : 0,
                bottomTrailingRadius: isLast ? SettroTheme.Radii.input : 0,
                topTrailingRadius: isFirst ? SettroTheme.Radii.input : 0,
                style: .continuous
            )
        )
    }
}

private struct POSConnectButton: View {
    let provider: POSProvider
    let isConnecting: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: SettroTheme.Spacing.md) {
                Image(provider.logoAssetName)
                    .renderingMode(.template)
                    .resizable()
                    .scaledToFit()
                    .frame(width: 28, height: 28)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                Text(provider.title)
                    .font(SettroTheme.Typography.bodyMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                Text("Connect")
                    .font(SettroTheme.Typography.captionMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.accent)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, SettroTheme.Spacing.xl)
            .settroCardSurface()
        }
        .buttonStyle(.plain)
        .disabled(isConnecting)
    }
}

private extension POSProvider {
    var logoAssetName: String {
        switch self {
        case .square:
            return "POSSquareLogo"
        case .clover:
            return "POSCloverLogo"
        }
    }
}

// MARK: - Premium Place Search Field

/// A cohesive search field that visually attaches to its results dropdown,
/// creating a single unified control surface.
private struct PremiumPlaceSearchField<Results: View>: View {
    let label: String
    let placeholder: String
    @Binding var text: String
    let isShowingResults: Bool
    @ViewBuilder let results: Results

    @FocusState private var isFocused: Bool

    var body: some View {
        VStack(spacing: 0) {
            // Search input field
            searchField

            // Attached results container (if showing)
            if isShowingResults {
                results
                    .padding(.top, 4)
                    .transition(
                        .asymmetric(
                            insertion: .opacity.combined(with: .offset(y: -4))
                                .animation(SettroTheme.Motion.appear),
                            removal: .opacity.animation(SettroTheme.Motion.quick)
                        )
                    )
            }
        }
    }

    private var searchField: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
            Text(label)
                .settroLabel()

            HStack(spacing: SettroTheme.Spacing.md) {
                // Leading search icon
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(
                        isFocused
                            ? SettroTheme.ColorPalette.accent
                            : SettroTheme.ColorPalette.tertiaryText
                    )
                    .animation(SettroTheme.Motion.quick, value: isFocused)

                // Text input
                TextField(placeholder, text: $text)
                    .font(SettroTheme.Typography.body)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                    .tint(SettroTheme.ColorPalette.accent)
                    .focused($isFocused)

                // Clear button (when text exists)
                if !text.isEmpty {
                    Button {
                        text = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.system(size: 16))
                            .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                    }
                    .buttonStyle(.plain)
                    .transition(.opacity.animation(SettroTheme.Motion.quick))
                }
            }
            .padding(.horizontal, SettroTheme.Spacing.lg)
            .padding(.vertical, SettroTheme.Spacing.md)
            .background(
                RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous)
                    .fill(SettroTheme.ColorPalette.surfaceElevated)
            )
            .overlay(
                RoundedRectangle(cornerRadius: SettroTheme.Radii.input, style: .continuous)
                    .strokeBorder(
                        isFocused
                            ? SettroTheme.ColorPalette.accent.opacity(0.5)
                            : SettroTheme.ColorPalette.separator,
                        lineWidth: isFocused ? 1.5 : 1
                    )
            )
            // Subtle amber glow on focus
            .shadow(
                color: isFocused
                    ? SettroTheme.ColorPalette.accent.opacity(0.15)
                    : .clear,
                radius: isFocused ? 12 : 0,
                y: isFocused ? 2 : 0
            )
            .animation(SettroTheme.Motion.quick, value: isFocused)
        }
    }
}

// MARK: - Array Safe Subscript

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}

// MARK: - Step 6: Menu Preview

struct MenuPreviewView: View {
    @Environment(AppModel.self) private var appModel
    @State private var isSaving = false
    @State private var error: String?
    @State private var slugRecoveryError: String?
    @State private var isRecoveringHostedMenuSlug = false
    @State private var hasAttemptedHostedMenuSlugRecovery = false
    @State private var didAppear = false

    private var onboarding: MobileAccountState.Onboarding? {
        appModel.accountState?.onboarding
    }

    private var menu: MenuStatusSnapshot? {
        onboarding?.menu
    }

    private var previewURL: URL? {
        appModel.hostedMenuPreviewURL
    }

    private var normalizedMenuStatus: String {
        normalizedOnboardingText(menu?.status).lowercased()
    }

    private var shouldRecoverHostedMenuSlug: Bool {
        appModel.shouldEnsureHostedMenuPreviewSlug
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: 0) {
                OnboardingStepHeader(
                    step: 6,
                    title: "Hosted Menu Preview",
                    subtitle: "Confirm the connected POS is feeding the hosted menu experience."
                )
                .settroAppear(didAppear)

                previewContent
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .settroAppear(didAppear, delay: 0.05)

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.08)
                }

                OnboardingContinueButton(isLoading: isSaving, isDisabled: false, action: acknowledge)
                    .settroAppear(didAppear, delay: 0.1)
            }
            .padding(.bottom, SettroTheme.Spacing.hero)
        }
        .settroScreen(glow: true)
        .navigationTitle("Setup")
        .onAppear {
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .task(id: shouldRecoverHostedMenuSlug) {
            guard shouldRecoverHostedMenuSlug else { return }
            guard !hasAttemptedHostedMenuSlugRecovery else { return }
            hasAttemptedHostedMenuSlugRecovery = true
            await recoverHostedMenuSlug()
        }
        .accessibilityIdentifier("onboarding.menuPreview")
    }

    @ViewBuilder
    private var previewContent: some View {
        if menu?.unsupported == true {
            MenuPreviewStatusCard(
                symbolName: "fork.knife.circle.fill",
                title: "Connect Square or Clover to preview your menu",
                message: "Once a supported POS is connected in Step 5, the live customer menu will appear here.",
                tint: SettroTheme.ColorPalette.accent
            )
        } else if normalizedMenuStatus == "failed" {
            MenuPreviewStatusCard(
                symbolName: "exclamationmark.triangle.fill",
                title: "We couldn't load the hosted menu yet",
                message: "Your POS connection is saved, but the customer preview is not ready yet. You can continue and revisit it once the menu finishes syncing.",
                tint: SettroTheme.ColorPalette.destructive
            )
        } else if normalizedMenuStatus == "completed", let previewURL {
            HostedMenuPreviewCard(url: previewURL)
        } else if isRecoveringHostedMenuSlug {
            MenuPreviewStatusCard(
                symbolName: "sparkles.rectangle.stack.fill",
                title: "Preparing your hosted menu",
                message: "We're finalizing the customer-facing menu link so the preview can load.",
                tint: SettroTheme.ColorPalette.accent
            )
        } else if let slugRecoveryError, shouldRecoverHostedMenuSlug {
            MenuPreviewStatusCard(
                symbolName: "exclamationmark.triangle.fill",
                title: "We couldn't prepare the hosted menu yet",
                message: slugRecoveryError,
                tint: SettroTheme.ColorPalette.destructive,
                actionTitle: "Try Again",
                action: retryHostedMenuSlugRecovery
            )
        } else if normalizedMenuStatus == "pending" || normalizedMenuStatus == "in_progress" {
            MenuPreviewStatusCard(
                symbolName: "arrow.trianglehead.2.clockwise.circle.fill",
                title: "Importing your menu",
                message: "We're pulling your items in from your POS now. You can continue while this finishes.",
                tint: SettroTheme.ColorPalette.accent
            )
        } else if shouldRecoverHostedMenuSlug {
            MenuPreviewStatusCard(
                symbolName: "sparkles.rectangle.stack.fill",
                title: "Preparing your hosted menu",
                message: "We're finalizing the customer-facing menu link so the preview can load.",
                tint: SettroTheme.ColorPalette.accent
            )
        } else {
            MenuPreviewStatusCard(
                symbolName: "sparkles.rectangle.stack.fill",
                title: "Preparing your hosted menu",
                message: "We're finalizing the customer-facing menu link so the preview can load.",
                tint: SettroTheme.ColorPalette.accent
            )
        }
    }

    private func acknowledge() {
        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.updateOnboardingActivation(
                    ActivationDraft(menuPreviewAcknowledged: true)
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func retryHostedMenuSlugRecovery() {
        Task {
            hasAttemptedHostedMenuSlugRecovery = true
            await recoverHostedMenuSlug()
        }
    }

    private func recoverHostedMenuSlug() async {
        guard shouldRecoverHostedMenuSlug else {
            slugRecoveryError = nil
            return
        }

        slugRecoveryError = nil
        isRecoveringHostedMenuSlug = true
        defer { isRecoveringHostedMenuSlug = false }

        do {
            try await appModel.ensureHostedMenuPreviewSlug()
            slugRecoveryError = nil
        } catch {
            slugRecoveryError = error.localizedDescription
        }
    }
}

private struct MenuPreviewStatusCard: View {
    let symbolName: String
    let title: String
    let message: String
    var tint: Color = SettroTheme.ColorPalette.accent
    var actionTitle: String? = nil
    var action: (() -> Void)? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.lg) {
            Image(systemName: symbolName)
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(tint)

            VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
                Text(title)
                    .font(SettroTheme.Typography.bodyMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                Text(message)
                    .font(SettroTheme.Typography.body)
                    .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
            }

            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .font(SettroTheme.Typography.captionMedium)
                    .foregroundStyle(SettroTheme.ColorPalette.background)
                    .padding(.horizontal, SettroTheme.Spacing.lg)
                    .padding(.vertical, SettroTheme.Spacing.sm)
                    .background(tint)
                    .clipShape(Capsule())
                    .accessibilityIdentifier("onboarding.menuPreview.retry")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(SettroTheme.Spacing.xl)
        .background(SettroTheme.ColorPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous)
                .strokeBorder(SettroTheme.ColorPalette.separator, lineWidth: 1)
        )
        .shadow(
            color: SettroTheme.Shadows.cardColor,
            radius: SettroTheme.Shadows.cardRadius,
            y: SettroTheme.Shadows.cardY
        )
    }
}

private struct HostedMenuPreviewCard: View {
    let url: URL
    @State private var loadState: HostedMenuPreviewLoadState = .loading

    private var shouldHideWebView: Bool {
        if case .failed = loadState {
            return true
        }
        return false
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: SettroTheme.Spacing.md) {
                VStack(alignment: .leading, spacing: SettroTheme.Spacing.xs) {
                    Text("Customer View")
                        .settroLabel()

                    Text("This is the hosted menu your guests will open.")
                        .font(SettroTheme.Typography.body)
                        .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                }

                Spacer(minLength: SettroTheme.Spacing.md)

                Link(destination: url) {
                    HStack(spacing: 6) {
                        Text("Open Full Page")
                            .font(SettroTheme.Typography.captionMedium)
                        Image(systemName: "arrow.up.right.square.fill")
                            .font(.system(size: 14, weight: .semibold))
                    }
                    .foregroundStyle(SettroTheme.ColorPalette.accent)
                }
                .accessibilityIdentifier("onboarding.menuPreview.openExternal")
            }
            .padding(SettroTheme.Spacing.xl)

            Rectangle()
                .fill(SettroTheme.ColorPalette.separator)
                .frame(height: 1)

            ZStack {
                SettroTheme.ColorPalette.background.opacity(0.45)

                HostedMenuPreviewWebView(
                    url: url,
                    onLoadStateChange: { state in
                        loadState = state
                    }
                )
                .opacity(shouldHideWebView ? 0 : 1)

                switch loadState {
                case .loading:
                    ProgressView()
                        .tint(SettroTheme.ColorPalette.accent)
                case .loaded:
                    EmptyView()
                case .failed:
                    MenuPreviewWebViewFallback(
                        title: "Preview unavailable in app",
                        message: "Open the hosted menu in full screen to review it."
                    )
                    .padding(SettroTheme.Spacing.xl)
                }
            }
            .frame(height: 480)
            .clipped()
        }
        .background(SettroTheme.ColorPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SettroTheme.Radii.card, style: .continuous)
                .strokeBorder(SettroTheme.ColorPalette.separator, lineWidth: 1)
        )
        .shadow(
            color: SettroTheme.Shadows.heroColor,
            radius: SettroTheme.Shadows.heroRadius,
            y: SettroTheme.Shadows.heroY
        )
        .accessibilityIdentifier("onboarding.menuPreview.card")
    }
}

private struct MenuPreviewWebViewFallback: View {
    let title: String
    let message: String

    var body: some View {
        VStack(alignment: .leading, spacing: SettroTheme.Spacing.sm) {
            Image(systemName: "globe")
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(SettroTheme.ColorPalette.accent)

            Text(title)
                .font(SettroTheme.Typography.bodyMedium)
                .foregroundStyle(SettroTheme.ColorPalette.primaryText)

            Text(message)
                .font(SettroTheme.Typography.body)
                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private enum HostedMenuPreviewLoadState: Equatable {
    case loading
    case loaded
    case failed(String)
}

private struct HostedMenuPreviewWebView: UIViewRepresentable {
    let url: URL
    let onLoadStateChange: (HostedMenuPreviewLoadState) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onLoadStateChange: onLoadStateChange)
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        guard webView.url != url else { return }
        onLoadStateChange(.loading)
        webView.load(URLRequest(url: url))
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        private let onLoadStateChange: (HostedMenuPreviewLoadState) -> Void

        init(onLoadStateChange: @escaping (HostedMenuPreviewLoadState) -> Void) {
            self.onLoadStateChange = onLoadStateChange
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            onLoadStateChange(.loading)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            onLoadStateChange(.loaded)
        }

        func webView(
            _ webView: WKWebView,
            didFail navigation: WKNavigation!,
            withError error: Error
        ) {
            onLoadStateChange(.failed(error.localizedDescription))
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            onLoadStateChange(.failed(error.localizedDescription))
        }
    }
}


// MARK: - Step 7: Verification — Business

struct VerificationBusinessView: View {
    @Environment(AppModel.self) private var appModel
    @State private var legalName = ""
    @State private var dbaName = ""
    @State private var ein = ""
    @State private var businessType = ""
    @State private var isBusinessTypeDropdownExpanded = false
    @State private var isSaving = false
    @State private var error: String?
    @State private var didAppear = false

    private var verificationBusinessTypeDisplayLabel: String? {
        verificationBusinessTypeLabel(for: businessType)
    }

    var body: some View {
        OnboardingInputScrollView {
            VStack(spacing: 0) {
                OnboardingStepHeader(
                    step: 7,
                    title: "Business Details",
                    subtitle: "Legal information for payment processing."
                )
                .settroAppear(didAppear)

                VStack(spacing: SettroTheme.Spacing.xl) {
                    SettroInputField("LEGAL BUSINESS NAME", text: $legalName, placeholder: "Acme Foods LLC")
                        .settroAppear(didAppear, delay: 0.03)
                    SettroInputField("DBA NAME", text: $dbaName, placeholder: "Acme Diner")
                        .settroAppear(didAppear, delay: 0.06)
                    VerificationBusinessEINField(text: $ein)
                        .settroAppear(didAppear, delay: 0.09)
                    OnboardingDropdownField(
                        label: "BUSINESS TYPE",
                        placeholder: "Select your business type",
                        selectionLabel: verificationBusinessTypeDisplayLabel,
                        options: verificationBusinessTypeOptions,
                        selection: $businessType,
                        isExpanded: $isBusinessTypeDropdownExpanded
                    )
                        .settroAppear(didAppear, delay: 0.12)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.14)
                }

                OnboardingContinueButton(
                    isLoading: isSaving,
                    isDisabled: legalName.isEmpty || dbaName.isEmpty || ein.isEmpty || businessType.isEmpty,
                    action: save
                )
                    .settroAppear(didAppear, delay: 0.16)
            }
            .padding(.bottom, SettroTheme.Spacing.hero)
        }
        .settroScreen(glow: true)
        .navigationTitle("Verification")
        .onAppear {
            let v = appModel.accountState?.onboarding.verification
            legalName = v?.legalBusinessName ?? ""
            dbaName = v?.dbaName ?? ""
            ein = formatVerificationBusinessEIN(v?.ein ?? "")
            businessType = v?.businessType ?? ""
            isBusinessTypeDropdownExpanded = false
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .accessibilityIdentifier("onboarding.verificationBusiness")
    }

    private func save() {
        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.updateOnboardingVerification(
                    VerificationDraft(
                        legalBusinessName: legalName,
                        dbaName: dbaName.isEmpty ? nil : dbaName,
                        ein: ein.isEmpty ? nil : ein,
                        businessType: businessType.isEmpty ? nil : businessType
                    )
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - Step 8: Verification — Representative

struct VerificationRepresentativeView: View {
    @Environment(AppModel.self) private var appModel
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var email = ""
    @State private var phone = ""
    @State private var jobPosition = ""
    @State private var isJobTitleDropdownExpanded = false
    @State private var isSaving = false
    @State private var error: String?
    @State private var didAppear = false

    private var verificationRepresentativeJobTitleDisplayLabel: String? {
        verificationRepresentativeJobPositionLabel(for: jobPosition)
    }

    private var selectedRepresentativeJobTitle: String? {
        verificationRepresentativeJobPositionLabel(for: jobPosition)
    }

    var body: some View {
        OnboardingInputScrollView {
            VStack(spacing: 0) {
                OnboardingStepHeader(
                    step: 7,
                    title: "Representative",
                    subtitle: "The authorized person for this account."
                )
                .settroAppear(didAppear)

                VStack(spacing: SettroTheme.Spacing.xl) {
                    HStack(spacing: SettroTheme.Spacing.md) {
                        SettroInputField("FIRST NAME", text: $firstName, placeholder: "Jane")
                            .settroAppear(didAppear, delay: 0.03)
                        SettroInputField("LAST NAME", text: $lastName, placeholder: "Doe")
                            .settroAppear(didAppear, delay: 0.05)
                    }
                    SettroInputField("EMAIL", text: $email, placeholder: "jane@restaurant.com")
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .settroAppear(didAppear, delay: 0.07)
                    VerificationRepresentativePhoneField(text: $phone)
                        .settroAppear(didAppear, delay: 0.09)
                    OnboardingDropdownField(
                        label: "JOB TITLE",
                        placeholder: "Select your job title",
                        selectionLabel: verificationRepresentativeJobTitleDisplayLabel,
                        options: verificationRepresentativeJobPositionOptions,
                        selection: $jobPosition,
                        isExpanded: $isJobTitleDropdownExpanded
                    )
                        .settroAppear(didAppear, delay: 0.11)
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.13)
                }

                OnboardingContinueButton(
                    isLoading: isSaving,
                    isDisabled: firstName.isEmpty || lastName.isEmpty || email.isEmpty || phone.isEmpty || jobPosition.isEmpty,
                    action: save
                )
                .settroAppear(didAppear, delay: 0.15)
            }
            .padding(.bottom, SettroTheme.Spacing.hero)
        }
        .settroScreen(glow: true)
        .navigationTitle("Verification")
        .onAppear {
            let v = appModel.accountState?.onboarding.verification
            firstName = v?.repFirstName ?? ""
            lastName = v?.repLastName ?? ""
            email = v?.repEmail ?? ""
            phone = formatVerificationRepresentativePhone(v?.repPhone ?? "")
            jobPosition = verificationRepresentativeJobPositionValue(
                repJobTitle: v?.repJobTitle,
                repJobPosition: v?.repJobPosition
            )
            isJobTitleDropdownExpanded = false
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .accessibilityIdentifier("onboarding.verificationRep")
    }

    private func save() {
        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.updateOnboardingVerification(
                    VerificationDraft(
                        repFirstName: firstName,
                        repLastName: lastName,
                        repEmail: email.isEmpty ? nil : email,
                        repPhone: phone.isEmpty ? nil : phone,
                        repJobTitle: selectedRepresentativeJobTitle,
                        repJobPosition: jobPosition.isEmpty ? nil : jobPosition
                    )
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - Step 9: Verification — Address

struct VerificationAddressView: View {
    @Environment(AppModel.self) private var appModel
    @State private var street = ""
    @State private var street2 = ""
    @State private var city = ""
    @State private var state = ""
    @State private var zipCode = ""
    @State private var isSaving = false
    @State private var error: String?
    @State private var didAppear = false

    var body: some View {
        OnboardingInputScrollView {
            VStack(spacing: 0) {
                OnboardingStepHeader(
                    step: 7,
                    title: "Business Address",
                    subtitle: "Where your restaurant operates."
                )
                .settroAppear(didAppear)

                VStack(spacing: SettroTheme.Spacing.xl) {
                    SettroInputField("STREET ADDRESS", text: $street, placeholder: "123 Main St")
                        .settroAppear(didAppear, delay: 0.03)
                    SettroInputField("APT / SUITE", text: $street2, placeholder: "Optional")
                        .settroAppear(didAppear, delay: 0.05)
                    SettroInputField("CITY", text: $city, placeholder: "New York")
                        .settroAppear(didAppear, delay: 0.07)
                    HStack(spacing: SettroTheme.Spacing.md) {
                        SettroInputField("STATE", text: $state, placeholder: "NY")
                            .settroAppear(didAppear, delay: 0.09)
                        SettroInputField("ZIP", text: $zipCode, placeholder: "10001")
                            .keyboardType(.numberPad)
                            .settroAppear(didAppear, delay: 0.11)
                    }
                }
                .padding(.horizontal, SettroTheme.Spacing.lg)

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.top, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear, delay: 0.13)
                }

                OnboardingContinueButton(
                    isLoading: isSaving,
                    isDisabled: street.isEmpty || city.isEmpty || state.isEmpty || zipCode.isEmpty,
                    action: save
                )
                .settroAppear(didAppear, delay: 0.15)
            }
            .padding(.bottom, SettroTheme.Spacing.hero)
        }
        .settroScreen(glow: true)
        .navigationTitle("Verification")
        .onAppear {
            let v = appModel.accountState?.onboarding.verification
            street = v?.streetAddress ?? ""
            street2 = v?.streetAddress2 ?? ""
            city = v?.city ?? ""
            state = v?.state ?? ""
            zipCode = v?.zipCode ?? ""
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
        }
        .accessibilityIdentifier("onboarding.verificationAddress")
    }

    private func save() {
        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.updateOnboardingVerification(
                    VerificationDraft(
                        streetAddress: street,
                        streetAddress2: street2.isEmpty ? nil : street2,
                        city: city,
                        state: state,
                        zipCode: zipCode
                    )
                )
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}


// MARK: - Finish Setup

struct FinishSetupView: View {
    @Environment(AppModel.self) private var appModel
    @State private var isSaving = false
    @State private var error: String?
    @State private var didAppear = false
    @State private var checkScale = false

    var body: some View {
        ZStack {
            SettroTheme.ColorPalette.background.ignoresSafeArea()
            SettroTheme.Gradients.ambientGlow.ignoresSafeArea()

            VStack(spacing: 0) {
                Spacer()

                VStack(spacing: SettroTheme.Spacing.xxl) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 56, weight: .light))
                        .foregroundStyle(SettroTheme.ColorPalette.success)
                        .scaleEffect(checkScale ? 1 : 0.5)
                        .opacity(checkScale ? 1 : 0)
                        .animation(SettroTheme.Motion.interactive, value: checkScale)

                    VStack(spacing: SettroTheme.Spacing.md) {
                        Text("You're All Set")
                            .font(SettroTheme.Typography.largeTitle)
                            .settroHeadline()
                            .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                        Text("Your restaurant is ready to start\ncreating with Settro Studio.")
                            .font(SettroTheme.Typography.body)
                            .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                            .multilineTextAlignment(.center)
                            .lineSpacing(3)
                    }
                }
                .settroAppear(didAppear)

                Spacer()

                if let error {
                    SettroErrorBanner(message: error)
                        .padding(.horizontal, SettroTheme.Spacing.lg)
                        .padding(.bottom, SettroTheme.Spacing.lg)
                        .settroAppear(didAppear)
                }

                Button(action: finish) {
                    HStack(spacing: SettroTheme.Spacing.sm) {
                        if isSaving {
                            ProgressView()
                                .tint(SettroTheme.ColorPalette.background)
                        }
                        Text(isSaving ? "Launching Studio" : "Open Studio")
                    }
                }
                .buttonStyle(SettroButton(variant: .primary))
                .disabled(isSaving)
                .padding(.horizontal, SettroTheme.Spacing.lg)
                .padding(.bottom, SettroTheme.Spacing.section)
                .settroAppear(didAppear, delay: 0.1)
            }
        }
        .navigationBarHidden(true)
        .onAppear {
            withAnimation(SettroTheme.Motion.appear) { didAppear = true }
            checkScale = true
        }
        .accessibilityIdentifier("onboarding.finish")
    }

    private func finish() {
        isSaving = true
        error = nil
        Task {
            defer { isSaving = false }
            do {
                try await appModel.completeOnboardingSetup()
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - Shared Onboarding Components

struct OnboardingStepHeader: View {
    let step: Int
    let title: String
    let subtitle: String

    var body: some View {
        VStack(spacing: SettroTheme.Spacing.md) {
            Text("STEP \(step)")
                .settroLabel()

            Text(title)
                .font(SettroTheme.Typography.largeTitle)
                .settroHeadline()
                .foregroundStyle(SettroTheme.ColorPalette.primaryText)
                .multilineTextAlignment(.center)

            Text(subtitle)
                .font(SettroTheme.Typography.body)
                .foregroundStyle(SettroTheme.ColorPalette.secondaryText)
                .multilineTextAlignment(.center)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, SettroTheme.Spacing.xxl)
        .padding(.top, SettroTheme.Spacing.section)
        .padding(.bottom, SettroTheme.Spacing.section)
    }
}

struct OnboardingContinueButton: View {
    let isLoading: Bool
    let isDisabled: Bool
    let topPadding: CGFloat
    let action: () -> Void

    init(
        isLoading: Bool,
        isDisabled: Bool,
        topPadding: CGFloat = SettroTheme.Spacing.section,
        action: @escaping () -> Void
    ) {
        self.isLoading = isLoading
        self.isDisabled = isDisabled
        self.topPadding = topPadding
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: SettroTheme.Spacing.sm) {
                if isLoading {
                    ProgressView()
                        .tint(SettroTheme.ColorPalette.background)
                }
                Text(isLoading ? "Saving" : "Continue")
            }
        }
        .buttonStyle(SettroButton(variant: .primary))
        .disabled(isDisabled || isLoading)
        .padding(.horizontal, SettroTheme.Spacing.lg)
        .padding(.top, topPadding)
    }
}

struct OnboardingSkipButton: View {
    let action: () -> Void
    let topPadding: CGFloat

    init(
        action: @escaping () -> Void,
        topPadding: CGFloat = SettroTheme.Spacing.lg
    ) {
        self.action = action
        self.topPadding = topPadding
    }

    var body: some View {
        Button("Skip for now", action: action)
            .font(SettroTheme.Typography.captionMedium)
            .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
            .padding(.top, topPadding)
    }
}
