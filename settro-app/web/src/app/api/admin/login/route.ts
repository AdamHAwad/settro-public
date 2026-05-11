import { NextRequest, NextResponse } from "next/server";
import {
  verifyAdminCredentials,
  createSessionToken,
  setAdminSessionCookie,
} from "@/lib/admin-auth";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import { get2FAStatus, verify2FACode, log2FAAuditEvent } from "@/lib/admin-2fa";
import { logAdminAction } from "@/lib/admin-audit";
import * as Sentry from "@sentry/nextjs";

async function handler(request: NextRequest) {
  try {
    const { username, password, totpCode } = await request.json();

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username and password are required" },
        { status: 400 }
      );
    }

    const isValid = verifyAdminCredentials(username, password);

    if (!isValid) {
      // Log failed login attempt
      await logAdminAction(
        {
          admin_username: username || "unknown",
          action_type: "login_failed",
          details: { reason: "invalid_credentials" },
        },
        request
      );

      // Add a small delay to prevent brute force attacks
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    // Check if 2FA is enabled
    const twoFAStatus = await get2FAStatus();

    if (twoFAStatus.enabled) {
      // If no TOTP code provided, indicate 2FA is required
      if (!totpCode) {
        return NextResponse.json(
          { requires2FA: true },
          { status: 200 }
        );
      }

      // Normalize code (remove spaces, uppercase for backup codes)
      const normalizedCode = totpCode.replace(/\s/g, "").toUpperCase();

      const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] ||
                        request.headers.get("x-real-ip") ||
                        "unknown";
      const userAgent = request.headers.get("user-agent") || "unknown";

      // Verify 2FA code
      const result = await verify2FACode(normalizedCode);

      if (!result.success) {
        await log2FAAuditEvent("verify_failed", ipAddress, userAgent);
        // Add delay to prevent brute force
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return NextResponse.json(
          { error: "Invalid 2FA code" },
          { status: 401 }
        );
      }

      // Log successful verification
      if (result.isBackupCode) {
        await log2FAAuditEvent("backup_code_used", ipAddress, userAgent);
      } else {
        await log2FAAuditEvent("verify_success", ipAddress, userAgent);
      }
    }

    // Create session and set cookie
    const token = createSessionToken(username);
    await setAdminSessionCookie(token);

    // Log successful login
    await logAdminAction(
      {
        admin_username: username,
        action_type: "login",
      },
      request
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Admin login error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  // Apply auth rate limiting (5 req/min)
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.auth);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handler(request);
}
