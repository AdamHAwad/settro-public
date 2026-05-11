import { normalizeMobileAuthCallbackTarget } from "./mobile-callback-target.mjs";

function getAppUrl() {
  return process.env.NEXT_PUBLIC_APP_URL || "https://settro.local";
}

class MobileNativeAuthValidationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MobileNativeAuthValidationError";
    this.code = code;
  }
}

function isNativeCustomScheme(callbackTarget) {
  try {
    const url = new URL(callbackTarget);
    const protocol = String(url.protocol || "").replace(/:$/, "").toLowerCase();
    return protocol !== "http" && protocol !== "https";
  } catch {
    return false;
  }
}

function requireNonEmptyString(value, code, message) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) {
    throw new MobileNativeAuthValidationError(code, message);
  }
  return normalized;
}

export function normalizeNativeAuthMode(value) {
  return value === "signup" ? "signup" : "signin";
}

function normalizeReferralCode(value) {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  return normalized || undefined;
}

function normalizeTraceId(value) {
  const normalized = typeof value === "string" ? value.trim() : "";
  return normalized ? normalized.slice(0, 128) : undefined;
}

function normalizeRestaurantName(value, mode) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (mode === "signup") {
    return requireNonEmptyString(
      normalized,
      "invalid_restaurant_name",
      "Native mobile sign up requires a restaurant name."
    );
  }
  return normalized || undefined;
}

export function requireNativeMobileCallbackTarget(value) {
  const callbackTarget = normalizeMobileAuthCallbackTarget(value);
  if (!callbackTarget || !isNativeCustomScheme(callbackTarget)) {
    throw new MobileNativeAuthValidationError(
      "invalid_callback_target",
      "Native mobile auth requires a custom-scheme callback target."
    );
  }
  return callbackTarget;
}

export function buildNativeWorkOSRedirectUri(callbackTarget) {
  requireNativeMobileCallbackTarget(callbackTarget);
  const url = new URL("/auth/mobile/pkce-callback", getAppUrl());
  return url.toString();
}

export function buildNativeWorkOSState({
  state,
  callbackTarget,
  mode,
  restaurantName,
  referralCode,
  traceId,
}) {
  const transactionState = requireNonEmptyString(
    state,
    "invalid_state",
    "The native auth state was missing."
  );
  const normalizedCallbackTarget =
    requireNativeMobileCallbackTarget(callbackTarget);
  const normalizedMode = normalizeNativeAuthMode(mode);
  const normalizedRestaurantName = normalizeRestaurantName(
    restaurantName,
    normalizedMode
  );
  const normalizedReferralCode = normalizeReferralCode(referralCode);
  const normalizedTraceId = normalizeTraceId(traceId);

  return Buffer.from(
    JSON.stringify({
      transactionState,
      callbackTarget: normalizedCallbackTarget,
      mode: normalizedMode,
      restaurantName: normalizedRestaurantName,
      referralCode: normalizedReferralCode,
      traceId: normalizedTraceId,
    }),
    "utf8"
  ).toString("base64url");
}

export function parseNativeWorkOSState(value) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(normalized, "base64url").toString("utf8")
    );
    const transactionState =
      typeof parsed?.transactionState === "string"
        ? parsed.transactionState.trim()
        : "";
    const callbackTarget = normalizeMobileAuthCallbackTarget(
      parsed?.callbackTarget
    );
    const mode = normalizeNativeAuthMode(parsed?.mode);
    const restaurantName = normalizeRestaurantName(parsed?.restaurantName, mode);
    const referralCode = normalizeReferralCode(parsed?.referralCode);
    const traceId = normalizeTraceId(parsed?.traceId);

    if (!transactionState || !callbackTarget || !isNativeCustomScheme(callbackTarget)) {
      return null;
    }

    return {
      transactionState,
      callbackTarget,
      mode,
      restaurantName,
      referralCode,
      traceId,
    };
  } catch {
    return null;
  }
}

function decodeJwtPayload(accessToken) {
  const token = requireNonEmptyString(
    accessToken,
    "invalid_access_token",
    "The access token was missing."
  );
  const segments = token.split(".");
  if (segments.length < 2) {
    throw new MobileNativeAuthValidationError(
      "invalid_access_token",
      "The access token was not a valid JWT."
    );
  }

  try {
    return JSON.parse(Buffer.from(segments[1], "base64url").toString("utf8"));
  } catch {
    throw new MobileNativeAuthValidationError(
      "invalid_access_token",
      "The access token payload could not be decoded."
    );
  }
}

