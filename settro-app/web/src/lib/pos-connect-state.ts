import crypto from "crypto";
import { normalizeCloverReviewTraceId } from "@/lib/clover-review-logging";
import {
  type SupportedPosProvider,
  isSupportedPosProvider,
} from "@/lib/pos-types";
import {
  normalizeOnboardingReturnTo,
  normalizeRelativeReturnTo,
} from "@/lib/onboarding-flow";
import { normalizeMobileAuthCallbackTarget } from "@/lib/auth/mobile-callback-target.mjs";

export type PosConnectFlow =
  | "onboarding"
  | "reconnect"
  | "switch"
  | "marketplace_launch";

export interface PosConnectState {
  restaurantId: string;
  provider: SupportedPosProvider;
  flow: PosConnectFlow;
  switchId: string | null;
  returnTo: string;
  callbackTarget: string | null;
  cloverTraceId: string | null;
  retryAttempt: number;
  expiresAt: number;
}

const POS_CONNECT_STATE_TTL_MS = 10 * 60 * 1000;

function encodeBase64Url(input: Buffer): string {
  return input
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function normalizeBase64Padding(input: string): string {
  const remainder = input.length % 4;
  if (remainder === 0) return input;
  return input.padEnd(input.length + (4 - remainder), "=");
}

function decodeBase64Url(input: string): Buffer {
  const normalized = normalizeBase64Padding(
    input
      .replace(/ /g, "+")
      .replace(/-/g, "+")
      .replace(/_/g, "/")
  );
  return Buffer.from(normalized, "base64");
}

function createStateError(message: string, code: string) {
  const error = new Error(message) as Error & { code?: string };
  error.code = code;
  return error;
}

function requireNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw createStateError(`POS connect state is missing ${fieldName}.`, "invalid_state");
  }

  return value.trim();
}

function normalizeFlow(value: unknown): PosConnectFlow {
  const flow = String(value || "").trim().toLowerCase();
  if (
    flow === "reconnect" ||
    flow === "switch" ||
    flow === "marketplace_launch"
  ) {
    return flow;
  }
  return "onboarding";
}

function normalizeReturnTo(value: unknown, flow: PosConnectFlow): string {
  if (flow === "reconnect") {
    return normalizeRelativeReturnTo(value, "/settings?tab=ordering");
  }

  if (flow === "switch") {
    return normalizeRelativeReturnTo(value, "/settings?tab=ordering");
  }

  if (flow === "marketplace_launch") {
    return normalizeRelativeReturnTo(value, "/demo?clover=connected");
  }

  return normalizeOnboardingReturnTo(value, 5);
}

function deriveEncryptionKey(): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw createStateError(
      "SUPABASE_SERVICE_ROLE_KEY is required for POS connect state encryption.",
      "missing_secret"
    );
  }

  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "settro";
  const salt = crypto.createHash("sha256").update(projectUrl).digest();
  return crypto.pbkdf2Sync(secret, salt, 100000, 32, "sha256");
}

function encryptState(plaintext: string): string {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${encodeBase64Url(iv)}:${encodeBase64Url(authTag)}:${encodeBase64Url(encrypted)}`;
}

function decryptState(payload: string): string {
  if (typeof payload !== "string" || !payload.includes(":")) {
    throw createStateError("POS connect state is invalid.", "invalid_state");
  }

  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw createStateError("POS connect state is invalid.", "invalid_state");
  }

  const key = deriveEncryptionKey();
  const iv = decodeBase64Url(parts[0]);
  const authTag = decodeBase64Url(parts[1]);
  const ciphertext = decodeBase64Url(parts[2]);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, undefined, "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

export function createPosConnectState(input: Partial<PosConnectState>): PosConnectState {
  const flow = normalizeFlow(input.flow);
  const providerRaw = requireNonEmptyString(input.provider, "provider").toLowerCase();
  if (!isSupportedPosProvider(providerRaw)) {
    throw createStateError("POS connect state has an invalid provider.", "invalid_provider");
  }

  const expiresAt =
    input.expiresAt == null ? Date.now() + POS_CONNECT_STATE_TTL_MS : Number(input.expiresAt);
  if (!Number.isFinite(expiresAt)) {
    throw createStateError("POS connect state has an invalid expiration.", "invalid_state");
  }

  const switchId =
    typeof input.switchId === "string" && input.switchId.trim().length > 0
      ? input.switchId.trim()
      : null;
  const retryAttempt = Number.isFinite(Number(input.retryAttempt))
    ? Math.max(0, Math.floor(Number(input.retryAttempt)))
    : 0;

  if (flow === "switch" && !switchId) {
    throw createStateError("POS connect state is missing switchId.", "invalid_state");
  }

  return {
    restaurantId: requireNonEmptyString(input.restaurantId, "restaurantId"),
    provider: providerRaw,
    flow,
    switchId,
    returnTo: normalizeReturnTo(input.returnTo, flow),
    callbackTarget: normalizeMobileAuthCallbackTarget(input.callbackTarget),
    cloverTraceId: normalizeCloverReviewTraceId(input.cloverTraceId),
    retryAttempt,
    expiresAt,
  };
}

export function encodePosConnectState(input: Partial<PosConnectState>): string {
  return encryptState(JSON.stringify(createPosConnectState(input)));
}

export function parsePosConnectState(value: string): PosConnectState {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw createStateError("POS connect state is missing.", "missing_state");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(decryptState(value));
  } catch {
    throw createStateError("POS connect state is invalid.", "invalid_state");
  }

  const state = createPosConnectState(parsed as Partial<PosConnectState>);
  if (state.expiresAt <= Date.now()) {
    throw createStateError("POS connect state has expired.", "expired_state");
  }

  return state;
}
