import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getWorkOSPublicClient } from "@/lib/auth/workos";
import {
  exchangeNativeAuthorizationCodeResponse,
  extractMobileAuthError,
  parseNativeWorkOSState,
  toNativeTokenResponse,
} from "@/lib/auth/mobile-native-auth.mjs";
import { bootstrapWorkOSUser } from "@/lib/auth/workos-bootstrap";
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
    code?: string;
    codeVerifier?: string;
    callbackTarget?: string;
    authState?: string;
  };

  try {
    payload = await request.json();
  } catch {
    return errorResponse(
      "The native auth token request body must be valid JSON.",
      400,
      "invalid_json"
    );
  }

  try {
    const nativeAuthState = payload.authState
      ? parseNativeWorkOSState(payload.authState)
      : null;

    logMobileFlowEvent(
      "native_auth_token_request",
      buildMobileFlowLogContext(request, {
        callbackTarget: summarizeCallbackTarget(payload.callbackTarget),
        codePresent:
          typeof payload.code === "string" && payload.code.trim().length > 0,
        verifierLength:
          typeof payload.codeVerifier === "string" ? payload.codeVerifier.length : 0,
        hasAuthState: Boolean(payload.authState),
        authStateValid: payload.authState ? Boolean(nativeAuthState) : null,
        mode: nativeAuthState?.mode ?? null,
        traceId: nativeAuthState?.traceId ?? null,
      })
    );

    if (payload.authState && !nativeAuthState) {
      return errorResponse(
        "The native auth state was invalid.",
        400,
        "invalid_auth_state"
      );
    }

    if (
      nativeAuthState &&
      nativeAuthState.callbackTarget !== payload.callbackTarget
    ) {
      return errorResponse(
        "The native auth state callback target did not match the token request.",
        400,
        "invalid_callback_target"
      );
    }

    const authenticationResponse = await exchangeNativeAuthorizationCodeResponse({
      workos: getWorkOSPublicClient(),
      code: payload.code,
      codeVerifier: payload.codeVerifier,
      callbackTarget: payload.callbackTarget,
    });

    if (nativeAuthState?.mode === "signup") {
      logMobileFlowEvent(
        "native_auth_signup_bootstrap_start",
        buildMobileFlowLogContext(request, {
          callbackTarget: summarizeCallbackTarget(payload.callbackTarget),
          traceId: nativeAuthState.traceId ?? null,
          hasRestaurantName: Boolean(nativeAuthState.restaurantName),
          hasReferralCode: Boolean(nativeAuthState.referralCode),
        })
      );

      const bootstrapResult = await bootstrapWorkOSUser(authenticationResponse.user, {
        flow: "signup",
        traceId: nativeAuthState.traceId,
        restaurantName: nativeAuthState.restaurantName,
        referralCode: nativeAuthState.referralCode,
        callbackTarget: nativeAuthState.callbackTarget,
      }, {
        refreshWorkOSSession: false,
        flowSource: "native_mobile_token",
      });

      logMobileFlowEvent(
        "native_auth_signup_bootstrap_succeeded",
        buildMobileFlowLogContext(request, {
          callbackTarget: summarizeCallbackTarget(payload.callbackTarget),
          traceId: nativeAuthState.traceId ?? null,
          redirectTo: bootstrapResult.redirectTo,
          restaurantId: bootstrapResult.restaurantId ?? null,
        })
      );
    }

    return NextResponse.json(toNativeTokenResponse(authenticationResponse), {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const resolved = extractMobileAuthError(
      error,
      "mobile_auth_token_failed",
      "Failed to finish native authentication."
    );

    if (resolved.status >= 500) {
      Sentry.captureException(error);
    }

    const nativeAuthState = payload.authState
      ? parseNativeWorkOSState(payload.authState)
      : null;
    logMobileFlowEvent(
      "native_auth_token_failed",
      {
        ...buildMobileFlowLogContext(request, {
          callbackTarget: summarizeCallbackTarget(payload.callbackTarget),
          codePresent:
            typeof payload.code === "string" && payload.code.trim().length > 0,
          traceId: nativeAuthState?.traceId ?? null,
          mode: nativeAuthState?.mode ?? null,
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
