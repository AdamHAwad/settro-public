import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import { parsePosConnectState } from "@/lib/pos-connect-state";
import { findRestaurantByCloverMerchantId } from "@/lib/clover-marketplace";
import {
  exchangeCloverLowTrustPkceToken,
  finalizeCloverConnection,
  getCloverMobileRedirectUrl,
} from "@/lib/clover-oauth";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

function normalizeNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requestIdFromPlatform() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
}

export async function POST(request: NextRequest) {
  const requestId = requestIdFromPlatform();

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const body = await request.json().catch(() => ({}));
    const code = normalizeNonEmptyString(body?.code);
    const state = normalizeNonEmptyString(body?.state);
    const merchantId =
      normalizeNonEmptyString(body?.merchantId) ||
      normalizeNonEmptyString(body?.merchant_id);
    const callbackClientId =
      normalizeNonEmptyString(body?.clientId) ||
      normalizeNonEmptyString(body?.client_id);
    const codeVerifier = normalizeNonEmptyString(body?.code_verifier);

    if (!code || !state || !merchantId || !codeVerifier) {
      return errorResponse(
        "Missing code, state, merchant_id, or code_verifier.",
        400,
        "invalid_request"
      );
    }

    let parsedState;
    try {
      parsedState = parsePosConnectState(state);
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code || "invalid_state")
          : "invalid_state";
      return errorResponse(
        error instanceof Error ? error.message : "Invalid Clover state.",
        400,
        code
      );
    }

    if (parsedState.provider !== "clover") {
      return errorResponse(
        "Clover completion only accepts Clover state.",
        400,
        "invalid_pos_provider"
      );
    }

    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      parsedState.restaurantId
    );
    if (!membership?.restaurantId) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const linkedRestaurant = await findRestaurantByCloverMerchantId(merchantId);
    if (linkedRestaurant && linkedRestaurant.id !== parsedState.restaurantId) {
      return errorResponse(
        "This Clover merchant is already connected to another restaurant.",
        409,
        "merchant_linked_elsewhere"
      );
    }

    const configuredClientId = process.env.CLOVER_APP_ID;
    if (!configuredClientId) {
      return errorResponse(
        "Clover app not configured.",
        500,
        "app_not_configured"
      );
    }

    if (callbackClientId && callbackClientId !== configuredClientId) {
      console.warn("[CloverOAuth] mobile_complete_client_id_mismatch", {
        requestId,
        callbackClientId,
        configuredClientId,
        restaurantId: parsedState.restaurantId,
        merchantId,
      });
    }

    logMobileFlowEvent(
      "mobile_clover_connect_complete_started",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: parsedState.restaurantId,
        flow: parsedState.flow,
        merchantId,
        requestId,
      })
    );

    const tokenData = await exchangeCloverLowTrustPkceToken({
      code,
      clientId: configuredClientId,
      codeVerifier,
      redirectUri: getCloverMobileRedirectUrl(),
      requestId,
    });

    const accessToken = normalizeNonEmptyString(tokenData?.access_token);
    const refreshToken = normalizeNonEmptyString(tokenData?.refresh_token);
    if (!accessToken || !refreshToken) {
      return errorResponse(
        "Clover token exchange returned no tokens.",
        500,
        "clover_token_exchange_failed"
      );
    }

    await finalizeCloverConnection({
      restaurantId: parsedState.restaurantId,
      merchantId,
      accessToken,
      refreshToken,
      accessTokenExpiration: tokenData?.access_token_expiration ?? null,
      refreshTokenExpiration: tokenData?.refresh_token_expiration ?? null,
      flow: parsedState.flow,
      switchId: parsedState.switchId,
      returnTo: parsedState.returnTo,
      requestId,
    });

    logMobileFlowEvent(
      "mobile_clover_connect_complete_succeeded",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: parsedState.restaurantId,
        flow: parsedState.flow,
        merchantId,
        requestId,
      })
    );

    return NextResponse.json({
      provider: "clover",
      flow: parsedState.flow,
      switchId: parsedState.switchId,
    });
  } catch (error) {
    Sentry.captureException(error, {
      extra: {
        requestId,
      },
    });
    logMobileFlowEvent(
      "mobile_clover_connect_complete_failed",
      {
        ...buildMobileFlowLogContext(request),
        requestId,
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return errorResponse(
      "Failed to complete Clover connection",
      500,
      "mobile_clover_connect_complete_failed"
    );
  }
}
