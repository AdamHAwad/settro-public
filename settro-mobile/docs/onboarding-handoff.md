# Mobile Onboarding UI Handoff

This phase intentionally stopped at the non-UI foundation. Claude should build UI only.

## Native state Claude should use

- `AppAccessState` in `SettroStudioMobile/Models/StudioModels.swift`
  - `signedOut`
  - `subscriptionRequired`
  - `onboardingRequired`
  - `studioReady`
- `MobileAccountState`
- `AccountRouteTarget`
- `AuthIntent`
- `ActivationDraft`
- `OperationsDraft`
- `VerificationDraft`
- `MobileBillingPlan`
- `BillingResult`
- `PosConnectResult`

## App model entry points

Use `AppModel` in `SettroStudioMobile/App/AppModel.swift`.

- Auth:
  - `signIn()`
  - `signUp(restaurantName:referralCode:)`
- Bootstrap:
  - `bootstrap()`
  - `refreshAccountState()`
- Onboarding writes:
  - `updateOnboardingActivation(_:)`
  - `updateOnboardingOperations(_:)`
  - `updateOnboardingVerification(_:)`
- Billing:
  - `fetchBillingPlans()`
  - `startBillingCheckout(plan:)`
- POS:
  - `connectPOS(provider:flow:returnTo:)`

`AppModel` now fetches `/api/mobile/account-state` first and only loads the studio session when `accessState == .studioReady`.

## Service layer Claude should bind to

`SettroAPIClient` already exposes the needed non-UI routes:

- `startNativeAuthorization(...)`
- `exchangeNativeAuthorizationCode(...)`
- `fetchAccountState()`
- `updateOnboardingActivation(...)`
- `updateOnboardingOperations(...)`
- `updateOnboardingVerification(...)`
- `fetchBillingPlans()`
- `requestBillingCheckoutURL(...)`
- `requestPOSConnectURL(...)`

## Screens Claude should build

- `AuthLanding`
- `SignUpDetails`
- `SubscriptionPlanSelection`
- `WebsiteScan`
- `FoodPhotoSelection`
- `VideoGeneration`
- `SocialConnect`
- `OperationsIdentityPOS`
- `MenuPreview`
- `VerificationBusiness`
- `VerificationRepresentative`
- `VerificationAddress`
- `FinishSetup`

## Important constraints

- Do not add backend logic in SwiftUI views.
- Do not add a separate global deep-link router.
- Reuse the existing design language and `SettroTheme.swift`.
- Keep Instagram/Facebook, billing, and POS launches on the existing `ASWebAuthenticationSession` pattern.
- Google Place search UI must show the required Google attribution.
