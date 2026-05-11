import FacebookCore
import SwiftUI
import UIKit

@main
@MainActor
struct SettroStudioMobileApp: App {
    @UIApplicationDelegateAdaptor(SettroFacebookApplicationDelegate.self)
    private var facebookApplicationDelegate
    @State private var appModel: AppModel
    @State private var hapticsPlayer: SystemHapticsPlayer
    @Environment(\.scenePhase) private var scenePhase

    init() {
        let launchArguments = ProcessInfo.processInfo.arguments
        let usesMockStudioAPI = launchArguments.contains("-use-mock-studio-api")
        AppChrome.apply()
        let hapticsPlayer = SystemHapticsPlayer()

        let model: AppModel
        if usesMockStudioAPI {
            let mockCallbackAuthenticator = MockCallbackURLAuthenticator()
            model = AppModel(
                sessionStore: InMemorySessionStore(
                    session: NativeAuthSession(
                        accessToken: "mock-access-token",
                        refreshToken: "mock-refresh-token",
                        sessionId: "mock-session-id"
                    )
                ),
                callbackAuthenticator: mockCallbackAuthenticator,
                cloverPOSCallbackAuthenticator: mockCallbackAuthenticator,
                facebookAuthenticator: MockFacebookNativeAuthenticator(),
                socialCallbackAuthenticator: mockCallbackAuthenticator,
                haptics: hapticsPlayer,
                apiClientOverride: MockStudioAPI()
            )
        } else {
            model = AppModel(haptics: hapticsPlayer)
        }

        _hapticsPlayer = State(initialValue: hapticsPlayer)
        _appModel = State(initialValue: model)
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appModel)
                .environment(\.hapticsPlayer, hapticsPlayer)
                .task {
                    await appModel.bootstrapIfNeeded()
                }
                .onOpenURL { url in
                    _ = facebookApplicationDelegate.handle(url) || appModel.handleIncomingURL(url)
                }
                .onChange(of: scenePhase) { _, newValue in
                    switch newValue {
                    case .active:
                        Task {
                            await appModel.refreshAuthSessionIfNeeded()
                        }
                    case .inactive, .background:
                        appModel.persistAppStateIfNeeded()
                    @unknown default:
                        appModel.persistAppStateIfNeeded()
                    }
                }
                .preferredColorScheme(.dark)
        }
    }
}

private final class SettroFacebookApplicationDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        guard Self.isFacebookNativeConfigured else {
            return true
        }

        return ApplicationDelegate.shared.application(
            application,
            didFinishLaunchingWithOptions: launchOptions
        )
    }

    func application(
        _ application: UIApplication,
        open url: URL,
        options: [UIApplication.OpenURLOptionsKey: Any] = [:]
    ) -> Bool {
        handle(url, application: application, options: options)
    }

    @discardableResult
    func handle(
        _ url: URL,
        application: UIApplication = .shared,
        options: [UIApplication.OpenURLOptionsKey: Any] = [:]
    ) -> Bool {
        guard Self.isFacebookNativeConfigured else {
            return false
        }

        return ApplicationDelegate.shared.application(
            application,
            open: url,
            options: options
        )
    }

    private static var isFacebookNativeConfigured: Bool {
        let appID = Bundle.main.object(forInfoDictionaryKey: "FacebookAppID") as? String
        let clientToken = Bundle.main.object(forInfoDictionaryKey: "FacebookClientToken") as? String

        return !(appID?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true)
            && !(clientToken?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true)
    }
}

@MainActor
private struct RootView: View {
    @Environment(AppModel.self) private var appModel

    var body: some View {
        ZStack {
            SettroTheme.ColorPalette.background.ignoresSafeArea()

            switch appModel.authState {
            case .launching:
                launchView
            case .signedOut:
                signedOutView
            case .signedIn:
                signedInView
            }
        }
        .tint(SettroTheme.ColorPalette.accent)
    }

    private var launchView: some View {
        ZStack {
            // Warm ambient glow during launch
            RadialGradient(
                colors: [
                    SettroTheme.ColorPalette.accent.opacity(0.04),
                    Color.clear
                ],
                center: UnitPoint(x: 0.5, y: 0.4),
                startRadius: 20,
                endRadius: 300
            )
            .ignoresSafeArea()

            VStack(spacing: SettroTheme.Spacing.xxl) {
                Image("SettroBrandMark")
                    .resizable()
                    .renderingMode(.original)
                    .scaledToFit()
                    .frame(width: 96, height: 96)

                Text("Settro - AI for Restaurants")
                    .font(SettroTheme.Typography.bodyMedium)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(SettroTheme.ColorPalette.primaryText)

                if appModel.isBootstrapping {
                    Text("LOADING")
                        .font(SettroTheme.Typography.small)
                        .tracking(SettroTheme.Tracking.ultraWide)
                        .foregroundStyle(SettroTheme.ColorPalette.tertiaryText)
                }
            }
        }
    }

