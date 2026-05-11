import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import { buildPosAuthorizationUrl } from "@/lib/pos-connect-authorize";
import { isSupportedPosProvider, type SupportedPosProvider } from "@/lib/pos-types";
import { type PosConnectFlow } from "@/lib/pos-connect-state";
import { normalizeMobileAuthCallbackTarget } from "@/lib/auth/mobile-callback-target.mjs";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeCallbackTarget,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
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

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const body = await request.json().catch(() => ({}));
    const provider = String(body?.provider || "").trim().toLowerCase();
    if (!isSupportedPosProvider(provider)) {
      return errorResponse(
        "POS provider must be Square or Clover.",
        400,
        "invalid_pos_provider"
      );
    }

    const callbackTarget = normalizeMobileAuthCallbackTarget(body?.callbackTarget);
    if (!callbackTarget) {
      return errorResponse(
        "A valid mobile callback target is required.",
        400,
        "invalid_callback_target"
      );
    }

    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      body?.restaurantId
    );
    if (!membership?.restaurantId) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const authorization = await buildPosAuthorizationUrl(
      provider as SupportedPosProvider,
      {
        restaurantId: membership.restaurantId,
        flow: normalizeFlow(body?.flow),
        switchId: body?.switchId,
        returnTo: body?.returnTo,
        callbackTarget,
        cloverTraceId: body?.cloverTraceId,
      }
    );

    if (!authorization.ok) {
      logMobileFlowEvent(
        "mobile_pos_connect_failed_validation",
        buildMobileFlowLogContext(request, {
          userId: user.id,
          restaurantId: membership.restaurantId,
          provider,
          callbackTarget: summarizeCallbackTarget(callbackTarget),
          code: authorization.code,
        }),
        "warn"
      );
      const status = authorization.code === "app_not_configured" ? 500 : 400;
      return errorResponse(authorization.message, status, authorization.code);
    }

    logMobileFlowEvent(
      "mobile_pos_connect_url_created",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: membership.restaurantId,
        provider,
        callbackTarget: summarizeCallbackTarget(callbackTarget),
        flow: normalizeFlow(body?.flow),
      })
    );

    return NextResponse.json({ url: authorization.url });
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "mobile_pos_connect_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return errorResponse(
      "Failed to start POS connection",
      500,
      "mobile_pos_connect_failed"
    );
  }
}
