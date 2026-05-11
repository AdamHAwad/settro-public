import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { complete2FASetup, log2FAAuditEvent } from "@/lib/admin-2fa";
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

    const { code } = await request.json();

    if (!code || typeof code !== "string") {
      return NextResponse.json(
        { error: "Verification code is required" },
        { status: 400 }
      );
    }

    // Validate code format (6 digits)
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Invalid code format. Must be 6 digits." },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] ||
                      request.headers.get("x-real-ip") ||
                      "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    const success = await complete2FASetup(code);

    if (success) {
      await log2FAAuditEvent("setup_completed", ipAddress, userAgent);
      return NextResponse.json({ success: true });
    } else {
      await log2FAAuditEvent("verify_failed", ipAddress, userAgent, { context: "setup" });
      // Add delay to prevent brute force
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return NextResponse.json(
        { error: "Invalid verification code" },
        { status: 400 }
      );
    }
  } catch (error) {
    Sentry.captureException(error);
    console.error("2FA enable error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
