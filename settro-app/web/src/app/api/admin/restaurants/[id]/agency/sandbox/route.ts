import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import { getAgencyBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";

const AGENCY_BASE_URL = getAgencyBaseUrl();
const AGENCY_INTERNAL_API_KEY = process.env.AGENCY_INTERNAL_API_KEY || "";
const COMPLIANCE_V2_ENABLED = String(process.env.AGENCY_A2P_COMPLIANCE_V2_ENABLED || "false") === "true";

async function requireAdmin() {
  const session = await getAdminSession();
  return session;
}

function getAgencyHeaders(correlationId: string) {
  if (!AGENCY_INTERNAL_API_KEY) {
    throw new Error("Missing AGENCY_INTERNAL_API_KEY for admin sandbox proxy");
  }
  return {
    Authorization: `Bearer ${AGENCY_INTERNAL_API_KEY}`,
    "Content-Type": "application/json",
    "x-correlation-id": correlationId,
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAdmin();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!COMPLIANCE_V2_ENABLED) {
      return NextResponse.json({
        ok: true,
        sandbox_enabled: false,
        compliance_v2_enabled: false,
        auto_submit_enabled: String(process.env.AGENCY_AUTO_SUBMIT_ENABLED || "false") === "true",
        preview: null,
        saved_preview: null,
      });
    }

    const { id } = await params;
    const correlationId = request.headers.get("x-correlation-id") || request.headers.get("x-request-id") || crypto.randomUUID();

    const response = await fetch(
      `${AGENCY_BASE_URL}/internal/sandbox/${id}`,
      {
        method: "GET",
        headers: getAgencyHeaders(correlationId),
        cache: "no-store",
      },
    );
    const payload = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: payload?.error || "Failed to load sandbox status" },
        { status: response.status },
      );
    }
    return NextResponse.json(payload);
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load sandbox status" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAdmin();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!COMPLIANCE_V2_ENABLED) {
      return NextResponse.json(
        { error: "A2P compliance v2 sandbox is disabled by AGENCY_A2P_COMPLIANCE_V2_ENABLED=false" },
        { status: 403 },
      );
    }

    const { id } = await params;
    const correlationId = request.headers.get("x-correlation-id") || request.headers.get("x-request-id") || crypto.randomUUID();

    const response = await fetch(
      `${AGENCY_BASE_URL}/internal/sandbox/${id}/simulate`,
      {
        method: "POST",
        headers: getAgencyHeaders(correlationId),
        body: JSON.stringify({}),
      },
    );
    const payload = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: payload?.error || "Failed to run sandbox simulation" },
        { status: response.status },
      );
    }

    await logAdminAction(
      {
        admin_username: session.username,
        action_type: "restaurant_update",
        resource_type: "restaurant",
        resource_id: id,
        details: {
          action: "agency_sandbox_simulation",
        },
      },
      request,
    );

    return NextResponse.json(payload);
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to run sandbox simulation" },
      { status: 500 },
    );
  }
}
