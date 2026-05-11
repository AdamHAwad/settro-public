import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import * as Sentry from "@sentry/nextjs";

const STATUS_MESSAGES: Record<string, string> = {
  received: "Request received and awaiting queue processing.",
  queued: "Request queued for deletion processing.",
  processing: "Deletion processing is in progress.",
  completed: "Deletion request completed.",
  no_data_found: "No matching data was found for this request.",
  failed: "Deletion request failed. Please contact support and provide your confirmation code.",
};

interface RouteParams {
  params: Promise<{ requestId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { requestId } = await params;
    const confirmationCode = request.nextUrl.searchParams.get("code");

    const supabase = createAdminClient();
    const { data: record, error } = await supabase
      .from("meta_data_deletion_requests")
      .select(
        "id, confirmation_code, status, created_at, completed_at, result_summary"
      )
      .eq("id", requestId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!record) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    const hasValidCode =
      typeof confirmationCode === "string" &&
      confirmationCode.length > 0 &&
      confirmationCode === record.confirmation_code;

    return NextResponse.json(
      {
        request_id: record.id,
        status: record.status,
        created_at: record.created_at,
        completed_at: record.completed_at,
        message: hasValidCode
          ? STATUS_MESSAGES[record.status] || "Request status available"
          : "Request status available. Provide your confirmation code for full details.",
        result_summary: hasValidCode ? record.result_summary || null : null,
      },
      { status: 200 }
    );
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to fetch deletion request status" },
      { status: 500 }
    );
  }
}
