import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import type { PosConnectFlow } from "@/lib/pos-connect-state";
import { buildMarketplaceTrialEndsAtIso } from "@/lib/clover-marketplace-review.mjs";
import { shouldBackfillMarketplaceTimezone } from "@/lib/clover-marketplace-timezone.mjs";
import { ensureRestaurantWebsiteSlug } from "@/lib/restaurant-website-slug.mjs";

export const CLOVER_MOBILE_REDIRECT_PATH = "/mobile/clover/oauth-response";

const CLOVER_PKCE_CHALLENGE_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

function logInfo(message: string, extra?: Record<string, unknown>) {
  console.info(`[CloverOAuth] ${message}`, extra || {});
}

function logWarn(message: string, extra?: Record<string, unknown>) {
  console.warn(`[CloverOAuth] ${message}`, extra || {});
}

export function isValidCloverPkceCodeChallenge(value: unknown): value is string {
  return (
    typeof value === "string" &&
    CLOVER_PKCE_CHALLENGE_PATTERN.test(value.trim())
  );
}

export function getCloverEnvironment(): "sandbox" | "production" {
  const raw = String(process.env.CLOVER_ENVIRONMENT || "").toLowerCase().trim();
  if (raw === "sandbox") return "sandbox";
  if (raw === "production") return "production";
  if (process.env.NODE_ENV === "production") return "production";
  return "sandbox";
}

export function getCloverAuthorizeBaseUrl(): string {
  return getCloverEnvironment() === "sandbox"
    ? "https://sandbox.dev.clover.com"
    : "https://www.clover.com";
}

export function getCloverApiBaseUrl(): string {
  return getCloverEnvironment() === "sandbox"
    ? "https://apisandbox.dev.clover.com"
    : "https://api.clover.com";
}

export function getCloverEcomBaseUrl(): string {
  return getCloverEnvironment() === "sandbox"
    ? "https://scl-sandbox.dev.clover.com"
    : "https://scl.clover.com";
}

export function getCloverMobileRedirectUrl(): string {
  return new URL(CLOVER_MOBILE_REDIRECT_PATH, getAppBaseUrl()).toString();
}

export function extractOnboardingStepFromReturnTo(
  returnTo: string | null | undefined
) {
  try {
    const url = new URL(
      String(returnTo || "/onboarding?step=5"),
      getAppBaseUrl()
    );
    if (url.pathname !== "/onboarding") return 5;
    const step = Number.parseInt(String(url.searchParams.get("step") || ""), 10);
    if (!Number.isFinite(step)) return 5;
    return Math.min(8, Math.max(1, step));
  } catch {
    return 5;
  }
}

function normalizeString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isPaidSubscriptionStatus(value: unknown) {
  const status = normalizeString(value).toLowerCase();
  return status === "active" || status === "grace_period";
}

function normalizeExpirationIso(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value * 1000).toISOString();
  }

  const raw = normalizeString(value);
  if (!raw) {
    return null;
  }

  const numericValue = Number(raw);
  if (Number.isFinite(numericValue)) {
    return new Date(numericValue * 1000).toISOString();
  }

  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function safeJsonParse(raw: string): any | null {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractCloverOAuthErrorDetails(payload: any, raw: string): string {
  if (payload && typeof payload === "object") {
    const candidates = [
      payload.error_description,
      payload.error,
      payload.message,
      payload.details,
      payload.reason,
    ].filter(
      (value) => typeof value === "string" && value.trim().length > 0
    ) as string[];

    if (candidates.length > 0) {
      return candidates[0];
    }

    try {
      return JSON.stringify(payload).slice(0, 300);
    } catch {
      // Ignore JSON serialization failures while extracting safe diagnostics.
    }
  }

  const trimmed = String(raw || "").trim();
  if (!trimmed) return "unknown";
  return trimmed.slice(0, 300);
}

async function probeEcomPaymentsAccess(accessToken: string) {
  try {
    const response = await fetch(`${getCloverEcomBaseUrl()}/v1/charges?limit=1`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: null };
  }
}

async function fetchPakmsApiKey(accessToken: string) {
  const response = await fetch(`${getCloverEcomBaseUrl()}/pakms/apikey`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    Sentry.captureMessage("Clover PAKMS apikey fetch failed", {
      level: "warning",
      extra: { status: response.status },
    });
    return null;
  }

  const apiKey = payload?.apiAccessKey || payload?.api_access_key || null;
  return typeof apiKey === "string" && apiKey.length > 0 ? apiKey : null;
}

async function fetchOrderTypes(accessToken: string, merchantId: string) {
  const response = await fetch(
    `${getCloverApiBaseUrl()}/v3/merchants/${encodeURIComponent(merchantId)}/order_types`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    }
  );

  const raw = await response.text().catch(() => "");
  const payload = safeJsonParse(raw);
  if (!response.ok) {
    Sentry.captureMessage("Clover order_types fetch failed", {
      level: "warning",
      extra: { status: response.status },
    });
    logWarn("order_types_fetch_failed", {
      status: response.status,
      details: extractCloverOAuthErrorDetails(payload, raw),
    });
    return [];
  }

  const elements: any[] = Array.isArray(payload?.elements) ? payload.elements : [];
  return elements
    .map((element) => ({
      id: String(element?.id || ""),
      name: String(element?.label || element?.name || element?.displayName || ""),
    }))
    .filter((element) => element.id);
}

