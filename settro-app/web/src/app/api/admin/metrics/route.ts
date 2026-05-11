import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getAdminSession } from "@/lib/admin-auth";
import { getAdminMetricsDashboard } from "@/lib/admin/metrics";

export async function GET() {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = await getAdminMetricsDashboard();
    return NextResponse.json(payload);
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to load admin metrics" },
      { status: 500 }
    );
  }
}
