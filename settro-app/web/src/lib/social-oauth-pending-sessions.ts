import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const DEFAULT_TTL_MS = 10 * 60 * 1000;

type PendingFacebookPage = {
  id: string;
  name: string | null;
  accessToken: string;
};

type PendingSessionProvider = "facebook" | "instagram";

type PendingSessionRow = {
  id: string;
  provider: string;
  restaurant_id: string;
  created_by: string | null;
  encrypted_long_lived_user_token: string | null;
  facebook_oauth_user_id: string | null;
  candidate_pages: unknown;
  callback_target: string;
  expires_at: string;
};

function createPendingSessionError(message: string, code: string) {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function deriveEncryptionKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw createPendingSessionError(
      "SUPABASE_SERVICE_ROLE_KEY is required for social OAuth session encryption.",
      "missing_secret"
    );
  }

  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "settro";
  const salt = crypto.createHash("sha256").update(projectUrl).digest();
  return crypto.pbkdf2Sync(secret, salt, 100000, 32, "sha256");
}

function encryptValue(plaintext: string): string {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");
  const authTag = cipher.getAuthTag();

  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

function decryptValue(payload: string): string {
  const parts = String(payload || "").split(":");
  if (parts.length !== 3) {
    throw createPendingSessionError(
      "Pending social OAuth session is invalid.",
      "invalid_pending_session"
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

function normalizePendingPages(value: unknown): PendingFacebookPage[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((page) => {
      const id = typeof page?.id === "string" ? page.id.trim() : "";
      const accessToken =
        typeof page?.accessToken === "string" ? page.accessToken.trim() : "";
      const name =
        typeof page?.name === "string" && page.name.trim().length > 0
          ? page.name.trim()
          : null;

      if (!id || !accessToken) {
        return null;
      }

      return {
        id,
        name,
        accessToken,
      };
    })
    .filter((page): page is PendingFacebookPage => Boolean(page));
}

function normalizePendingProvider(value: unknown): PendingSessionProvider {
  const provider = typeof value === "string" ? value.trim() : "";
  if (provider === "facebook" || provider === "instagram") {
    return provider;
  }

  throw createPendingSessionError(
    "Pending social OAuth session provider is invalid.",
    "invalid_pending_session"
  );
}

function decodeLongLivedUserToken(payload: string | null): string | null {
  if (typeof payload !== "string" || payload.trim().length === 0) {
    return null;
  }

  return decryptValue(payload);
}

function isExpired(expiresAt: string): boolean {
  return new Date(expiresAt).getTime() <= Date.now();
}

function mapPendingSession(data: PendingSessionRow) {
  return {
    id: data.id,
    provider: normalizePendingProvider(data.provider),
    restaurantId: data.restaurant_id,
    createdBy: data.created_by,
    longLivedUserToken: decodeLongLivedUserToken(
      data.encrypted_long_lived_user_token
    ),
    facebookOauthUserId: data.facebook_oauth_user_id,
    candidatePages: normalizePendingPages(data.candidate_pages),
    callbackTarget: data.callback_target,
    expiresAt: data.expires_at,
    isExpired: isExpired(data.expires_at),
  };
}

async function loadSocialOauthPendingSessionRow(input: {
  id: string;
  provider?: PendingSessionProvider;
}): Promise<PendingSessionRow> {
  const admin = createAdminClient();
  let query = admin
    .from("social_oauth_pending_sessions")
    .select(
      "id, provider, restaurant_id, created_by, encrypted_long_lived_user_token, facebook_oauth_user_id, candidate_pages, callback_target, expires_at"
    )
    .eq("id", input.id);

  if (input.provider) {
    query = query.eq("provider", input.provider);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw new Error("Failed to load pending social OAuth session");
  }

  if (!data) {
    throw createPendingSessionError(
      "Pending social OAuth session not found.",
      "pending_session_not_found"
    );
  }

  return data as PendingSessionRow;
}

export async function createSocialOauthPendingSession(input: {
  provider: PendingSessionProvider;
  restaurantId: string;
  createdBy: string | null;
  longLivedUserToken?: string | null;
  facebookOauthUserId?: string | null;
  candidatePages?: PendingFacebookPage[];
  callbackTarget: string;
  ttlMs?: number;
}) {
  const admin = createAdminClient();
  const expiresAt = new Date(
    Date.now() + (input.ttlMs ?? DEFAULT_TTL_MS)
  ).toISOString();

  const { data, error } = await admin
    .from("social_oauth_pending_sessions")
    .insert({
      provider: input.provider,
      restaurant_id: input.restaurantId,
      created_by: input.createdBy,
      encrypted_long_lived_user_token: input.longLivedUserToken
        ? encryptValue(input.longLivedUserToken)
        : null,
      facebook_oauth_user_id: input.facebookOauthUserId || null,
      candidate_pages: input.candidatePages ?? [],
      callback_target: input.callbackTarget,
      expires_at: expiresAt,
    })
    .select(
      "id, provider, restaurant_id, created_by, encrypted_long_lived_user_token, facebook_oauth_user_id, candidate_pages, callback_target, expires_at"
    )
    .single();

  if (error || !data) {
    throw new Error("Failed to create pending social OAuth session");
  }

  return mapPendingSession(data as PendingSessionRow);
}

export async function updateSocialOauthPendingSession(input: {
  id: string;
  provider: PendingSessionProvider;
  longLivedUserToken?: string | null;
  facebookOauthUserId?: string | null;
  candidatePages?: PendingFacebookPage[];
}) {
  const admin = createAdminClient();
  const updates: Record<string, unknown> = {};

  if ("longLivedUserToken" in input) {
    updates.encrypted_long_lived_user_token = input.longLivedUserToken
      ? encryptValue(input.longLivedUserToken)
      : null;
  }

  if ("facebookOauthUserId" in input) {
    updates.facebook_oauth_user_id = input.facebookOauthUserId || null;
  }

  if ("candidatePages" in input) {
    updates.candidate_pages = input.candidatePages ?? [];
  }

  if (Object.keys(updates).length === 0) {
    return getSocialOauthPendingSessionForCallback({
      id: input.id,
      provider: input.provider,
    });
  }

  const { data, error } = await admin
    .from("social_oauth_pending_sessions")
    .update(updates)
    .eq("id", input.id)
    .eq("provider", input.provider)
    .select(
      "id, provider, restaurant_id, created_by, encrypted_long_lived_user_token, facebook_oauth_user_id, candidate_pages, callback_target, expires_at"
    )
    .single();

  if (error || !data) {
    throw new Error("Failed to update pending social OAuth session");
  }

  return mapPendingSession(data as PendingSessionRow);
}

export async function getSocialOauthPendingSessionForCallback(input: {
  id: string;
  provider?: PendingSessionProvider;
}) {
  const data = await loadSocialOauthPendingSessionRow(input);
  return mapPendingSession(data);
}

export async function getSocialOauthPendingSession(input: {
  id: string;
  restaurantId: string;
}) {
  const pendingSession = await getSocialOauthPendingSessionForCallback({
    id: input.id,
  });

  if (pendingSession.restaurantId !== input.restaurantId) {
    throw createPendingSessionError(
      "Pending social OAuth session not found.",
      "pending_session_not_found"
    );
  }

  if (pendingSession.isExpired) {
    throw createPendingSessionError(
      "Pending social OAuth session expired.",
      "pending_session_expired"
    );
  }

  return pendingSession;
}

export async function deleteSocialOauthPendingSession(id: string) {
  const admin = createAdminClient();
  const { error } = await admin
    .from("social_oauth_pending_sessions")
    .delete()
    .eq("id", id);

  if (error) {
    throw new Error("Failed to delete pending social OAuth session");
  }
}
