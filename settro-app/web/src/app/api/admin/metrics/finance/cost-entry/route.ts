import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import {
  createFinanceCostEntry,
  validateCreateFinanceCostEntry,
} from "@/lib/admin/metrics";

export async function POST(request: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body: unknown = await request.json();
    const parsed = validateCreateFinanceCostEntry(body);

    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const row = await createFinanceCostEntry(parsed.value, session.username);

    await logAdminAction(
      {
        admin_username: session.username,
        action_type: "settings_change",
        resource_type: "metrics_finance_cost_entry",
        resource_id: String(row.id || ""),
        details: {
          month: parsed.value.month,
          category: parsed.value.category,
          amount_cents: parsed.value.amount_cents,
        },
      },
      request
    );

    return NextResponse.json({ success: true, data: row }, { status: 201 });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to create finance cost entry" },
      { status: 500 }
    );
  }
}
