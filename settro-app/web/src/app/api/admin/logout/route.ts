import { NextRequest, NextResponse } from "next/server";
import { clearAdminSessionCookie, getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import * as Sentry from "@sentry/nextjs";

export async function POST(request: NextRequest) {
  try {
    // Get session before clearing to log the username
    const session = await getAdminSession();

    await clearAdminSessionCookie();

    // Log logout action
    if (session) {
      await logAdminAction(
        {
          admin_username: session.username,
          action_type: "logout",
        },
        request
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Admin logout error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
