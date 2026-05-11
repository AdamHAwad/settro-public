import { cookies } from "next/headers";

const WORKOS_STATE_COOKIE = "settro-workos-state";
const PENDING_CLOVER_LAUNCH_COOKIE = "settro-pending-clover-launch";
const WORKOS_STATE_TTL_SECONDS = 60 * 10;
const APP_URL_FALLBACK = "https://settro.local";
// Hosted WorkOS auth leaves the Settro origin and returns through a top-level
// redirect, so these recovery cookies must survive a cross-site round trip.
const AUTH_FLOW_COOKIE_SAME_SITE =
  process.env.NODE_ENV === "production" ? "none" : "lax";

export interface WorkOSAuthState {
  flow?: "signin" | "signup" | "recovery";
  traceId?: string;
  restaurantName?: string;
  referralCode?: string;
  loginHint?: string;
  cloverLaunchPath?: string;
  cloverTraceId?: string;
  acquisitionAttribution?: Record<string, string>;
  callbackTarget?: string;
}

function normalizeRelativePath(value: string | undefined, fallbackPath: string) {
  const fallback = fallbackPath.startsWith("/") ? fallbackPath : "/";
  const raw = typeof value === "string" ? value.trim() : "";

  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return fallback;
  }

  try {
    const url = new URL(raw, APP_URL_FALLBACK);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function normalizeCloverLaunchPath(value: string | undefined) {
  const normalized = normalizeRelativePath(value, "/clover/launch");

  try {
    const url = new URL(normalized, APP_URL_FALLBACK);
    if (url.pathname !== "/clover/launch") {
      return "/clover/launch";
    }

    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/clover/launch";
  }
}

function serializeState(state: WorkOSAuthState) {
  return Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
}

function deserializeState(value: string | undefined): WorkOSAuthState | null {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as WorkOSAuthState;
  } catch {
    return null;
  }
}

export async function persistWorkOSStateCookie(state: WorkOSAuthState | null) {
  const cookieStore = await cookies();

  if (!state) {
    cookieStore.delete(WORKOS_STATE_COOKIE);
    return;
  }

  cookieStore.set({
    name: WORKOS_STATE_COOKIE,
    value: serializeState(state),
    httpOnly: true,
    path: "/",
    sameSite: AUTH_FLOW_COOKIE_SAME_SITE,
    secure: process.env.NODE_ENV === "production",
    maxAge: WORKOS_STATE_TTL_SECONDS,
  });
}

export async function persistPendingCloverLaunchCookie(
  cloverLaunchPath: string | null
) {
  const cookieStore = await cookies();

  if (!cloverLaunchPath) {
    cookieStore.delete(PENDING_CLOVER_LAUNCH_COOKIE);
    return;
  }

  const normalized = normalizeCloverLaunchPath(cloverLaunchPath);
  cookieStore.set({
    name: PENDING_CLOVER_LAUNCH_COOKIE,
    value: Buffer.from(normalized, "utf8").toString("base64url"),
    httpOnly: true,
    path: "/",
    sameSite: AUTH_FLOW_COOKIE_SAME_SITE,
    secure: process.env.NODE_ENV === "production",
    maxAge: WORKOS_STATE_TTL_SECONDS,
  });
}

export async function peekPendingCloverLaunchCookie() {
  const cookieStore = await cookies();
  const value = cookieStore.get(PENDING_CLOVER_LAUNCH_COOKIE)?.value;

  if (!value) {
    return null;
  }

  try {
    return normalizeCloverLaunchPath(
      Buffer.from(value, "base64url").toString("utf8")
    );
  } catch {
    return null;
  }
}

export async function consumePendingCloverLaunchCookie() {
  const cookieStore = await cookies();
  const pendingCloverLaunchPath = await peekPendingCloverLaunchCookie();
  cookieStore.delete(PENDING_CLOVER_LAUNCH_COOKIE);
  return pendingCloverLaunchPath;
}

export async function consumeWorkOSStateCookie() {
  const cookieStore = await cookies();
  const state = deserializeState(cookieStore.get(WORKOS_STATE_COOKIE)?.value);
  cookieStore.delete(WORKOS_STATE_COOKIE);
  return state;
}
