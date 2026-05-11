import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import { encodePosConnectState, parsePosConnectState } from "@/lib/pos-connect-state";
import { appendMobileAuthCallbackParams } from "@/lib/auth/mobile-callback-target.mjs";
import { findRestaurantByCloverMerchantId } from "@/lib/clover-marketplace";
import { finalizeCloverConnection } from "@/lib/clover-oauth";
import * as Sentry from "@sentry/nextjs";
import {
  getCloverReviewTraceIdFromSearchParams,
  logCloverReviewEvent,
  normalizeCloverReviewTraceId,
} from "@/lib/clover-review-logging";
import {
  getOrCreateCloverReviewTraceId,
  persistCloverReviewTraceCookie,
} from "@/lib/clover-review-trace";

function logInfo(message: string, extra?: Record<string, unknown>) {
  console.info(`[CloverOAuth] ${message}`, extra || {});
}

function logWarn(message: string, extra?: Record<string, unknown>) {
  console.warn(`[CloverOAuth] ${message}`, extra || {});
}

function getCloverEnvironment(): "sandbox" | "production" {
  const raw = String(process.env.CLOVER_ENVIRONMENT || "").toLowerCase().trim();
  if (raw === "sandbox") return "sandbox";
  if (raw === "production") return "production";
  if (process.env.NODE_ENV === "production") return "production";
  return "sandbox";
}

function getCloverApiBaseUrl(): string {
  return getCloverEnvironment() === "sandbox"
    ? "https://apisandbox.dev.clover.com"
    : "https://api.clover.com";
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
    ].filter((v) => typeof v === "string" && v.trim().length > 0) as string[];
    if (candidates.length > 0) return candidates[0];
    // Fall back to a compact JSON string if it doesn't contain known keys.
    try {
      return JSON.stringify(payload).slice(0, 300);
    } catch {
      // ignore
    }
  }

  const trimmed = String(raw || "").trim();
  if (!trimmed) return "unknown";
  return trimmed.slice(0, 300);
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function exchangeCloverTokenWithRetry({
  code,
  clientId,
  clientSecret,
  redirectUri,
  requestId,
}: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  requestId: string;
}): Promise<any> {
  const env = getCloverEnvironment();
  const primaryBase = getCloverApiBaseUrl(); // docs table: apisandbox/api.*
  async function postToken(baseUrl: string, attempt: number) {
    const url = `${baseUrl}/oauth/v2/token`;

    // Clover docs: high-trust apps post JSON (client_id/client_secret/code) to /oauth/v2/token.
    // IMPORTANT: auth codes are single-use; do not probe with multiple formats unless forced (415).
    logInfo("token_exchange_request", { requestId, env, baseUrl, attempt });
    let resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        // Many OAuth servers accept (or require) grant_type even if docs omit it.
        // Including it is safe and improves compatibility with stricter implementations.
        grant_type: "authorization_code",
      }),
    });

    let raw = await resp.text().catch(() => "");
    let json = safeJsonParse(raw);

    // If Clover rejects JSON (unexpected per docs), retry once with form encoding.
    if (!resp.ok && resp.status === 415) {
      const formBody = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
      }).toString();

      resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: formBody,
      });
      raw = await resp.text().catch(() => "");
      json = safeJsonParse(raw);
    }

    if (resp.ok) return { ok: true as const, json: json || {}, status: resp.status };

    const details = extractCloverOAuthErrorDetails(json, raw);
    logWarn("token_exchange_response_error", {
      requestId,
      env,
      baseUrl,
      status: resp.status,
      details,
    });
    return { ok: false as const, status: resp.status, details, json, raw };
  }

  // Docs are consistent: sandbox token endpoint is `apisandbox.dev.clover.com`, production is `api.*`.
  // Do not try "fallback hosts" on validate-code errors because that burns the single-use auth code.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = await postToken(primaryBase, attempt);
    if (result.ok) return result.json;

    // Retry only on transient failures (rate limit / server errors).
    if ((result.status === 429 || result.status >= 500) && attempt < 3) {
      Sentry.captureMessage("Clover token exchange transient failure (retrying)", {
        level: "warning",
        extra: { status: result.status, attempt, baseUrl: primaryBase, env },
      });
      await sleep(250 * attempt);
      continue;
    }

    const err = new Error(`Clover token exchange failed (${result.status}): ${result.details}`);
    (err as any).status = result.status;
    (err as any).details = result.details;
    (err as any).raw = result.raw ? String(result.raw).slice(0, 300) : "";
    (err as any).baseUrl = primaryBase;
    throw err;
  }

  // Unreachable.
  return {};
}