    @ViewBuilder
    private var signedOutView: some View {
        // When signed out, show auth landing that allows sign in or sign up
        NavigationStack {
            AuthLandingView()
        }
    }

    @ViewBuilder
    private var signedInView: some View {
        // When signed in, route based on access state
        switch appModel.accessState {
        case .signedOut:
            // Should not happen, but handle gracefully
            NavigationStack {
                AuthLandingView()
            }
        case .subscriptionRequired:
            NavigationStack {
                SubscriptionPlanSelectionView()
            }
        case .onboardingRequired:
            OnboardingFlowView()
        case .studioReady:
            StudioShellView()
        }
    }
}

@MainActor
private enum AppChrome {
    static func apply() {
        UIWindow.appearance().backgroundColor = UIColor(SettroTheme.ColorPalette.background)

        let navigationBar = UINavigationBar.appearance()
        let navigationBarAppearance = makeNavigationBarAppearance()
        navigationBar.standardAppearance = navigationBarAppearance
        navigationBar.scrollEdgeAppearance = navigationBarAppearance
        navigationBar.compactAppearance = navigationBarAppearance
        if #available(iOS 15.0, *) {
            navigationBar.compactScrollEdgeAppearance = navigationBarAppearance
        }
        navigationBar.tintColor = UIColor(SettroTheme.ColorPalette.primaryText)
        navigationBar.prefersLargeTitles = false

        let tabBar = UITabBar.appearance()
        let tabBarAppearance = makeTabBarAppearance()
        tabBar.standardAppearance = tabBarAppearance
        tabBar.scrollEdgeAppearance = tabBarAppearance
        tabBar.tintColor = UIColor(SettroTheme.ColorPalette.accent)
        tabBar.unselectedItemTintColor = UIColor(SettroTheme.ColorPalette.secondaryText)
    }

    static func makeNavigationBarAppearance() -> UINavigationBarAppearance {
        let appearance = UINavigationBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = UIColor(SettroTheme.ColorPalette.background)
        appearance.shadowColor = UIColor(SettroTheme.ColorPalette.separator)
        appearance.titleTextAttributes = [
            .foregroundColor: UIColor(SettroTheme.ColorPalette.primaryText),
        ]
        appearance.largeTitleTextAttributes = [
            .foregroundColor: UIColor(SettroTheme.ColorPalette.primaryText),
        ]

        let buttonAppearance = UIBarButtonItemAppearance(style: .plain)
        buttonAppearance.normal.titleTextAttributes = [
            .foregroundColor: UIColor(SettroTheme.ColorPalette.primaryText),
        ]
        buttonAppearance.highlighted.titleTextAttributes = [
            .foregroundColor: UIColor(SettroTheme.ColorPalette.primaryText),
        ]
        buttonAppearance.disabled.titleTextAttributes = [
            .foregroundColor: UIColor(SettroTheme.ColorPalette.secondaryText),
        ]

        appearance.buttonAppearance = buttonAppearance
        appearance.backButtonAppearance = buttonAppearance
        appearance.doneButtonAppearance = buttonAppearance
        return appearance
    }

    static func makeTabBarAppearance() -> UITabBarAppearance {
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = UIColor(SettroTheme.ColorPalette.surface)
        appearance.shadowColor = UIColor(SettroTheme.ColorPalette.separator)
        configure(itemAppearance: appearance.stackedLayoutAppearance)
        configure(itemAppearance: appearance.inlineLayoutAppearance)
        configure(itemAppearance: appearance.compactInlineLayoutAppearance)
        return appearance
    }

    static func configure(itemAppearance: UITabBarItemAppearance) {
        let normalAttributes: [NSAttributedString.Key: Any] = [
            .foregroundColor: UIColor(SettroTheme.ColorPalette.secondaryText),
        ]
        let selectedAttributes: [NSAttributedString.Key: Any] = [
            .foregroundColor: UIColor(SettroTheme.ColorPalette.accent),
        ]

        itemAppearance.normal.iconColor = UIColor(SettroTheme.ColorPalette.secondaryText)
        itemAppearance.normal.titleTextAttributes = normalAttributes
        itemAppearance.selected.iconColor = UIColor(SettroTheme.ColorPalette.accent)
        itemAppearance.selected.titleTextAttributes = selectedAttributes
    }
}
