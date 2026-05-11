const test = require("node:test");
const assert = require("node:assert/strict");

test("native mobile auth signup encodes signup state and requests WorkOS sign-up screen", async () => {
  const {
    buildNativeAuthorizationUrl,
    extractMobileAuthError,
    parseNativeWorkOSState,
  } = await import("./auth/mobile-native-auth.mjs");

  let capturedOptions = null;
  const url = buildNativeAuthorizationUrl({
    workos: {
      userManagement: {
        getAuthorizationUrl(options) {
          capturedOptions = options;
          return "https://workos.example.com/authorize";
        },
      },
    },
    codeChallenge: "pkce-challenge",
    state: "transaction-state",
    callbackTarget: "settrostudio://auth",
    mode: "signup",
    restaurantName: "Harbor Hearth",
    referralCode: "chef42",
    traceId: "signup-trace-123",
  });

  assert.equal(url, "https://workos.example.com/authorize");
  assert.equal(capturedOptions.screenHint, "sign-up");

  const parsedState = parseNativeWorkOSState(capturedOptions.state);
  assert.deepEqual(parsedState, {
    transactionState: "transaction-state",
    callbackTarget: "settrostudio://auth",
    mode: "signup",
    restaurantName: "Harbor Hearth",
    referralCode: "CHEF42",
    traceId: "signup-trace-123",
  });

  const redirectError = extractMobileAuthError(
    {
      message: "NEXT_REDIRECT",
      digest:
        "NEXT_REDIRECT;replace;https://api.workos.com/user_management/authorize?...;307;",
    },
    "mobile_auth_token_failed",
    "Failed to finish native authentication."
  );

  assert.deepEqual(redirectError, {
    status: 500,
    code: "unexpected_next_redirect",
    message: "Native authentication encountered an unexpected browser redirect.",
  });
});

test("mobile account state resolves restaurant redirect targets from subscription and onboarding state", async () => {
  const { getMobileRedirectTarget } = await import("./mobile-account-state.mjs");

  assert.equal(getMobileRedirectTarget(null), "/register");
  assert.equal(
    getMobileRedirectTarget({
      id: "restaurant_1",
      subscription_status: "trial",
      onboarding_completed: false,
      install_source: null,
    }),
    "/subscribe"
  );
  assert.equal(
    getMobileRedirectTarget({
      id: "restaurant_1",
      subscription_status: "active",
      onboarding_completed: false,
      install_source: null,
    }),
    "/onboarding"
  );
  assert.equal(
    getMobileRedirectTarget({
      id: "restaurant_1",
      subscription_status: "active",
      onboarding_completed: true,
      install_source: null,
    }),
    "/dashboard"
  );
});

test("menu status snapshot treats empty completed menu scrapes as failures", async () => {
  const { buildMenuStatusSnapshot } = await import("./mobile-account-state.mjs");

  const snapshot = buildMenuStatusSnapshot({
    restaurant: {
      website_slug: "harbor-hearth",
      ordering_site_type: "square",
    },
    menuCache: {
      scrape_status: "completed",
      menu_data: { total_items: 0 },
      scrape_error: null,
      scrape_started_at: null,
      last_synced_at: null,
      item_count: 0,
      category_count: 0,
    },
  });

  assert.equal(snapshot.status, "failed");
  assert.equal(snapshot.websiteSlug, "harbor-hearth");
});

test("verification patch rejects malformed representative email", async () => {
  const { sanitizeVerificationPatch, MobileOnboardingValidationError } =
    await import("./mobile-onboarding-validation.mjs");

  assert.throws(
    () =>
      sanitizeVerificationPatch({
        repEmail: "bad-email",
      }),
    (error) =>
      error instanceof MobileOnboardingValidationError &&
      error.code === "invalid_rep_email"
  );
});

test("mobile billing return URL preserves callback target and billing status", async () => {
  const { buildMobileBillingReturnUrl } = await import("./mobile-billing-return.mjs");

  const redirectUrl = buildMobileBillingReturnUrl(
    "settrostudio://billing",
    "success"
  );

  assert.equal(redirectUrl, "settrostudio://billing?billing=success");
});