export async function GET(request: NextRequest) {
  let traceId: string | null = null;
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const merchantId = searchParams.get("merchant_id") || searchParams.get("merchantId");
    const callbackClientId = searchParams.get("client_id") || searchParams.get("clientId");

    const parsedState = state ? parsePosConnectState(String(state)) : null;
    traceId = await getOrCreateCloverReviewTraceId({
      traceId:
        parsedState?.cloverTraceId ||
        getCloverReviewTraceIdFromSearchParams(searchParams) ||
        normalizeCloverReviewTraceId(
          request.cookies.get("settro-clover-review-trace")?.value
        ),
      searchParams,
    });
    await persistCloverReviewTraceCookie(traceId);
    const restaurantId = parsedState?.restaurantId || null;
    const requestId =
      (globalThis as any)?.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    logCloverReviewEvent("callback_state_parsed", {
      traceId,
      requestId,
      merchantId,
      restaurantId,
      hasCode: Boolean(code),
      hasState: Boolean(state),
      flow: parsedState?.flow || null,
      returnTo: parsedState?.returnTo || null,
      retryAttempt: parsedState?.retryAttempt || 0,
    });

    if (!code || !restaurantId || !merchantId) {
      logCloverReviewEvent(
        "callback_missing_required_params",
        {
          traceId,
          requestId,
          merchantId,
          restaurantId,
          hasCode: Boolean(code),
          hasState: Boolean(state),
        },
        "warn"
      );
      return NextResponse.json(
        { error: "Missing code, state, or merchant_id" },
        { status: 400 }
      );
    }

    const linkedRestaurant = await findRestaurantByCloverMerchantId(
      String(merchantId)
    );
    if (linkedRestaurant && linkedRestaurant.id !== restaurantId) {
      const conflictUrl = new URL("/clover/launch", getAppBaseUrl());
      conflictUrl.searchParams.set("merchant_id", String(merchantId));
      conflictUrl.searchParams.set("state", String(state || ""));
      conflictUrl.searchParams.set("cloverTrace", traceId);
      if (callbackClientId) {
        conflictUrl.searchParams.set("client_id", callbackClientId);
      }

      logWarn("callback_conflict_linked_elsewhere", {
        requestId,
        restaurantId,
        merchantId,
        linkedRestaurantId: linkedRestaurant.id,
      });
      logCloverReviewEvent(
        "callback_conflict_linked_elsewhere",
        {
          traceId,
          requestId,
          restaurantId,
          merchantId,
          linkedRestaurantId: linkedRestaurant.id,
          redirectTo: conflictUrl.toString(),
        },
        "warn"
      );

      return NextResponse.redirect(conflictUrl.toString());
    }

    const clientId = process.env.CLOVER_APP_ID;
    const clientSecret = process.env.CLOVER_APP_SECRET;
    if (!clientId || !clientSecret) {
      return NextResponse.json(
        { error: "Clover app not configured" },
        { status: 500 }
      );
    }

    if (callbackClientId && callbackClientId !== clientId) {
      logWarn("callback_client_id_mismatch", {
        requestId,
        env: getCloverEnvironment(),
        restaurantId,
        merchantId,
        callbackClientId,
        configuredClientId: clientId,
      });
    }

    const redirectUri = `${getAppBaseUrl()}/api/clover/callback`;
    logInfo("callback_received", {
      requestId,
      env: getCloverEnvironment(),
      restaurantId,
      merchantId,
      callbackClientId,
      redirectUri,
      hasCode: Boolean(code),
      flow: parsedState?.flow || "onboarding",
      retryAttempt: parsedState?.retryAttempt || 0,
    });
    logCloverReviewEvent("callback_received", {
      traceId,
      requestId,
      merchantId,
      restaurantId,
      flow: parsedState?.flow || "onboarding",
      returnTo: parsedState?.returnTo || null,
      retryAttempt: parsedState?.retryAttempt || 0,
    });

    let tokenData: any = null;
    try {
      tokenData = await exchangeCloverTokenWithRetry({
        code,
        clientId,
        clientSecret,
        redirectUri,
        requestId,
      });
    } catch (err: any) {
      // Some Clover entrypoints (notably first-time installs / dashboard launch flows)
      // can land here with a code that isn't valid for /oauth/v2/token yet.
      // We fix the first-run experience by restarting the auth-code flow once.
      const errStatus = typeof err?.status === "number" ? err.status : null;
      const errDetails = String(err?.details || "");
      const shouldRetryAuthorize =
        errStatus === 401 &&
        /failed to validate authentication code/i.test(errDetails) &&
        (parsedState?.retryAttempt || 0) < 1 &&
        Boolean(restaurantId);
      if (shouldRetryAuthorize) {
        const authorizeBase = getCloverEnvironment() === "sandbox"
          ? "https://sandbox.dev.clover.com"
          : "https://www.clover.com";
        const authUrl = new URL(`${authorizeBase}/oauth/v2/authorize`);
        authUrl.searchParams.set("client_id", clientId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set(
          "state",
          encodePosConnectState({
            restaurantId,
            provider: "clover",
            flow: parsedState?.flow || "onboarding",
            switchId: parsedState?.switchId || undefined,
            returnTo: parsedState?.returnTo || undefined,
            cloverTraceId: traceId,
            retryAttempt: 1,
          })
        );

        logWarn("token_exchange_failed_retrying_authorize", {
          requestId,
          env: getCloverEnvironment(),
          restaurantId,
          merchantId,
          status: errStatus,
          details: errDetails.slice(0, 180),
        });
        logCloverReviewEvent(
          "callback_retry_authorize",
          {
            traceId,
            requestId,
            merchantId,
            restaurantId,
            status: errStatus,
            details: errDetails.slice(0, 180),
          },
          "warn"
        );

        return NextResponse.redirect(authUrl.toString());
      }

      Sentry.captureException(err, {
        extra: {
          stage: "clover_token_exchange",
          // Never include code/secret in logs.
          status: err?.status || null,
          details: err?.details || null,
          merchantId,
          restaurantId,
          env: getCloverEnvironment(),
        },
      });

      logWarn("token_exchange_failed", {
        requestId,
        env: getCloverEnvironment(),
        status: err?.status || null,
        details: err?.details || "unknown",
        baseUrl: err?.baseUrl || null,
        restaurantId,
        merchantId,
      });
      logCloverReviewEvent(
        "callback_token_exchange_failed",
        {
          traceId,
          requestId,
          merchantId,
          restaurantId,
          status: err?.status || null,
          details: err?.details || "unknown",
        },
        "error"
      );

      return NextResponse.json(
        {
          error: "Clover token exchange failed",
          details: err?.details || "unknown",
          requestId,
          status: err?.status || null,
        },
        { status: 500 }
      );
    }

    const accessToken = tokenData?.access_token || null;
    const refreshToken = tokenData?.refresh_token || null;
    const accessExp = tokenData?.access_token_expiration || null;
    const refreshExp = tokenData?.refresh_token_expiration || null;

    if (!accessToken || !refreshToken) {
      logWarn("token_exchange_missing_tokens", {
        requestId,
        env: getCloverEnvironment(),
        restaurantId,
        merchantId,
        hasAccessToken: Boolean(accessToken),
        hasRefreshToken: Boolean(refreshToken),
      });
      return NextResponse.json(
        { error: "Clover token exchange returned no tokens" },
        { status: 500 }
      );
    }

    const flow = parsedState?.flow || "onboarding";
    const isReconnectFlow = flow === "reconnect";
    const isMarketplaceFlow = flow === "marketplace_launch";
    const switchId = parsedState?.switchId || null;
    const onboardingReturnTo = parsedState?.returnTo || "/onboarding?step=5";
    let finalizeResult;
    try {
      finalizeResult = await finalizeCloverConnection({
        restaurantId,
        merchantId,
        accessToken,
        refreshToken,
        accessTokenExpiration: accessExp,
        refreshTokenExpiration: refreshExp,
        flow,
        switchId,
        returnTo: parsedState?.returnTo,
        requestId,
      });
    } catch (error) {
      Sentry.captureException(error);
      logWarn("supabase_update_failed", { requestId, restaurantId, merchantId });
      return NextResponse.json(
        { error: "Failed to save Clover connection" },
        { status: 500 }
      );
    }

    logCloverReviewEvent("callback_connection_saved", {
      traceId,
      requestId,
      merchantId,
      restaurantId,
      flow,
      isMarketplaceFlow,
      installSource: finalizeResult.installSource,
      subscriptionStatus: finalizeResult.subscriptionStatus,
      orderingSiteType: finalizeResult.orderingSiteType,
    });

    if (parsedState?.callbackTarget) {
      const redirectTo = appendMobileAuthCallbackParams(parsedState.callbackTarget, {
        pos: "connected",
        provider: "clover",
        flow,
        switch_id: switchId || null,
      });
      logCloverReviewEvent("callback_redirect", {
        traceId,
        requestId,
        merchantId,
        restaurantId,
        flow,
        redirectTo,
      });
      return NextResponse.redirect(redirectTo);
    }

    if (flow === "onboarding") {
      const redirectTo = new URL(onboardingReturnTo, getAppBaseUrl());
      logCloverReviewEvent("callback_redirect", {
        traceId,
        requestId,
        merchantId,
        restaurantId,
        flow,
        redirectTo: redirectTo.toString(),
      });
      return NextResponse.redirect(redirectTo);
    }

    if (isMarketplaceFlow) {
      const targetUrl = new URL(
        parsedState?.returnTo || "/demo?clover=connected",
        getAppBaseUrl()
      );
      targetUrl.searchParams.set("clover", "connected");
      logCloverReviewEvent("callback_redirect", {
        traceId,
        requestId,
        merchantId,
        restaurantId,
        flow,
        redirectTo: targetUrl.toString(),
      });
      return NextResponse.redirect(targetUrl.toString());
    }

    if (isReconnectFlow) {
      const targetUrl = new URL(parsedState?.returnTo || "/settings?tab=ordering", getAppBaseUrl());
      targetUrl.searchParams.set("ordering", "pos_reconnected");
      targetUrl.searchParams.set("provider", "clover");
      logCloverReviewEvent("callback_redirect", {
        traceId,
        requestId,
        merchantId,
        restaurantId,
        flow,
        redirectTo: targetUrl.toString(),
      });
      return NextResponse.redirect(targetUrl.toString());
    }

    const targetUrl = new URL(parsedState?.returnTo || "/settings?tab=ordering", getAppBaseUrl());
    targetUrl.searchParams.set("ordering", "switch_pending");
    if (switchId) {
      targetUrl.searchParams.set("switch_id", switchId);
    }
    logCloverReviewEvent("callback_redirect", {
      traceId,
      requestId,
      merchantId,
      restaurantId,
      flow,
      redirectTo: targetUrl.toString(),
    });
    return NextResponse.redirect(targetUrl.toString());
  } catch (error) {
    logCloverReviewEvent(
      "callback_error",
      {
        traceId,
        error: error instanceof Error ? error.message : String(error),
      },
      "error"
    );
    Sentry.captureException(error);
    console.error("[CloverOAuth] callback_unhandled_error", error);
    return NextResponse.json(
      { error: "Clover OAuth callback failed" },
      { status: 500 }
    );
  }
}
