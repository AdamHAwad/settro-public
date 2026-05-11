import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import { getAgencyBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";

const AGENCY_BASE_URL = getAgencyBaseUrl();
const AGENCY_INTERNAL_API_KEY = process.env.AGENCY_INTERNAL_API_KEY || "";

async function requireAdmin() {
  const session = await getAdminSession();
  return session;
}

function getAgencyHeaders(correlationId: string) {
  if (!AGENCY_INTERNAL_API_KEY) {
    throw new Error("Missing AGENCY_INTERNAL_API_KEY for admin domain proxy");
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

    const { id } = await params;
    const correlationId =
      request.headers.get("x-correlation-id") ||
      request.headers.get("x-request-id") ||
      crypto.randomUUID();

    const response = await fetch(`${AGENCY_BASE_URL}/internal/domain/${id}`, {
      method: "GET",
      headers: getAgencyHeaders(correlationId),
      cache: "no-store",
    });
    const payload = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: payload?.error || "Failed to load domain state" },
        { status: response.status },
      );
    }

    return NextResponse.json(payload);
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load domain state" },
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

    const { id } = await params;
    const correlationId =
      request.headers.get("x-correlation-id") ||
      request.headers.get("x-request-id") ||
      crypto.randomUUID();

    const response = await fetch(`${AGENCY_BASE_URL}/internal/domain/${id}/recheck`, {
      method: "POST",
      headers: getAgencyHeaders(correlationId),
      body: JSON.stringify({}),
    });
    const payload = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: payload?.error || "Failed to recheck domain state" },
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
          action: "agency_domain_recheck",
        },
      },
      request,
    );

    return NextResponse.json(payload);
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to recheck domain state" },
      { status: 500 },
    );
  }
}
