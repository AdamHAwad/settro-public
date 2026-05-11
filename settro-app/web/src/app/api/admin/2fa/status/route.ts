import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { get2FAStatus } from "@/lib/admin-2fa";
import * as Sentry from "@sentry/nextjs";

export async function GET() {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const status = await get2FAStatus();
    return NextResponse.json(status);
  } catch (error) {
    Sentry.captureException(error);
    console.error("2FA status error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
