import { getSignInUrl, getSignUpUrl } from "@workos-inc/authkit-nextjs";
import { NextRequest, NextResponse } from "next/server";
import {
  persistPendingCloverLaunchCookie,
} from "@/lib/auth/workos-state-cookie";
import {
  peekAcquisitionCookie,
  peekMcpSignupStartCookie,
  persistAcquisitionCookie,
  persistMcpSignupStartCookie,
} from "@/lib/acquisition/cookies";
import { sendGa4Event } from "@/lib/acquisition/ga4";
import { buildAcquisitionSnapshot } from "@/lib/acquisition/server.js";
import {
  extractAttributionFields,
  hasAnyAttribution,
} from "@/lib/acquisition/shared.js";
import { logCloverReviewEvent } from "@/lib/clover-review-logging";
import {
  getOrCreateCloverReviewTraceId,
  persistCloverReviewTraceCookie,
} from "@/lib/clover-review-trace";
import {
  hasRawCloverLaunchContext,
  resolveAuthStartCloverLaunchPath,
} from "@/lib/clover-launch-context.mjs";
import {
  buildMobileAuthBootstrapReturnTo,
  normalizeMobileAuthCallbackTarget,
} from "@/lib/auth/mobile-callback-target.mjs";

function normalizeMode(value: string | null) {
  if (value === "signup") {
    return "signup";
  }

  if (value === "recovery") {
    return "recovery";
  }

  return "signin";
}

export async function GET(request: NextRequest) {
  const mode = normalizeMode(request.nextUrl.searchParams.get("mode"));
  const traceId = await getOrCreateCloverReviewTraceId({
    searchParams: request.nextUrl.searchParams,
  });
  const restaurantName = request.nextUrl.searchParams.get("restaurantName")?.trim() || undefined;
  const referralCode = request.nextUrl.searchParams.get("referralCode")?.trim() || undefined;
  const loginHint = request.nextUrl.searchParams.get("email")?.trim().toLowerCase() || undefined;
  const cloverLaunchPath = resolveAuthStartCloverLaunchPath(request.nextUrl.searchParams);
  const callbackTarget = normalizeMobileAuthCallbackTarget(
    request.nextUrl.searchParams.get("callbackTarget")
  );
  const mobileReturnTo = callbackTarget
    ? buildMobileAuthBootstrapReturnTo(callbackTarget)
    : null;
  const returnTo = mobileReturnTo || "/auth/bootstrap";
  const requestAttribution = extractAttributionFields(request.nextUrl.searchParams);
  const persistedAttribution = await peekAcquisitionCookie();
  const acquisitionAttribution = hasAnyAttribution(requestAttribution)
    ? requestAttribution
    : persistedAttribution;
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

  await persistPendingCloverLaunchCookie(cloverLaunchPath || null);
  await persistCloverReviewTraceCookie(traceId);
  await persistAcquisitionCookie(acquisitionAttribution || null);

  if (
    mode === "signup" &&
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

  if (!cloverLaunchPath && hasRawCloverLaunchContext(request.nextUrl.searchParams)) {
    logCloverReviewEvent(
      "auth_start_clover_context_missing",
      {
        traceId,
        mode,
        pathname: request.nextUrl.pathname,
        search: request.nextUrl.search,
      },
      "warn"
    );
  }

  const state = JSON.stringify({
    flow: mode,
    restaurantName,
    referralCode,
    loginHint,
    cloverLaunchPath,
    cloverTraceId: traceId,
    acquisitionAttribution: acquisitionAttribution || undefined,
    callbackTarget: callbackTarget || undefined,
  });

  const redirectUrl =
    mode === "signup"
      ? await getSignUpUrl({
          state,
          returnTo,
        })
      : await getSignInUrl({
          state,
          loginHint,
          returnTo,
        });

  logCloverReviewEvent("auth_start_redirect", {
    traceId,
    mode,
    hasRestaurantName: Boolean(restaurantName),
    hasReferralCode: Boolean(referralCode),
    hasLoginHint: Boolean(loginHint),
    cloverLaunchPath: cloverLaunchPath || null,
    callbackTarget: callbackTarget || null,
    hasAcquisitionAttribution: Boolean(acquisitionAttribution),
    verifiedMcpAttribution: verifiedAcquisition?.verifiedMcpSignature || false,
    redirectHost: new URL(redirectUrl).host,
  });

  return NextResponse.redirect(redirectUrl, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
