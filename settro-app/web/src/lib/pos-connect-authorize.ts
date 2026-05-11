import { getAppBaseUrl } from "@/lib/runtime-urls";
import { createAdminClient } from "@/lib/supabase/admin";
import { encodePosConnectState, type PosConnectFlow } from "@/lib/pos-connect-state";
import { type SupportedPosProvider } from "@/lib/pos-types";
import {
  getCloverAuthorizeBaseUrl,
  getCloverMobileRedirectUrl,
  isValidCloverPkceCodeChallenge,
} from "@/lib/clover-oauth";

type PosAuthorizeSuccess = {
  ok: true;
  url: string;
  state?: string;
};

type PosAuthorizeFailure = {
  ok: false;
  code:
    | "restaurant_not_found"
    | "google_place_id_required"
    | "app_not_configured"
    | "invalid_code_challenge";
  message: string;
};

export type PosAuthorizeResult = PosAuthorizeSuccess | PosAuthorizeFailure;

interface BuildPosAuthorizationArgs {
  restaurantId: string;
  flow: PosConnectFlow;
  switchId?: string | null;
  returnTo?: string | null;
  callbackTarget?: string | null;
  cloverTraceId?: string | null;
}

const SQUARE_SCOPES = [
  "ITEMS_READ",
  "ORDERS_WRITE",
  "PAYMENTS_WRITE",
  "INVENTORY_READ",
  "MERCHANT_PROFILE_READ",
].join(" ");

function getSquareAuthorizeBaseUrl(): string {
  const env = String(process.env.SQUARE_ENVIRONMENT || "").toLowerCase().trim();
  if (env === "sandbox") return "https://connect.squareupsandbox.com";
  return "https://connect.squareup.com";
}

async function ensureRestaurantPosPrerequisites(
  restaurantId: string,
  flow: PosConnectFlow
): Promise<PosAuthorizeFailure | null> {
  if (flow === "marketplace_launch") {
    return null;
  }

  const admin = createAdminClient();
  const { data: restaurant, error } = await admin
    .from("restaurants")
    .select("google_place_id")
    .eq("id", restaurantId)
    .single();

  if (error || !restaurant) {
    return {
      ok: false,
      code: "restaurant_not_found",
      message: "Restaurant not found.",
    };
  }

  if (!restaurant.google_place_id) {
    return {
      ok: false,
      code: "google_place_id_required",
      message: "Google Place ID is required before connecting POS.",
    };
  }

  return null;
}

export async function buildSquareAuthorizationUrl({
  restaurantId,
  flow,
  switchId,
  returnTo,
  callbackTarget,
}: BuildPosAuthorizationArgs): Promise<PosAuthorizeResult> {
  const appId = process.env.SQUARE_APP_ID;
  if (!appId) {
    return {
      ok: false,
      code: "app_not_configured",
      message: "Square App not configured.",
    };
  }

  const preconditionFailure = await ensureRestaurantPosPrerequisites(
    restaurantId,
    flow
  );
  if (preconditionFailure) {
    return preconditionFailure;
  }

  const redirectUri = `${getAppBaseUrl()}/api/square/callback`;
  const authUrl = new URL(`${getSquareAuthorizeBaseUrl()}/oauth2/authorize`);
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("scope", SQUARE_SCOPES);
  authUrl.searchParams.set("session", "false");
  authUrl.searchParams.set(
    "state",
    encodePosConnectState({
      restaurantId,
      provider: "square",
      flow,
      switchId: flow === "switch" ? switchId || null : null,
      returnTo: returnTo || undefined,
      callbackTarget,
    })
  );
  authUrl.searchParams.set("redirect_uri", redirectUri);

  return {
    ok: true,
    url: authUrl.toString(),
  };
}

export async function buildCloverAuthorizationUrl({
  restaurantId,
  flow,
  switchId,
  returnTo,
  callbackTarget,
  cloverTraceId,
}: BuildPosAuthorizationArgs): Promise<PosAuthorizeResult> {
  const appId = process.env.CLOVER_APP_ID;
  if (!appId) {
    return {
      ok: false,
      code: "app_not_configured",
      message: "Clover app not configured.",
    };
  }

  const preconditionFailure = await ensureRestaurantPosPrerequisites(
    restaurantId,
    flow
  );
  if (preconditionFailure) {
    return preconditionFailure;
  }

  const redirectUri = `${getAppBaseUrl()}/api/clover/callback`;
  const authUrl = new URL(`${getCloverAuthorizeBaseUrl()}/oauth/v2/authorize`);
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "state",
    encodePosConnectState({
      restaurantId,
      provider: "clover",
      flow,
      switchId: flow === "switch" ? switchId || null : null,
      returnTo: returnTo || undefined,
      callbackTarget,
      cloverTraceId,
    })
  );

  return {
    ok: true,
    url: authUrl.toString(),
  };
}

interface BuildMobileCloverAuthorizationArgs extends BuildPosAuthorizationArgs {
  codeChallenge: string;
}

export async function buildMobileCloverAuthorizationUrl({
  restaurantId,
  flow,
  switchId,
  returnTo,
  codeChallenge,
}: BuildMobileCloverAuthorizationArgs): Promise<PosAuthorizeResult> {
  const appId = process.env.CLOVER_APP_ID;
  if (!appId) {
    return {
      ok: false,
      code: "app_not_configured",
      message: "Clover app not configured.",
    };
  }

  if (!isValidCloverPkceCodeChallenge(codeChallenge)) {
    return {
      ok: false,
      code: "invalid_code_challenge",
      message: "A valid Clover PKCE code challenge is required.",
    };
  }

  const preconditionFailure = await ensureRestaurantPosPrerequisites(
    restaurantId,
    flow
  );
  if (preconditionFailure) {
    return preconditionFailure;
  }

  const redirectUri = getCloverMobileRedirectUrl();
  const state = encodePosConnectState({
    restaurantId,
    provider: "clover",
    flow,
    switchId: flow === "switch" ? switchId || null : null,
    returnTo: returnTo || undefined,
  });

  const authUrl = new URL(`${getCloverAuthorizeBaseUrl()}/oauth/v2/authorize`);
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);

  return {
    ok: true,
    url: authUrl.toString(),
    state,
  };
}

export async function buildPosAuthorizationUrl(
  provider: SupportedPosProvider,
  args: BuildPosAuthorizationArgs
): Promise<PosAuthorizeResult> {
  if (provider === "square") {
    return buildSquareAuthorizationUrl(args);
  }

  return buildCloverAuthorizationUrl(args);
}