function pickOrderTypeIds(orderTypes: Array<{ id: string; name: string }>) {
  const byName = (pattern: RegExp) =>
    orderTypes.find((orderType) => pattern.test(orderType.name.toLowerCase()));

  const pickup =
    byName(/\bpick[- ]?up\b/) ||
    byName(/\btake\s?out\b/) ||
    byName(/\bto[- ]?go\b/) ||
    orderTypes[0] ||
    null;
  const delivery = byName(/\bdelivery\b/) || null;

  return {
    pickupId: pickup ? pickup.id : null,
    deliveryId: delivery ? delivery.id : null,
  };
}

async function createDefaultPickupOrderType(
  accessToken: string,
  merchantId: string
): Promise<{ id: string } | null> {
  const response = await fetch(
    `${getCloverApiBaseUrl()}/v3/merchants/${encodeURIComponent(merchantId)}/order_types`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        label: "Pickup",
        taxable: true,
        isDefault: false,
        filterCategories: false,
        isHidden: false,
        isDeleted: false,
        maxOrderAmount: 10000,
        hoursAvailable: "ALL",
      }),
    }
  );

  const raw = await response.text().catch(() => "");
  const payload = safeJsonParse(raw);
  if (!response.ok) {
    logWarn("order_type_create_failed", {
      status: response.status,
      details: extractCloverOAuthErrorDetails(payload, raw),
    });
    return null;
  }

  const id = payload?.id ? String(payload.id) : null;
  return id ? { id } : null;
}

async function fetchMerchantProfile(
  accessToken: string,
  merchantId: string
): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(
      `${getCloverApiBaseUrl()}/v3/merchants/${encodeURIComponent(merchantId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      }
    );

    const raw = await response.text().catch(() => "");
    const payload = safeJsonParse(raw);

    if (!response.ok || !payload || typeof payload !== "object") {
      logWarn("merchant_profile_fetch_failed", {
        status: response.status,
        details: extractCloverOAuthErrorDetails(payload, raw),
      });
      return null;
    }

    return payload as Record<string, unknown>;
  } catch (error) {
    Sentry.captureException(error);
    return null;
  }
}

function mapMerchantProfileToRestaurantFields(
  existingRestaurant: Record<string, unknown> | null,
  merchantProfile: Record<string, unknown> | null,
  isMarketplaceFlow: boolean
) {
  if (!merchantProfile) {
    return {};
  }

  const address = toObject(merchantProfile.address);
  const nextName =
    normalizeString(merchantProfile.name) ||
    normalizeString(merchantProfile.businessName);
  const nextTimeZone =
    normalizeString(merchantProfile.timeZone) ||
    normalizeString(merchantProfile.timezone);
  const currentName = normalizeString(existingRestaurant?.name);
  const shouldReplaceName =
    !currentName || currentName.toLowerCase().startsWith("clover merchant");

  const updates: Record<string, unknown> = {};
  if (shouldReplaceName && nextName) {
    updates.name = nextName;
  }

  const timezoneUpdate = shouldBackfillMarketplaceTimezone(
    existingRestaurant,
    nextTimeZone,
    isMarketplaceFlow
  );
  if (timezoneUpdate) {
    updates.timezone = timezoneUpdate;
  }

  if (!normalizeString(existingRestaurant?.street_address) && normalizeString(address.address1)) {
    updates.street_address = normalizeString(address.address1);
  }
  if (!normalizeString(existingRestaurant?.street_address_2) && normalizeString(address.address2)) {
    updates.street_address_2 = normalizeString(address.address2);
  }
  if (!normalizeString(existingRestaurant?.city) && normalizeString(address.city)) {
    updates.city = normalizeString(address.city);
  }
  if (!normalizeString(existingRestaurant?.state) && normalizeString(address.state)) {
    updates.state = normalizeString(address.state);
  }
  if (!normalizeString(existingRestaurant?.zip_code) && normalizeString(address.zip)) {
    updates.zip_code = normalizeString(address.zip);
  }

  return updates;
}

interface ExchangeCloverLowTrustPkceTokenInput {
  code: string;
  clientId: string;
  codeVerifier: string;
  redirectUri?: string;
  requestId: string;
}

export async function exchangeCloverLowTrustPkceToken({
  code,
  clientId,
  codeVerifier,
  redirectUri,
  requestId,
}: ExchangeCloverLowTrustPkceTokenInput) {
  const requestBody: Record<string, string> = {
    client_id: clientId,
    code,
    code_verifier: codeVerifier,
    grant_type: "authorization_code",
  };

  const normalizedRedirectUri = normalizeString(redirectUri);
  if (normalizedRedirectUri) {
    requestBody.redirect_uri = normalizedRedirectUri;
  }

  const response = await fetch(`${getCloverApiBaseUrl()}/oauth/v2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(requestBody),
  });

  const raw = await response.text().catch(() => "");
  const payload = safeJsonParse(raw);
  if (response.ok) {
    return payload || {};
  }

  const details = extractCloverOAuthErrorDetails(payload, raw);
  logWarn("pkce_token_exchange_failed", {
    requestId,
    env: getCloverEnvironment(),
    status: response.status,
    details,
  });

  const error = new Error(
    `Clover PKCE token exchange failed (${response.status}): ${details}`
  ) as Error & {
    status?: number;
    details?: string;
    raw?: string;
  };
  error.status = response.status;
  error.details = details;
  error.raw = raw.slice(0, 300);
  throw error;
}

