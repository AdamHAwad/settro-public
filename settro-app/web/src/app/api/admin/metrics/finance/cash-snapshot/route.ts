import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import {
  createCashSnapshot,
  validateCreateCashSnapshot,
} from "@/lib/admin/metrics";

export async function POST(request: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body: unknown = await request.json();
    const parsed = validateCreateCashSnapshot(body);

    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const row = await createCashSnapshot(parsed.value, session.username);

    await logAdminAction(
      {
        admin_username: session.username,
        action_type: "settings_change",
        resource_type: "metrics_finance_cash_snapshot",
        resource_id: String(row.id || ""),
        details: {
          as_of_at: parsed.value.as_of_at,
          cash_balance_cents: parsed.value.cash_balance_cents,
        },
      },
      request
    );

    return NextResponse.json({ success: true, data: row }, { status: 201 });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to create cash snapshot" },
      { status: 500 }
    );
  }
}
