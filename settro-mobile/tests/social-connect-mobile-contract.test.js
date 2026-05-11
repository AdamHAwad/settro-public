import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKSPACE_ROOT = path.resolve(MOBILE_ROOT, "..");
const mobilePath = (...segments) => path.join(MOBILE_ROOT, ...segments);
const workspacePath = (...segments) => path.join(WORKSPACE_ROOT, ...segments);

test("mobile social connect uses a dedicated social callback path instead of the generic auth-sheet authenticator", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "App", "AppModel.swift"),
    "utf-8"
  );

  const connectSocialMatch = source.match(
    /func connectSocial\(channel: SocialChannel, projectID: String\? = nil\) async throws \{([\s\S]*?)\n    \}\n\n    func fetchPendingFacebookPages/
  );

  assert.ok(connectSocialMatch, "Expected to find AppModel.connectSocial.");
  const body = connectSocialMatch[1];

  assert.ok(
    body.includes("socialCallbackAuthenticator.authenticate"),
    "Step 4 should use a dedicated social callback authenticator."
  );
  assert.ok(
    !body.includes("callbackAuthenticator.authenticate"),
    "Step 4 should not reuse the generic ASWebAuthenticationSession authenticator."
  );
});

test("mobile Step 4 requires one connected social account before Continue becomes available", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "Features", "OnboardingViews.swift"),
    "utf-8"
  );

  const start = source.indexOf("struct SocialConnectView: View {");
  const end = source.indexOf("// MARK: - Step 5: Operations / Identity / POS");

  assert.notEqual(start, -1, "Expected to find SocialConnectView.");
  assert.notEqual(end, -1, "Expected to find the Step 5 marker after SocialConnectView.");

  const body = source.slice(start, end);

  assert.match(
    source,
    /func onboardingHasRequiredSocialConnection\(_ socialConnections: SocialConnections\) -> Bool \{\s*socialConnections\.connectedChannelIDs\.count >= 1\s*\}/,
    "Step 4 should centralize the one-connected-account requirement in a dedicated helper."
  );
  assert.match(
    body,
    /private var hasRequiredSocialConnection: Bool \{\s*onboardingHasRequiredSocialConnection\(appModel\.socialConnections\)\s*\}/,
    "Step 4 should derive Continue availability from the dedicated one-connected-account helper."
  );
  assert.match(
    body,
    /OnboardingContinueButton\([\s\S]*isDisabled: !hasRequiredSocialConnection,/,
    "Step 4 should disable Continue until one connected social account exists."
  );
  assert.ok(
    !body.includes("OnboardingSkipButton"),
    "Step 4 should not expose a skip bypass when one social connection is required."
  );
});

