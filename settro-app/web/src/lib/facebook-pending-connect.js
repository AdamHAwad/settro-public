import crypto from "crypto";
import { normalizeRelativeReturnTo } from "./onboarding-flow.js";

export const FACEBOOK_PENDING_CONNECT_COOKIE = "settro_fb_pending_connect";
export const FACEBOOK_PENDING_CONNECT_TTL_MS = 10 * 60 * 1000;
export const FACEBOOK_PENDING_CONNECT_TTL_SECONDS =
  FACEBOOK_PENDING_CONNECT_TTL_MS / 1000;

function createPendingStateError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw createPendingStateError(
      `Pending Facebook connection is missing ${fieldName}.`,
      "invalid_state"
    );
  }

  return value.trim();
}

function deriveEncryptionKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw createPendingStateError(
      "SUPABASE_SERVICE_ROLE_KEY is required for Facebook pending connect encryption.",
      "missing_secret"
    );
  }

  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "settro";
  const salt = crypto.createHash("sha256").update(projectUrl).digest();
  return crypto.pbkdf2Sync(secret, salt, 100000, 32, "sha256");
}

function encryptPendingState(plaintext) {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");
  const authTag = cipher.getAuthTag();

  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

function decryptPendingState(payload) {
  if (typeof payload !== "string" || !payload.includes(":")) {
    throw createPendingStateError(
      "Pending Facebook connection is invalid.",
      "invalid_state"
    );
  }

  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw createPendingStateError(
      "Pending Facebook connection is invalid.",
      "invalid_state"
    );
  }

  const key = deriveEncryptionKey();
  const iv = Buffer.from(parts[0], "base64");
  const authTag = Buffer.from(parts[1], "base64");
  const ciphertext = parts[2];

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, "base64", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

export function createPendingFacebookConnectState(input = {}) {
  const expiresAt =
    input?.expiresAt == null
      ? Date.now() + FACEBOOK_PENDING_CONNECT_TTL_MS
      : Number(input.expiresAt);

  if (!Number.isFinite(expiresAt)) {
    throw createPendingStateError(
      "Pending Facebook connection has an invalid expiration.",
      "invalid_state"
    );
  }

  const facebookOauthUserId =
    typeof input.facebookOauthUserId === "string" &&
    input.facebookOauthUserId.trim().length > 0
      ? input.facebookOauthUserId.trim()
      : null;

  return {
    restaurantId: requireNonEmptyString(input.restaurantId, "restaurantId"),
    longLivedUserToken: requireNonEmptyString(
      input.longLivedUserToken,
      "longLivedUserToken"
    ),
    facebookOauthUserId,
    returnTo: normalizeRelativeReturnTo(
      input.returnTo,
      "/settings?tab=social"
    ),
    expiresAt,
  };
}

export function encodePendingFacebookConnectState(input = {}) {
  return encryptPendingState(
    JSON.stringify(createPendingFacebookConnectState(input))
  );
}

export function parsePendingFacebookConnectState(cookieValue, options = {}) {
  if (typeof cookieValue !== "string" || cookieValue.trim().length === 0) {
    throw createPendingStateError(
      "Pending Facebook connection is missing.",
      "missing_state"
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(decryptPendingState(cookieValue));
  } catch {
    throw createPendingStateError(
      "Pending Facebook connection is invalid.",
      "invalid_state"
    );
  }

  const state = createPendingFacebookConnectState(parsed);

  if (state.expiresAt <= Date.now()) {
    throw createPendingStateError(
      "Pending Facebook connection has expired.",
      "expired_state"
    );
  }

  const expectedRestaurantId =
    typeof options.restaurantId === "string" ? options.restaurantId.trim() : "";
  if (expectedRestaurantId && state.restaurantId !== expectedRestaurantId) {
    throw createPendingStateError(
      "Pending Facebook connection does not match this restaurant.",
      "restaurant_mismatch"
    );
  }

  return state;
}

export function buildPendingFacebookConnectCookie(value) {
  return {
    name: FACEBOOK_PENDING_CONNECT_COOKIE,
    value,
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    maxAge: FACEBOOK_PENDING_CONNECT_TTL_SECONDS,
    path: "/",
  };
}

export function clearPendingFacebookConnectCookie(response) {
  response.cookies.set({
    name: FACEBOOK_PENDING_CONNECT_COOKIE,
    value: "",
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    maxAge: 0,
    path: "/",
  });

  return response;
}
