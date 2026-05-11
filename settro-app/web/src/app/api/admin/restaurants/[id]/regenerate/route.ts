import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";

const SETTRO_API_URL = getBackendApiBaseUrl();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    // Proxy the regenerate request to the backend API
    const response = await fetch(
      `${SETTRO_API_URL}/onboarding/generate-website`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          restaurantId: id,
          force: true,
          source: "admin_regenerate",
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || "Failed to regenerate website" },
        { status: response.status }
      );
    }

    // Log regeneration action
    await logAdminAction(
      {
        admin_username: session.username,
        action_type: "restaurant_regenerate",
        resource_type: "restaurant",
        resource_id: id,
        details: {
          action: "website_regeneration",
        },
      },
      request
    );

    return NextResponse.json(data);
  } catch (error) {
    Sentry.captureException(error);
    console.error("Website regeneration error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to regenerate website",
      },
      { status: 500 }
    );
  }
}
