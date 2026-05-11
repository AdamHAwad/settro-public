import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import { buildMobileCloverAuthorizationUrl } from "@/lib/pos-connect-authorize";
import { type PosConnectFlow } from "@/lib/pos-connect-state";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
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
    if (provider !== "clover") {
      return errorResponse(
        "POS provider must be Clover.",
        400,
        "invalid_pos_provider"
      );
    }

    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      body?.restaurantId
    );
    if (!membership?.restaurantId) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const authorization = await buildMobileCloverAuthorizationUrl({
      restaurantId: membership.restaurantId,
      flow: normalizeFlow(body?.flow),
      switchId: body?.switchId,
      returnTo: body?.returnTo,
      codeChallenge: body?.code_challenge,
    });

    if (!authorization.ok) {
      logMobileFlowEvent(
        "mobile_clover_connect_start_failed_validation",
        buildMobileFlowLogContext(request, {
          userId: user.id,
          restaurantId: membership.restaurantId,
          code: authorization.code,
        }),
        "warn"
      );
      const status =
        authorization.code === "app_not_configured"
          ? 500
          : authorization.code === "restaurant_not_found"
            ? 404
            : 400;
      return errorResponse(authorization.message, status, authorization.code);
    }

    logMobileFlowEvent(
      "mobile_clover_connect_start_created",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: membership.restaurantId,
        flow: normalizeFlow(body?.flow),
      })
    );

    return NextResponse.json({
      url: authorization.url,
      state: authorization.state,
    });
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "mobile_clover_connect_start_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return errorResponse(
      "Failed to start Clover connection",
      500,
      "mobile_clover_connect_start_failed"
    );
  }
}