export interface FinalizeCloverConnectionInput {
  restaurantId: string;
  merchantId: string;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiration: unknown;
  refreshTokenExpiration: unknown;
  flow: PosConnectFlow;
  switchId: string | null;
  returnTo: string | null | undefined;
  requestId: string;
}

export interface FinalizeCloverConnectionResult {
  flow: PosConnectFlow;
  switchId: string | null;
  onboardingReturnTo: string;
  isMarketplaceFlow: boolean;
  installSource: string | null;
  orderingSiteType: string | null;
  subscriptionStatus: string | null;
}

export async function finalizeCloverConnection({
  restaurantId,
  merchantId,
  accessToken,
  refreshToken,
  accessTokenExpiration,
  refreshTokenExpiration,
  flow,
  switchId,
  returnTo,
  requestId,
}: FinalizeCloverConnectionInput): Promise<FinalizeCloverConnectionResult> {
  const pakmsKey = await fetchPakmsApiKey(accessToken);
  logInfo("pakms_fetch_result", {
    requestId,
    env: getCloverEnvironment(),
    ok: Boolean(pakmsKey),
  });

  const ecomProbe = await probeEcomPaymentsAccess(accessToken);
  logInfo("ecom_payments_probe_result", {
    requestId,
    env: getCloverEnvironment(),
    ok: Boolean(ecomProbe.ok),
    status: ecomProbe.status,
  });

  let orderTypes = await fetchOrderTypes(accessToken, merchantId);
  let picked = pickOrderTypeIds(orderTypes);

  if (!picked.pickupId) {
    const created = await createDefaultPickupOrderType(accessToken, merchantId);
    if (created?.id) {
      orderTypes = [{ id: created.id, name: "Pickup" }];
      picked = { pickupId: created.id, deliveryId: null };
      logInfo("order_type_created_default", {
        requestId,
        env: getCloverEnvironment(),
        restaurantId,
        merchantId,
        pickupId: created.id,
      });
    }
  }

  logInfo("order_types_picked", {
    requestId,
    env: getCloverEnvironment(),
    pickupId: picked.pickupId,
    hasDeliveryId: Boolean(picked.deliveryId),
    orderTypesCount: orderTypes.length,
  });

  const merchantProfile = await fetchMerchantProfile(accessToken, merchantId);
  logInfo("merchant_profile_fetch_result", {
    requestId,
    env: getCloverEnvironment(),
    restaurantId,
    merchantId,
    ok: Boolean(merchantProfile),
  });

  const admin = createAdminClient();
  const { data: existingRestaurant } = await admin
    .from("restaurants")
    .select(
      "name, timezone, street_address, street_address_2, city, state, zip_code, subscription_status, subscription_plan, trial_ends_at, onboarding_completed, install_source, ordering_site_config, website_slug"
    )
    .eq("id", restaurantId)
    .single();

  const existingConfig =
    (existingRestaurant?.ordering_site_config as Record<string, unknown>) || {};
  const nowIso = new Date().toISOString();
  const isSwitchFlow = flow === "switch";
  const isReconnectFlow = flow === "reconnect";
  const isMarketplaceFlow = flow === "marketplace_launch";
  const onboardingReturnTo = returnTo || "/onboarding?step=5";

  const updatedConfig = {
    ...existingConfig,
    clover_market: String(process.env.CLOVER_MARKET || "na"),
    clover_environment: getCloverEnvironment(),
    clover_merchant_id: String(merchantId),
    clover_access_token: String(accessToken),
    clover_refresh_token: String(refreshToken),
    clover_token_expires_at: normalizeExpirationIso(accessTokenExpiration),
    clover_refresh_token_expires_at: normalizeExpirationIso(
      refreshTokenExpiration
    ),
    ...(pakmsKey ? { clover_api_access_key: pakmsKey } : {}),
    clover_ecom_read_payments_ok: Boolean(ecomProbe.ok),
    clover_ecom_read_payments_status: ecomProbe.status,
    clover_ecom_read_payments_checked_at: new Date().toISOString(),
    ...(picked.pickupId ? { clover_order_type_id_pickup: picked.pickupId } : {}),
    ...(picked.deliveryId
      ? { clover_order_type_id_delivery: picked.deliveryId }
      : {}),
    ...(merchantProfile ? { clover_merchant_profile: merchantProfile } : {}),
  };

  const updatePayload: Record<string, unknown> = {
    ordering_site_config: updatedConfig,
    clover_merchant_id: String(merchantId),
    updated_at: nowIso,
  };

  if (flow === "onboarding" || isMarketplaceFlow) {
    updatePayload.ordering_site_type = "clover";
    updatePayload.ordering_url = null;
    updatePayload.ai_ordering_enabled = true;
  }

  if (flow === "onboarding") {
    updatePayload.onboarding_step =
      extractOnboardingStepFromReturnTo(onboardingReturnTo);
  }

  if (isMarketplaceFlow) {
    updatePayload.install_source =
      normalizeString(existingRestaurant?.install_source) || "clover_marketplace";
    updatePayload.onboarding_completed = true;
    updatePayload.onboarding_step = 8;

    if (!isPaidSubscriptionStatus(existingRestaurant?.subscription_status)) {
      updatePayload.subscription_plan = "minimal";
      updatePayload.subscription_status = "trial";
      updatePayload.trial_ends_at = buildMarketplaceTrialEndsAtIso();
    }
  }

  Object.assign(
    updatePayload,
    mapMerchantProfileToRestaurantFields(
      (existingRestaurant as Record<string, unknown> | null) ?? null,
      merchantProfile,
      isMarketplaceFlow
    )
  );

  const { error: updateError } = await admin
    .from("restaurants")
    .update(updatePayload)
    .eq("id", restaurantId);

  if (updateError) {
    throw updateError;
  }

  logInfo("oauth_connected_saved", {
    requestId,
    restaurantId,
    merchantId,
  });

  if (!existingRestaurant?.website_slug) {
    try {
      await ensureRestaurantWebsiteSlug(admin, restaurantId);
    } catch (error) {
      Sentry.captureException(error, {
        extra: {
          requestId,
          restaurantId,
          merchantId,
        },
      });
      console.error("Failed to ensure website slug after Clover connect:", error);
    }
  }

  if (isSwitchFlow && switchId) {
    const { error: switchUpdateError } = await admin
      .from("restaurant_pos_switches")
      .update({
        status: "syncing_target_menu",
        error: null,
        authorization_completed_at: nowIso,
      })
      .eq("id", switchId)
      .eq("restaurant_id", restaurantId)
      .eq("to_provider", "clover")
      .in("status", ["awaiting_auth", "syncing_target_menu"]);

    if (switchUpdateError) {
      throw switchUpdateError;
    }
  }

  fetch(`${getAppBaseUrl()}/api/menu/scrape`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      isSwitchFlow
        ? {
            restaurantId,
            posType: "clover",
            requireActiveProvider: false,
            switchId,
          }
        : { restaurantId }
    ),
  }).catch((error) => {
    Sentry.captureException(error);
    console.error("Failed to trigger Clover menu sync:", error);

    if (isSwitchFlow && switchId) {
      void (async () => {
        await admin
          .from("restaurant_pos_switches")
          .update({
            status: "failed",
            error: "Failed to trigger Clover menu sync",
            completed_at: new Date().toISOString(),
          })
          .eq("id", switchId);
      })();
    }
  });

  return {
    flow,
    switchId,
    onboardingReturnTo,
    isMarketplaceFlow,
    installSource: normalizeString(existingRestaurant?.install_source) || null,
    orderingSiteType:
      typeof updatePayload.ordering_site_type === "string"
        ? updatePayload.ordering_site_type
        : null,
    subscriptionStatus:
      (typeof updatePayload.subscription_status === "string"
        ? updatePayload.subscription_status
        : existingRestaurant?.subscription_status) || null,
  };
}
