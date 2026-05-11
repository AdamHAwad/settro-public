import { withAuth } from "@workos-inc/authkit-nextjs";
import { NextRequest, NextResponse } from "next/server";
import { persistAcquisitionCookie } from "@/lib/acquisition/cookies";
import { bootstrapWorkOSUser } from "@/lib/auth/workos-bootstrap";
import {
  consumeWorkOSStateCookie,
  consumePendingCloverLaunchCookie,
  persistPendingCloverLaunchCookie,
  normalizeCloverLaunchPath,
} from "@/lib/auth/workos-state-cookie";
import {
  logCloverReviewEvent,
  summarizeWorkOSState,
} from "@/lib/clover-review-logging";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import {
  getOrCreateCloverReviewTraceId,
  persistCloverReviewTraceCookie,
} from "@/lib/clover-review-trace";

export async function GET(request: NextRequest) {
  const auth = await withAuth({ ensureSignedIn: true });
  const workosState = await consumeWorkOSStateCookie();
  const pendingCloverLaunchPath = await consumePendingCloverLaunchCookie();
  const queryCloverLaunchPath = request.nextUrl.searchParams.get("cloverLaunchPath");
  const state = {
    ...(workosState || {}),
    ...(workosState?.cloverLaunchPath
      ? {}
      : pendingCloverLaunchPath
        ? { cloverLaunchPath: pendingCloverLaunchPath }
        : queryCloverLaunchPath
          ? {
              cloverLaunchPath: normalizeCloverLaunchPath(queryCloverLaunchPath),
            }
          : {}),
  };
  const traceId = await getOrCreateCloverReviewTraceId({
    traceId: state.cloverTraceId || null,
    searchParams: request.nextUrl.searchParams,
  });
  state.cloverTraceId = traceId;

  logCloverReviewEvent("auth_bootstrap_entry", {
    traceId,
    userExternalId: auth.user?.externalId || null,
    queryCloverLaunchPath: queryCloverLaunchPath
      ? normalizeCloverLaunchPath(queryCloverLaunchPath)
      : null,
    pendingCloverLaunchPath,
    state: summarizeWorkOSState(state),
  });

  try {
    await persistCloverReviewTraceCookie(traceId);
    await persistAcquisitionCookie(state.acquisitionAttribution || null);
    const result = await bootstrapWorkOSUser(auth.user, state);
    logCloverReviewEvent("auth_bootstrap_result", {
      traceId,
      redirectTo: result.redirectTo,
      restaurantId: result.restaurantId ?? null,
      isSubscribeRedirect:
        result.redirectTo === "/subscribe" ||
        result.redirectTo.startsWith("/subscribe?"),
    });
    return NextResponse.redirect(new URL(result.redirectTo, getAppBaseUrl()));
  } catch (error) {
    if (pendingCloverLaunchPath) {
      await persistPendingCloverLaunchCookie(pendingCloverLaunchPath);
    }

    logCloverReviewEvent(
      "auth_bootstrap_error",
      {
        traceId,
        pendingCloverLaunchPath,
        error: error instanceof Error ? error.message : String(error),
      },
      "error"
    );

    throw error;
  }
}