test("mobile Step 4 completion preserves connected socials across one stale account refresh and advances locally", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "App", "AppModel.swift"),
    "utf-8"
  );

  assert.match(
    source,
    /let preservedChannelConnections = accountState\?\.channelConnections \?\? socialConnections/,
    "Step 4 completion should preserve the locally known social connections before refreshing account state."
  );
  assert.match(
    source,
    /mergingOnboardingActivationResult\([\s\S]*preservedChannelConnections: preservedChannelConnections[\s\S]*\)/,
    "Step 4 activation merging should receive the preserved local social connections."
  );
  assert.match(
    source,
    /private func mergedOnboardingActivationChannelConnections\([\s\S]*guard activationUpdates\.publishStatus == "completed" else \{\s*return incoming\s*\}[\s\S]*instagram: mergedOnboardingActivationConnection\([\s\S]*facebook: mergedOnboardingActivationConnection\(/,
    "Only the completed Step 4 path should preserve newly connected socials through a stale refresh."
  );
  assert.match(
    source,
    /private func mergedOnboardingActivationCurrentStep\([\s\S]*guard currentStep < 5,\s*activationUpdates\.publishStatus == "completed",\s*socialConnections\.connectedChannelIDs\.count >= 1 else \{\s*return currentStep\s*\}[\s\S]*return 5/,
    "A successful Step 4 completion should locally advance to Step 5 when one connected social account exists."
  );
});

test("mobile Facebook connect does not request ATT before native login", async () => {
  const appModelSource = await fs.readFile(
    mobilePath("SettroStudioMobile", "App", "AppModel.swift"),
    "utf-8"
  );

  const connectSocialMatch = appModelSource.match(
    /func connectSocial\(channel: SocialChannel, projectID: String\? = nil\) async throws \{([\s\S]*?)\n    \}\n\n    func fetchPendingFacebookPages/
  );

  assert.ok(connectSocialMatch, "Expected to find AppModel.connectSocial.");
  const body = connectSocialMatch[1];

  assert.ok(
    !body.includes("ensureFacebookTrackingAuthorization"),
    "Facebook connect should not block native login on a separate ATT gate in AppModel.connectSocial."
  );
});

test("mobile Facebook connect uses the Meta iOS SDK entrypoint and backend native completion route", async () => {
  const appModelSource = await fs.readFile(
    mobilePath("SettroStudioMobile", "App", "AppModel.swift"),
    "utf-8"
  );
  const apiClientSource = await fs.readFile(
    mobilePath("SettroStudioMobile", "Services", "SettroAPIClient.swift"),
    "utf-8"
  );

  const connectSocialMatch = appModelSource.match(
    /func connectSocial\(channel: SocialChannel, projectID: String\? = nil\) async throws \{([\s\S]*?)\n    \}\n\n    func fetchPendingFacebookPages/
  );

  assert.ok(connectSocialMatch, "Expected to find AppModel.connectSocial.");
  const body = connectSocialMatch[1];
  const facebookBranchMatch = body.match(
    /if channel == \.facebook \{([\s\S]*?)\n        \}/
  );

  assert.ok(
    facebookBranchMatch,
    "Facebook connect should keep a dedicated native SDK branch on iPhone."
  );
  assert.ok(
    facebookBranchMatch[1].includes("facebookAuthenticator.authenticate"),
    "Facebook connect should invoke the Meta iOS SDK authenticator."
  );
  assert.ok(
    facebookBranchMatch[1].includes("completeNativeFacebookConnection"),
    "Facebook connect should finish through the dedicated backend native completion route."
  );
  assert.ok(
    apiClientSource.includes("/api/social/facebook/native/complete"),
    "The mobile API client should retain the backend native Facebook completion endpoint."
  );
});

test("mobile native Facebook permission set includes business_management for Page management", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "Services", "WorkOSAuthenticator.swift"),
    "utf-8"
  );

  assert.match(
    source,
    /private static let requestedPermissions = \[[\s\S]*"business_management"[\s\S]*\]/,
    "The Meta iOS SDK permission request should include business_management alongside the Page permissions."
  );
});

test("mobile Settings surfaces Facebook connect failures instead of swallowing them", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "Features", "SecondaryViews.swift"),
    "utf-8"
  );

  const settingsSocialSectionMatch = source.match(
    /private struct SocialSection: View \{([\s\S]*?)\n\}\n\nprivate struct QuotaSection/
  );
  assert.ok(settingsSocialSectionMatch, "Expected to find the Settings social section.");
  const settingsSocialSection = settingsSocialSectionMatch[1];

  assert.ok(
    settingsSocialSection.includes("@State private var error: String?"),
    "Settings should store a visible social-connect error state."
  );
  assert.ok(
    settingsSocialSection.includes("SettroErrorBanner(message: error)"),
    "Settings should render a visible banner when social connect fails."
  );
  assert.ok(
    settingsSocialSection.includes("socialConnectErrorMessage(for: error, channel: channel)"),
    "Settings should map social connect failures into the explicit user-facing Facebook error copy."
  );
  assert.ok(
    !settingsSocialSection.includes("try? await appModel.connectSocial(channel: channel)"),
    "Settings should not silently swallow connect failures."
  );
});

test("mobile publish review surfaces Facebook connect failures instead of swallowing them", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "Features", "ReviewPublishViews.swift"),
    "utf-8"
  );

  const publishDestinationsMatch = source.match(
    /struct PublishDestinationsView: View \{([\s\S]*?)\n\}\n\nprivate struct ChannelToggleRow/
  );
  assert.ok(publishDestinationsMatch, "Expected to find PublishDestinationsView.");
  const publishDestinations = publishDestinationsMatch[1];

  assert.ok(
    publishDestinations.includes("SettroErrorBanner(message: error)"),
    "Publish review should reuse its visible error banner for social connect failures."
  );
  assert.ok(
    publishDestinations.includes("socialConnectErrorMessage(for: error, channel: channel)"),
    "Publish review should map social connect failures into the explicit user-facing Facebook error copy."
  );
  assert.ok(
    !publishDestinations.includes("try? await appModel.connectSocial(channel: channel, projectID: projectID)"),
    "Publish review should not silently swallow connect failures."
  );
});

test("the app entrypoint forwards custom-scheme social callbacks back into the app model", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "App", "SettroStudioMobileApp.swift"),
    "utf-8"
  );

  assert.ok(
    source.includes(".onOpenURL"),
    "The app should bridge social callback URLs from Safari back into the model."
  );
});

