import type { WorkOSAuthState } from "@/lib/auth/workos-state-cookie";
import type { RestaurantAccessRecord } from "@/lib/restaurant-access";

export const CLOVER_REVIEW_TRACE_QUERY_PARAM = "cloverTrace";
const APP_URL_FALLBACK = "https://settro.local";

type LogLevel = "info" | "warn" | "error";
type SearchParamsInput =
  | URLSearchParams
  | Record<string, string | string[] | undefined>
  | null
  | undefined;

function normalizeString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function normalizeCloverReviewTraceId(value: unknown): string | null {
  const normalized = normalizeString(value);
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, 128);
}

export function getCloverReviewTraceIdFromSearchParams(
  searchParams: SearchParamsInput
): string | null {
  if (!searchParams) {
    return null;
  }

  if (searchParams instanceof URLSearchParams) {
    return normalizeCloverReviewTraceId(
      searchParams.get(CLOVER_REVIEW_TRACE_QUERY_PARAM)
    );
  }

  const rawValue = searchParams[CLOVER_REVIEW_TRACE_QUERY_PARAM];
  if (Array.isArray(rawValue)) {
    return normalizeCloverReviewTraceId(rawValue[0]);
  }

  return normalizeCloverReviewTraceId(rawValue);
}

export function appendCloverReviewTrace(
  path: string,
  traceId: string | null | undefined
): string {
  const normalizedTraceId = normalizeCloverReviewTraceId(traceId);
  if (!normalizedTraceId) {
    return path;
  }

  try {
    const url = new URL(path, APP_URL_FALLBACK);
    url.searchParams.set(CLOVER_REVIEW_TRACE_QUERY_PARAM, normalizedTraceId);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return path;
  }
}

export function summarizeRestaurantAccess(
  restaurant: RestaurantAccessRecord | null | undefined
) {
  const config = toObject(restaurant?.ordering_site_config);

  return {
    restaurantId: normalizeString(restaurant?.id) || null,
    subscriptionStatus: normalizeString(restaurant?.subscription_status),
    subscriptionPlan: normalizeString(restaurant?.subscription_plan),
    onboardingCompleted: restaurant?.onboarding_completed ?? null,
    installSource: normalizeString(restaurant?.install_source),
    orderingSiteType: normalizeString(restaurant?.ordering_site_type),
    cloverMerchantId: normalizeString(restaurant?.clover_merchant_id),
    hasCloverAccessToken:
      typeof config.clover_access_token === "string" &&
      config.clover_access_token.length > 0,
  };
}

export function summarizeWorkOSState(
  state: WorkOSAuthState | null | undefined
) {
  return {
    flow: normalizeString(state?.flow),
    traceId: normalizeCloverReviewTraceId(state?.traceId || state?.cloverTraceId),
    hasRestaurantName: Boolean(normalizeString(state?.restaurantName)),
    hasReferralCode: Boolean(normalizeString(state?.referralCode)),
    hasLoginHint: Boolean(normalizeString(state?.loginHint)),
    cloverLaunchPath: normalizeString(state?.cloverLaunchPath),
    cloverTraceId: normalizeCloverReviewTraceId(state?.cloverTraceId),
  };
}

export function logCloverReviewEvent(
  event: string,
  meta: Record<string, unknown> = {},
  level: LogLevel = "info"
) {
  const payload = {
    event,
    ...meta,
  };

  if (level === "error") {
    console.error("[CloverReview]", payload);
    return;
  }

  if (level === "warn") {
    console.warn("[CloverReview]", payload);
    return;
  }

  console.info("[CloverReview]", payload);
}
