import { NextRequest, NextResponse } from "next/server";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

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
    const requestedRestaurantId = String(body?.restaurantId || "").trim();
    const logoDataUrl = String(body?.logoDataUrl || "").trim();
    if (!logoDataUrl) {
      return NextResponse.json(
        { error: "Missing logoDataUrl" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    let restaurantId = requestedRestaurantId;

    if (restaurantId) {
      const { data: membership } = await admin
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .eq("restaurant_id", restaurantId)
        .limit(1)
        .maybeSingle();
      if (!membership) {
        return NextResponse.json(
          { error: "Restaurant not found" },
          { status: 404 }
        );
      }
    } else {
      const { data: membership } = await admin
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      restaurantId = String(membership?.restaurant_id || "").trim();
      if (!restaurantId) {
        return NextResponse.json(
          { error: "Restaurant not found" },
          { status: 404 }
        );
      }
    }

    const response = await fetch(`${SETTRO_API_URL}/onboarding/upload-logo`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        restaurantId,
        logoDataUrl,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || "Failed to upload logo" },
        { status: response.status }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    Sentry.captureException(error);
    console.error("Logo upload proxy error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to upload logo",
      },
      { status: 500 }
    );
  }
}
