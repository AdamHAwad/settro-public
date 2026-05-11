import { NextRequest, NextResponse } from "next/server";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import { createClient } from "@/lib/supabase/server";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import * as Sentry from "@sentry/nextjs";

const SETTRO_API_URL = getBackendApiBaseUrl();

export async function POST(request: NextRequest) {
  try {
    const internalApiKey = String(process.env.INTERNAL_API_KEY || "").trim();
    if (!internalApiKey) {
      return NextResponse.json(
        { error: "Missing INTERNAL_API_KEY for website crawl proxy" },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      body?.restaurantId
    );

    if (!membership?.restaurantId) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    const response = await fetch(`${SETTRO_API_URL}/onboarding/website-crawl/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": internalApiKey,
      },
      body: JSON.stringify({
        restaurantId: membership.restaurantId,
        requestedByUserId: user.id,
        websiteUrl: body?.websiteUrl,
        purpose: body?.purpose,
        force: body?.force,
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return NextResponse.json(
        { error: payload?.error || "Failed to start website crawl" },
        { status: response.status }
      );
    }

    return NextResponse.json(payload, { status: response.status });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to start website crawl",
      },
      { status: 500 }
    );
  }
}
