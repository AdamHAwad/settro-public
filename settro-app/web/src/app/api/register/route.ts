import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@workos-inc/authkit-nextjs";
import {
  peekAcquisitionCookie,
  peekMcpSignupStartCookie,
  persistMcpSignupStartCookie,
} from "@/lib/acquisition/cookies";
import { sendGa4Event } from "@/lib/acquisition/ga4";
import { buildAcquisitionSnapshot } from "@/lib/acquisition/server.js";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import { bootstrapWorkOSUser } from "@/lib/auth/workos-bootstrap";
import {
  consumePendingCloverLaunchCookie,
  normalizeCloverLaunchPath,
  persistPendingCloverLaunchCookie,
} from "@/lib/auth/workos-state-cookie";
import * as Sentry from "@sentry/nextjs";
import { logCloverReviewEvent } from "@/lib/clover-review-logging";
import {
  peekCloverReviewTraceCookie,
  persistCloverReviewTraceCookie,
} from "@/lib/clover-review-trace";

async function handler(request: NextRequest) {
  let consumedPendingCloverLaunchPath: string | null = null;
  const traceId = await peekCloverReviewTraceCookie();

  try {
    const auth = await withAuth();

    if (!auth.user) {
      logCloverReviewEvent(
        "register_request",
        {
          traceId,
          authenticated: false,
        },
        "warn"
      );
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { restaurantName, referralCode, cloverLaunchPath } =
      await request.json();
    const normalizedRestaurantName =
      typeof restaurantName === "string" ? restaurantName.trim() : "";
    const normalizedReferralCode =
      typeof referralCode === "string" ? referralCode.trim().toUpperCase() : "";
    const acquisitionAttribution = await peekAcquisitionCookie();
    const verifiedAcquisition = buildAcquisitionSnapshot(
      acquisitionAttribution || {},
      process.env.MCP_ATTRIBUTION_SECRET?.trim() || ""
    );
    const verifiedAttribution = verifiedAcquisition?.attribution as
      | Record<string, unknown>
      | undefined;
    const mcpRunId =
      typeof verifiedAttribution?.mcp_run_id === "string"
        ? verifiedAttribution.mcp_run_id
        : "";
    const mcpTool =
      typeof verifiedAttribution?.mcp_tool === "string"
        ? verifiedAttribution.mcp_tool
        : undefined;
    const mcpCta =
      typeof verifiedAttribution?.mcp_cta === "string"
        ? verifiedAttribution.mcp_cta
        : undefined;

    if (!normalizedRestaurantName) {
      logCloverReviewEvent(
        "register_request",
        {
          traceId,
          authenticated: true,
          userExternalId: auth.user.externalId || null,
          hasRestaurantName: false,
          hasReferralCode: Boolean(normalizedReferralCode),
        },
        "warn"
      );
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    consumedPendingCloverLaunchPath = await consumePendingCloverLaunchCookie();
    const normalizedCloverLaunchPath =
      typeof cloverLaunchPath === "string" && cloverLaunchPath.trim()
        ? normalizeCloverLaunchPath(cloverLaunchPath)
        : consumedPendingCloverLaunchPath;
    await persistCloverReviewTraceCookie(traceId);

    logCloverReviewEvent("register_request", {
      traceId,
      authenticated: true,
      userExternalId: auth.user.externalId || null,
      hasRestaurantName: true,
      hasReferralCode: Boolean(normalizedReferralCode),
      hasAcquisitionAttribution: Boolean(acquisitionAttribution),
      verifiedMcpAttribution: verifiedAcquisition?.verifiedMcpSignature || false,
      requestCloverLaunchPath:
        typeof cloverLaunchPath === "string" && cloverLaunchPath.trim()
          ? normalizeCloverLaunchPath(cloverLaunchPath)
          : null,
      consumedPendingCloverLaunchPath,
      normalizedCloverLaunchPath,
    });

    if (
      verifiedAcquisition?.verifiedMcpSignature &&
      mcpRunId
    ) {
      const priorRunId = await peekMcpSignupStartCookie();
      if (priorRunId !== mcpRunId) {
        await sendGa4Event(
          "mcp_signup_start",
          {
            mcp_tool: mcpTool,
            mcp_run_id: mcpRunId,
            mcp_cta: mcpCta,
          },
          mcpRunId
        );
        await persistMcpSignupStartCookie(mcpRunId);
      }
    }

    const result = await bootstrapWorkOSUser(auth.user, {
      flow: "signup",
      restaurantName: normalizedRestaurantName,
      referralCode: normalizedReferralCode || undefined,
      cloverLaunchPath: normalizedCloverLaunchPath || undefined,
      cloverTraceId: traceId || undefined,
      acquisitionAttribution: acquisitionAttribution || undefined,
    });

    logCloverReviewEvent("register_result", {
      traceId,
      userExternalId: auth.user.externalId || null,
      restaurantId: result.restaurantId ?? null,
      redirectTo: result.redirectTo,
      isSubscribeRedirect:
        result.redirectTo === "/subscribe" ||
        result.redirectTo.startsWith("/subscribe?"),
    });

    return NextResponse.json({
      success: true,
      restaurantId: result.restaurantId ?? null,
      redirectTo: result.redirectTo,
    });
  } catch (error) {
    if (consumedPendingCloverLaunchPath) {
      await persistPendingCloverLaunchCookie(consumedPendingCloverLaunchPath);
    }

    logCloverReviewEvent(
      "register_error",
      {
        traceId,
        consumedPendingCloverLaunchPath,
        error: error instanceof Error ? error.message : String(error),
      },
      "error"
    );
    Sentry.captureException(error);
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  // Apply auth rate limiting (5 req/min)
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.auth);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handler(request);
}
