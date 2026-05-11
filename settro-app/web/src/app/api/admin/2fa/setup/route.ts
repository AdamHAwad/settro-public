import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { start2FASetup, log2FAAuditEvent, get2FAStatus } from "@/lib/admin-2fa";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

export async function POST(request: NextRequest) {
  // Apply auth rate limiting
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.auth);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check if 2FA is already enabled
    const status = await get2FAStatus();
    if (status.enabled) {
      return NextResponse.json(
        { error: "2FA is already enabled. Disable it first to set up new 2FA." },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] ||
                      request.headers.get("x-real-ip") ||
                      "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    const setupData = await start2FASetup(session.username);

    await log2FAAuditEvent("setup_started", ipAddress, userAgent);

    return NextResponse.json({
      qrCodeDataUrl: setupData.qrCodeDataUrl,
      secret: setupData.secret,
      backupCodes: setupData.backupCodes,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("2FA setup error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
