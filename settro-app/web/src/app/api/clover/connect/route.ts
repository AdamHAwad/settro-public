import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import { createClient } from "@/lib/supabase/server";
import {
  getOwnedRestaurantMembership,
  getRestaurantMembership,
} from "@/lib/pos-switch-server";
import { buildCloverAuthorizationUrl } from "@/lib/pos-connect-authorize";
import * as Sentry from "@sentry/nextjs";
import {
  appendCloverReviewTrace,
  getCloverReviewTraceIdFromSearchParams,
  logCloverReviewEvent,
  normalizeCloverReviewTraceId,
} from "@/lib/clover-review-logging";
import {
  getOrCreateCloverReviewTraceId,
  persistCloverReviewTraceCookie,
} from "@/lib/clover-review-trace";

function logInfo(message: string, extra?: Record<string, unknown>) {
  // Railway logs: keep structured and safe (no secrets/tokens).
  console.info(`[CloverOAuth] ${message}`, extra || {});
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const traceId = await getOrCreateCloverReviewTraceId({
      traceId:
        getCloverReviewTraceIdFromSearchParams(searchParams) ||
        normalizeCloverReviewTraceId(
          request.cookies.get("settro-clover-review-trace")?.value
        ),
      searchParams,
    });
    await persistCloverReviewTraceCookie(traceId);
    const restaurantId = searchParams.get("restaurant_id") || searchParams.get("restaurantId");
    const flowParam = String(searchParams.get("flow") || "onboarding").trim().toLowerCase();
    const flow =
      flowParam === "reconnect"
        ? "reconnect"
        : flowParam === "switch"
          ? "switch"
          : flowParam === "marketplace_launch"
            ? "marketplace_launch"
            : "onboarding";
    const switchId = String(searchParams.get("switch_id") || searchParams.get("switchId") || "").trim();
    const returnTo = String(searchParams.get("return_to") || searchParams.get("returnTo") || "").trim();

    logCloverReviewEvent("connect_request", {
      traceId,
      restaurantId,
      flow,
      switchId: switchId || null,
      returnTo: returnTo || null,
    });

    if (!restaurantId) {
      logCloverReviewEvent(
        "connect_missing_restaurant_id",
        {
          traceId,
          flow,
        },
        "warn"
      );
      return NextResponse.json({ error: "restaurant_id required" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      const redirectTo = appendCloverReviewTrace("/login", traceId);
      logCloverReviewEvent("connect_redirect_login", {
        traceId,
        restaurantId,
        flow,
        redirectTo,
      });
      return NextResponse.redirect(`${getAppBaseUrl()}${redirectTo}`);
    }

    const membership =
      flow === "marketplace_launch"
        ? await getRestaurantMembership(user.id, restaurantId)
        : await getOwnedRestaurantMembership(user.id, restaurantId);
    if (!membership?.restaurant_id) {
      logCloverReviewEvent(
        "connect_membership_denied",
        {
          traceId,
          restaurantId,
          flow,
          userId: user.id,
        },
        "warn"
      );
      if (flow === "marketplace_launch") {
        return NextResponse.redirect(
          `${getAppBaseUrl()}${appendCloverReviewTrace(
            "/clover/launch?error=connect_unauthorized",
            traceId
          )}`
        );
      }

      return NextResponse.redirect(
        `${getAppBaseUrl()}${appendCloverReviewTrace(
          "/settings?tab=ordering&ordering=connect_unauthorized",
          traceId
        )}`
      );
    }

    const requestId =
      (globalThis as any)?.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const authorization = await buildCloverAuthorizationUrl({
      restaurantId,
      flow,
      switchId,
      returnTo,
      cloverTraceId: traceId,
    });

    if (!authorization.ok) {
      if (authorization.code === "app_not_configured") {
        return NextResponse.json({ error: authorization.message }, { status: 500 });
      }

      if (authorization.code === "restaurant_not_found") {
        logCloverReviewEvent(
          "connect_restaurant_not_found",
          {
            traceId,
            restaurantId,
          },
          "warn"
        );
      }

      if (authorization.code === "google_place_id_required") {
        logInfo("connect_blocked_missing_google_place_id", { requestId, restaurantId });
        logCloverReviewEvent(
          "connect_blocked_missing_google_place_id",
          {
            traceId,
            restaurantId,
          },
          "warn"
        );
      }

      return NextResponse.redirect(
        `${getAppBaseUrl()}${appendCloverReviewTrace(
          `/onboarding?error=${authorization.code}`,
          traceId
        )}`
      );
    }

    const parsedUrl = new URL(authorization.url);
    logInfo("connect_redirecting_to_authorize", {
      requestId,
      restaurantId,
      env: String(process.env.CLOVER_ENVIRONMENT || ""),
      authorizeBase: parsedUrl.origin,
      redirectUri: parsedUrl.searchParams.get("redirect_uri"),
      hasState: Boolean(parsedUrl.searchParams.get("state")),
    });
    logCloverReviewEvent("connect_redirect_authorize", {
      traceId,
      requestId,
      restaurantId,
      flow,
      returnTo: returnTo || null,
      redirectUri: parsedUrl.searchParams.get("redirect_uri"),
      authorizeBase: parsedUrl.origin,
    });

    return NextResponse.redirect(authorization.url);
  } catch (error) {
    logCloverReviewEvent(
      "connect_error",
      {
        error: error instanceof Error ? error.message : String(error),
      },
      "error"
    );
    Sentry.captureException(error);
    console.error("Clover connect error:", error);
    return NextResponse.json({ error: "Failed to start Clover OAuth" }, { status: 500 });
  }
}
