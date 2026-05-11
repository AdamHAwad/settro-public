import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, verifyAdminCredentials } from "@/lib/admin-auth";
import { disable2FA, log2FAAuditEvent, get2FAStatus } from "@/lib/admin-2fa";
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

    const { password } = await request.json();

    if (!password) {
      return NextResponse.json(
        { error: "Password is required to disable 2FA" },
        { status: 400 }
      );
    }

    // Verify password before disabling
    const isValidPassword = verifyAdminCredentials(session.username, password);
    if (!isValidPassword) {
      // Add delay to prevent brute force
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return NextResponse.json(
        { error: "Invalid password" },
        { status: 401 }
      );
    }

    // Check if 2FA is even enabled
    const status = await get2FAStatus();
    if (!status.enabled) {
      return NextResponse.json(
        { error: "2FA is not enabled" },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] ||
                      request.headers.get("x-real-ip") ||
                      "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    await disable2FA();
    await log2FAAuditEvent("disabled", ipAddress, userAgent);

    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("2FA disable error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
