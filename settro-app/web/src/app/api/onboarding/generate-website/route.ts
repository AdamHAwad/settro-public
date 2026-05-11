import { NextRequest, NextResponse } from "next/server";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import { createClient } from "@/lib/supabase/server";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import * as Sentry from "@sentry/nextjs";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

const SETTRO_API_URL = getBackendApiBaseUrl();

export async function POST(request: NextRequest) {
  try {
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

    const payload = {
      ...body,
      restaurantId: membership.restaurantId,
    };

    // Proxy the request to the backend API
    const response = await fetch(
      `${SETTRO_API_URL}/onboarding/generate-website`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      logMobileFlowEvent(
        "onboarding_generate_website_failed_upstream",
        buildMobileFlowLogContext(request, {
          userId: user.id,
          restaurantId: membership.restaurantId,
          status: response.status,
        }),
        "warn"
      );
      return NextResponse.json(
        { error: data.error || "Failed to generate website" },
        { status: response.status }
      );
    }

    logMobileFlowEvent(
      "onboarding_generate_website_started",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: membership.restaurantId,
      })
    );

    return NextResponse.json(data);
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "onboarding_generate_website_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate website",
      },
      { status: 500 }
    );
  }
}