test("the app entrypoint wires the Meta SDK app delegate for native Facebook login", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "App", "SettroStudioMobileApp.swift"),
    "utf-8"
  );

  assert.ok(
    source.includes("UIApplicationDelegateAdaptor"),
    "The app should install a UIApplicationDelegate bridge for the Meta iOS SDK."
  );
});

test("the app entrypoint forwards Facebook SDK callback URLs into the Meta application delegate", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "App", "SettroStudioMobileApp.swift"),
    "utf-8"
  );

  assert.match(
    source,
    /\.onOpenURL\s*\{\s*url\s+in[\s\S]*facebookApplicationDelegate\.handle\(url\)[\s\S]*appModel\.handleIncomingURL\(url\)/,
    "The SwiftUI app entrypoint should forward incoming Facebook callback URLs into ApplicationDelegate before the app model, which is the SceneDelegate-equivalent hook Meta documents for login app-switch returns."
  );
});

test("the iOS app bundle exposes the Meta SDK configuration keys and URL schemes", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile", "Resources", "Info.plist"),
    "utf-8"
  );

  assert.ok(
    source.includes("<key>FacebookAppID</key>"),
    "Info.plist should expose the Facebook app id for the Meta iOS SDK."
  );
  assert.ok(
    source.includes("<key>FacebookClientToken</key>"),
    "Info.plist should expose the Facebook client token for the Meta iOS SDK."
  );
  assert.ok(
    source.includes("fb$(FACEBOOK_APP_ID)"),
    "Info.plist should register the fb<APP_ID> URL scheme for Meta app-switch."
  );
  assert.ok(
    source.includes("<string>fbapi</string>") && source.includes("<string>fbauth2</string>"),
    "Info.plist should allow Facebook app-switch scheme checks."
  );
  assert.ok(
    source.includes("<key>NSUserTrackingUsageDescription</key>"),
    "Info.plist must declare NSUserTrackingUsageDescription before requesting ATT for Facebook native login."
  );
});

test("the iOS app target provides concrete Facebook native SDK build settings", async () => {
  const source = await fs.readFile(
    mobilePath("SettroStudioMobile.xcodeproj", "project.pbxproj"),
    "utf-8"
  );

  const appTargetDebugBlock = source.match(
    /A80000000000000000000003 \/\* Debug \*\/ = \{[\s\S]*?buildSettings = \{([\s\S]*?)\n\t\t\t\};\n\t\t\tname = Debug;/
  );
  const appTargetReleaseBlock = source.match(
    /A80000000000000000000004 \/\* Release \*\/ = \{[\s\S]*?buildSettings = \{([\s\S]*?)\n\t\t\t\};\n\t\t\tname = Release;/
  );

  assert.ok(appTargetDebugBlock, "Expected to find the app target Debug build settings.");
  assert.ok(appTargetReleaseBlock, "Expected to find the app target Release build settings.");

  for (const block of [appTargetDebugBlock[1], appTargetReleaseBlock[1]]) {
    const appIDMatch = block.match(/FACEBOOK_APP_ID = (?:"([^"]*)"|([^;]+));/);
    const clientTokenMatch = block.match(/FACEBOOK_CLIENT_TOKEN = (?:"([^"]*)"|([^;]+));/);
    const appID = (appIDMatch?.[1] ?? appIDMatch?.[2] ?? "").trim();
    const clientToken = (clientTokenMatch?.[1] ?? clientTokenMatch?.[2] ?? "").trim();

    assert.ok(appIDMatch, "Expected a FACEBOOK_APP_ID build setting.");
    assert.ok(clientTokenMatch, "Expected a FACEBOOK_CLIENT_TOKEN build setting.");
    assert.notEqual(
      appID,
      "",
      "FACEBOOK_APP_ID must be configured for native Facebook login."
    );
    assert.notEqual(
      clientToken,
      "",
      "FACEBOOK_CLIENT_TOKEN must be configured for native Facebook login."
    );
  }
});

test("web Facebook connect preserves the existing Login for Business browser route", async () => {
  const source = await fs.readFile(
    workspacePath(
      "settro-app",
      "web",
      "src",
      "app",
      "api",
      "social",
      "facebook",
      "connect",
      "route.ts"
    ),
    "utf-8"
  );

  assert.ok(
    source.includes("FACEBOOK_LOGIN_CONFIG_ID"),
    "Web Facebook connect should keep using the existing Login for Business config_id path."
  );
  assert.ok(
    source.includes("https://www.facebook.com/v19.0/dialog/oauth"),
    "Web Facebook connect should still build the existing Facebook browser dialog URL."
  );
});
