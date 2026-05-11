import { NextRequest, NextResponse } from "next/server";
import {
  appendMobileAuthCallbackParams,
} from "@/lib/auth/mobile-callback-target.mjs";
import { parseNativeWorkOSState } from "@/lib/auth/mobile-native-auth.mjs";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeCallbackTarget,
} from "@/lib/mobile-flow-logging";

function invalidCallbackResponse(message: string) {
  return new NextResponse(message, {
    status: 400,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

export async function GET(request: NextRequest) {
  const callbackState = parseNativeWorkOSState(
    request.nextUrl.searchParams.get("state")
  );

  if (!callbackState) {
    logMobileFlowEvent(
      "native_auth_pkce_callback_invalid_state",
      buildMobileFlowLogContext(request, {
        callbackTarget: null,
        traceId: null,
        hasCode: request.nextUrl.searchParams.has("code"),
        error: request.nextUrl.searchParams.get("error"),
      }),
      "error"
    );
    return invalidCallbackResponse(
      "Missing a valid native auth state for mobile sign-in."
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error");
  const errorDescription =
    request.nextUrl.searchParams.get("error_description");

  logMobileFlowEvent(
    "native_auth_pkce_callback_received",
    buildMobileFlowLogContext(request, {
      callbackTarget: summarizeCallbackTarget(callbackState.callbackTarget),
      traceId: callbackState.traceId ?? null,
      mode: callbackState.mode,
      hasCode: Boolean(code),
      hasError: Boolean(error || errorDescription),
      error: error ?? null,
    })
  );

  return NextResponse.redirect(
    appendMobileAuthCallbackParams(callbackState.callbackTarget, {
      code,
      state: callbackState.transactionState,
      auth_state: request.nextUrl.searchParams.get("state"),
      error,
      error_description: errorDescription,
    }),
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
