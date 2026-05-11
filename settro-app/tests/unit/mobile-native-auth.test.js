import test from "node:test";
import assert from "node:assert/strict";

function createFakeWorkOS() {
  let capturedAuthorizationOptions = null;
  let capturedCodeExchangeOptions = null;
  let capturedRefreshOptions = null;

  return {
    capturedAuthorizationOptionsRef: () => capturedAuthorizationOptions,
    capturedCodeExchangeOptionsRef: () => capturedCodeExchangeOptions,
    capturedRefreshOptionsRef: () => capturedRefreshOptions,
    userManagement: {
      getAuthorizationUrl(options) {
        capturedAuthorizationOptions = options;
        return "https://auth.workos.example/start";
      },
      async authenticateWithCodeAndVerifier(options) {
        capturedCodeExchangeOptions = options;
        return {
          accessToken: makeUnsignedJwt({
            sub: "user_123",
            sid: "sess_code_exchange",
            exp: 1_900_000_000,
          }),
          refreshToken: "refresh_from_code_exchange",
        };
      },
      async authenticateWithRefreshToken(options) {
        capturedRefreshOptions = options;
        return {
          accessToken: makeUnsignedJwt({
            sub: "user_123",
            sid: "sess_refresh",
            exp: 1_900_000_000,
          }),
          refreshToken: "refresh_rotated",
        };
      },
    },
  };
}

function makeUnsignedJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.`;
}

test("native mobile auth only accepts custom-scheme callback targets for PKCE authorization", async () => {
  const {
    buildNativeAuthorizationUrl,
  } = await import("../../web/src/lib/auth/mobile-native-auth.mjs");

  const workos = createFakeWorkOS();

  assert.throws(
    () =>
      buildNativeAuthorizationUrl({
      workos,
      codeChallenge: "challenge_123",
      state: "state_123",
      callbackTarget: "https://app.settro.net/auth/mobile/bootstrap",
    }),
    /custom-scheme callback target/
  );
});

test("native mobile auth passes PKCE challenge, state, and native redirect URI through to WorkOS", async () => {
  const {
    buildNativeAuthorizationUrl,
    buildNativeWorkOSState,
  } = await import("../../web/src/lib/auth/mobile-native-auth.mjs");

  const workos = createFakeWorkOS();
  const previousAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "https://app.settro.net";

  try {
    const url = buildNativeAuthorizationUrl({
      workos,
      codeChallenge: "challenge_123",
      state: "state_123",
      callbackTarget: "settrostudio://auth",
      loginHint: "owner@example.com",
    });

    assert.equal(url, "https://auth.workos.example/start");
    assert.deepEqual(workos.capturedAuthorizationOptionsRef(), {
      provider: "authkit",
      redirectUri: "https://app.settro.net/auth/mobile/pkce-callback",
      codeChallenge: "challenge_123",
      codeChallengeMethod: "S256",
      state: buildNativeWorkOSState({
        state: "state_123",
        callbackTarget: "settrostudio://auth",
      }),
      screenHint: "sign-in",
      loginHint: "owner@example.com",
    });
  } finally {
    if (previousAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = previousAppUrl;
    }
  }
});

test("native mobile auth encodes the app callback target inside the WorkOS state and can decode it later", async () => {
  const {
    buildNativeWorkOSState,
    parseNativeWorkOSState,
  } = await import("../../web/src/lib/auth/mobile-native-auth.mjs");

  const state = buildNativeWorkOSState({
    state: "txn_state_123",
    callbackTarget: "settrostudio://auth",
  });

  assert.deepEqual(parseNativeWorkOSState(state), {
    transactionState: "txn_state_123",
    callbackTarget: "settrostudio://auth",
    mode: "signin",
    restaurantName: undefined,
    referralCode: undefined,
    traceId: undefined,
  });
});

test("native mobile auth exchanges an authorization code with the PKCE verifier and returns the native session payload", async () => {
  const {
    exchangeNativeAuthorizationCode,
  } = await import("../../web/src/lib/auth/mobile-native-auth.mjs");

  const workos = createFakeWorkOS();
  const previousAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "https://app.settro.net";

  try {
    const response = await exchangeNativeAuthorizationCode({
      workos,
      code: "code_123",
      codeVerifier: "verifier_123",
      callbackTarget: "settrostudio://auth",
    });

    assert.deepEqual(workos.capturedCodeExchangeOptionsRef(), {
      code: "code_123",
      codeVerifier: "verifier_123",
      redirectUri: "https://app.settro.net/auth/mobile/pkce-callback",
    });
    assert.equal(response.refreshToken, "refresh_from_code_exchange");
    assert.equal(response.sessionId, "sess_code_exchange");
  } finally {
    if (previousAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = previousAppUrl;
    }
  }
});

test("native mobile auth refreshes a session with the refresh token and returns a rotated native session payload", async () => {
  const {
    refreshNativeAuthentication,
  } = await import("../../web/src/lib/auth/mobile-native-auth.mjs");

  const workos = createFakeWorkOS();
  const response = await refreshNativeAuthentication({
    workos,
    refreshToken: "refresh_123",
  });

  assert.deepEqual(workos.capturedRefreshOptionsRef(), {
    refreshToken: "refresh_123",
  });
  assert.equal(response.refreshToken, "refresh_rotated");
  assert.equal(response.sessionId, "sess_refresh");
});

test("native mobile auth derives the WorkOS session id from the access token for token and refresh responses", async () => {
  const {
    toNativeTokenResponse,
  } = await import("../../web/src/lib/auth/mobile-native-auth.mjs");

  const accessToken = makeUnsignedJwt({
    sub: "user_123",
    sid: "sess_123",
    exp: 1_900_000_000,
  });

  assert.deepEqual(
    toNativeTokenResponse({
      accessToken,
      refreshToken: "refresh_123",
    }),
    {
      accessToken,
      refreshToken: "refresh_123",
      sessionId: "sess_123",
    }
  );
});