export function toNativeTokenResponse(authenticationResponse) {
  const accessToken = requireNonEmptyString(
    authenticationResponse?.accessToken,
    "missing_access_token",
    "WorkOS did not return an access token."
  );
  const refreshToken = requireNonEmptyString(
    authenticationResponse?.refreshToken,
    "missing_refresh_token",
    "WorkOS did not return a refresh token."
  );
  const payload = decodeJwtPayload(accessToken);
  const sessionId = typeof payload.sid === "string" ? payload.sid.trim() : "";

  if (!sessionId) {
    throw new MobileNativeAuthValidationError(
      "missing_session_id",
      "The access token did not include a WorkOS session id."
    );
  }

  return {
    accessToken,
    refreshToken,
    sessionId,
  };
}

export function buildNativeAuthorizationUrl({
  workos,
  codeChallenge,
  state,
  callbackTarget,
  mode,
  restaurantName,
  referralCode,
  traceId,
  loginHint,
}) {
  const redirectUri = buildNativeWorkOSRedirectUri(callbackTarget);
  const normalizedMode = normalizeNativeAuthMode(mode);
  const normalizedCodeChallenge = requireNonEmptyString(
    codeChallenge,
    "invalid_code_challenge",
    "The PKCE code challenge was missing."
  );
  const normalizedState = buildNativeWorkOSState({
    state,
    callbackTarget,
    mode: normalizedMode,
    restaurantName,
    referralCode,
    traceId,
  });
  const normalizedLoginHint =
    typeof loginHint === "string" && loginHint.trim()
      ? loginHint.trim().toLowerCase()
      : undefined;

  return workos.userManagement.getAuthorizationUrl({
    provider: "authkit",
    redirectUri,
    codeChallenge: normalizedCodeChallenge,
    codeChallengeMethod: "S256",
    state: normalizedState,
    screenHint: normalizedMode === "signup" ? "sign-up" : "sign-in",
    loginHint: normalizedLoginHint,
  });
}

export async function exchangeNativeAuthorizationCodeResponse({
  workos,
  code,
  codeVerifier,
  callbackTarget,
}) {
  const redirectUri = buildNativeWorkOSRedirectUri(callbackTarget);
  const normalizedCode = requireNonEmptyString(
    code,
    "invalid_code",
    "The authorization code was missing."
  );
  const normalizedCodeVerifier = requireNonEmptyString(
    codeVerifier,
    "invalid_code_verifier",
    "The PKCE code verifier was missing."
  );

  return workos.userManagement.authenticateWithCodeAndVerifier({
    code: normalizedCode,
    codeVerifier: normalizedCodeVerifier,
    redirectUri,
  });
}

export async function exchangeNativeAuthorizationCode({
  workos,
  code,
  codeVerifier,
  callbackTarget,
}) {
  const authenticationResponse = await exchangeNativeAuthorizationCodeResponse({
    workos,
    code,
    codeVerifier,
    callbackTarget,
  });
  return toNativeTokenResponse(authenticationResponse);
}

export async function refreshNativeAuthentication({
  workos,
  refreshToken,
}) {
  const normalizedRefreshToken = requireNonEmptyString(
    refreshToken,
    "invalid_refresh_token",
    "The refresh token was missing."
  );
  const authenticationResponse =
    await workos.userManagement.authenticateWithRefreshToken({
      refreshToken: normalizedRefreshToken,
    });

  return toNativeTokenResponse(authenticationResponse);
}

export function extractMobileAuthError(error, fallbackCode, fallbackMessage) {
  if (error instanceof MobileNativeAuthValidationError) {
    return {
      status: 400,
      code: error.code,
      message: error.message,
    };
  }

  const errorMessage =
    error instanceof Error && typeof error.message === "string"
      ? error.message.trim().toUpperCase()
      : "";

  if (
    (typeof error?.digest === "string" &&
      error.digest.startsWith("NEXT_REDIRECT")) ||
    errorMessage.startsWith("NEXT_")
  ) {
    return {
      status: 500,
      code: "unexpected_next_redirect",
      message: "Native authentication encountered an unexpected browser redirect.",
    };
  }

  const status =
    typeof error?.status === "number" && Number.isFinite(error.status)
      ? error.status
      : 500;
  const code =
    typeof error?.error === "string" && error.error.trim()
      ? error.error.trim()
      : fallbackCode;
  const message =
    typeof error?.errorDescription === "string" && error.errorDescription.trim()
      ? error.errorDescription.trim()
      : error instanceof Error && error.message.trim()
        ? error.message
        : fallbackMessage;

  return {
    status,
    code,
    message,
  };
}

export { MobileNativeAuthValidationError };
