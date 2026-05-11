import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getWorkOSPublicClient } from "@/lib/auth/workos";
import {
  buildNativeAuthorizationUrl,
  extractMobileAuthError,
} from "@/lib/auth/mobile-native-auth.mjs";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeCallbackTarget,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json(
    { error: message, code },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(request: NextRequest) {
  let payload: {
    codeChallenge?: string;
    state?: string;
    callbackTarget?: string;
    mode?: "signin" | "signup";
    restaurantName?: string;
    referralCode?: string;
    traceId?: string;
    loginHint?: string;
  };

  try {
    payload = await request.json();
  } catch {
    return errorResponse(
      "The native auth request body must be valid JSON.",
      400,
      "invalid_json"
    );
  }

  try {
    const logContext = buildMobileFlowLogContext(request, {
      callbackTarget: summarizeCallbackTarget(payload.callbackTarget),
      mode: payload.mode ?? "signin",
      hasLoginHint:
        typeof payload.loginHint === "string" && payload.loginHint.trim().length > 0,
      hasRestaurantName:
        typeof payload.restaurantName === "string" &&
        payload.restaurantName.trim().length > 0,
      hasReferralCode:
        typeof payload.referralCode === "string" &&
        payload.referralCode.trim().length > 0,
      traceId: payload.traceId ?? null,
    });
    logMobileFlowEvent("native_auth_authorize_request", logContext);

    const url = buildNativeAuthorizationUrl({
      workos: getWorkOSPublicClient(),
      codeChallenge: payload.codeChallenge,
      state: payload.state,
      callbackTarget: payload.callbackTarget,
      mode: payload.mode,
      restaurantName: payload.restaurantName,
      referralCode: payload.referralCode,
      traceId: payload.traceId,
      loginHint: payload.loginHint,
    });

    logMobileFlowEvent("native_auth_authorize_succeeded", {
      ...logContext,
      redirectHost: new URL(url).host,
    });

    return NextResponse.json(
      { url },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    const resolved = extractMobileAuthError(
      error,
      "mobile_auth_authorize_failed",
      "Failed to start native authentication."
    );

    if (resolved.status >= 500) {
      Sentry.captureException(error);
    }

    logMobileFlowEvent(
      "native_auth_authorize_failed",
      {
        ...buildMobileFlowLogContext(request, {
          callbackTarget: summarizeCallbackTarget(payload.callbackTarget),
          mode: payload.mode ?? "signin",
          traceId: payload.traceId ?? null,
          resolvedStatus: resolved.status,
          resolvedCode: resolved.code,
          error: summarizeErrorForLogs(error),
        }),
      },
      "error"
    );

    return errorResponse(resolved.message, resolved.status, resolved.code);
  }
}
