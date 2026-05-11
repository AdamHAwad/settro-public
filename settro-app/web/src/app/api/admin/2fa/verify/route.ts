import { NextRequest, NextResponse } from "next/server";
import { verify2FACode, log2FAAuditEvent } from "@/lib/admin-2fa";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

/**
 * Verify 2FA code during login flow.
 * This endpoint is called after password verification but before
 * the full session is established.
 */
export async function POST(request: NextRequest) {
  // Apply strict auth rate limiting (5 req/min)
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.auth);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    // Check for pending 2FA cookie (set after password verification)
    const pending2FACookie = request.cookies.get("settro_admin_2fa_pending");
    if (!pending2FACookie?.value) {
      return NextResponse.json(
        { error: "No pending 2FA verification" },
        { status: 401 }
      );
    }

    const { code } = await request.json();

    if (!code || typeof code !== "string") {
      return NextResponse.json(
        { error: "Verification code is required" },
        { status: 400 }
      );
    }

    // Normalize code (remove spaces, uppercase for backup codes)
    const normalizedCode = code.replace(/\s/g, "").toUpperCase();

    // Validate code format (6 digits for TOTP, 8 alphanumeric for backup)
    const isTotpFormat = /^\d{6}$/.test(normalizedCode);
    const isBackupFormat = /^[A-Z0-9]{8}$/.test(normalizedCode);

    if (!isTotpFormat && !isBackupFormat) {
      return NextResponse.json(
        { error: "Invalid code format" },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] ||
                      request.headers.get("x-real-ip") ||
                      "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    const result = await verify2FACode(normalizedCode);

    if (result.success) {
      if (result.isBackupCode) {
        await log2FAAuditEvent("backup_code_used", ipAddress, userAgent);
      } else {
        await log2FAAuditEvent("verify_success", ipAddress, userAgent);
      }

      // Return success - the login route will complete the session
      const response = NextResponse.json({
        success: true,
        isBackupCode: result.isBackupCode,
      });

      // Clear the pending 2FA cookie
      response.cookies.delete("settro_admin_2fa_pending");

      return response;
    } else {
      await log2FAAuditEvent("verify_failed", ipAddress, userAgent);
      // Add delay to prevent brute force
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return NextResponse.json(
        { error: "Invalid verification code" },
        { status: 401 }
      );
    }
  } catch (error) {
    Sentry.captureException(error);
    console.error("2FA verify error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
