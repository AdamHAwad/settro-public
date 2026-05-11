import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { decodeJwt } from "jose";
import { getWorkOSClient } from "@/lib/auth/workos";
import { resolveServerAuth } from "@/lib/auth/server-auth";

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

export async function POST() {
  try {
    console.info("Native mobile logout request received");
    const auth = await resolveServerAuth();

    if (!auth.accessToken) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const payload = decodeJwt(auth.accessToken);
    const sessionId = typeof payload.sid === "string" ? payload.sid.trim() : "";

    if (!sessionId) {
      return errorResponse(
        "The authenticated session did not include a WorkOS session id.",
        400,
        "missing_session_id"
      );
    }

    await getWorkOSClient().userManagement.revokeSession({ sessionId });

    return new NextResponse(null, {
      status: 204,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Native mobile logout failed", error);
    return errorResponse(
      "Failed to revoke the native session.",
      500,
      "mobile_auth_logout_failed"
    );
  }
}
