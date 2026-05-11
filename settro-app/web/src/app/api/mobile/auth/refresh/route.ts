import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getWorkOSPublicClient } from "@/lib/auth/workos";
import {
  extractMobileAuthError,
  refreshNativeAuthentication,
} from "@/lib/auth/mobile-native-auth.mjs";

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
    refreshToken?: string;
  };

  try {
    payload = await request.json();
  } catch {
    return errorResponse(
      "The native auth refresh request body must be valid JSON.",
      400,
      "invalid_json"
    );
  }

  try {
    console.info(
      "Native mobile refresh request received hasRefreshToken=%s",
      typeof payload.refreshToken === "string" && payload.refreshToken.trim().length > 0
    );

    const response = await refreshNativeAuthentication({
      workos: getWorkOSPublicClient(),
      refreshToken: payload.refreshToken,
    });

    return NextResponse.json(response, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const resolved = extractMobileAuthError(
      error,
      "mobile_auth_refresh_failed",
      "Failed to refresh the native session."
    );

    if (resolved.status >= 500) {
      Sentry.captureException(error);
    }

    console.error(
      "Native mobile refresh failed status=%s code=%s hasRefreshToken=%s",
      resolved.status,
      resolved.code,
      typeof payload.refreshToken === "string" && payload.refreshToken.trim().length > 0,
      error
    );

    return errorResponse(resolved.message, resolved.status, resolved.code);
  }
}
