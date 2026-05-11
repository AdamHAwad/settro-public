import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

const MAX_PLACE_ID_LENGTH = 255;

type ForwardNumberSource = "places_new" | "places_legacy" | "places_client" | null;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

function normalizeUsForwardNumber(value: unknown): string | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");

  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }
  return null;
}

function resolveGooglePlacesApiKey(): string {
  return (
    process.env.GOOGLE_PLACES_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    ""
  );
}

async function fetchSuggestedForwardNumberFromPlaces(
  placeId: string,
  apiKey: string
): Promise<{ suggestedForwardNumber: string | null; forwardNumberSource: ForwardNumberSource }> {
  try {
    const newApiResponse = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?fields=nationalPhoneNumber,internationalPhoneNumber`,
      {
        method: "GET",
        headers: {
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "nationalPhoneNumber,internationalPhoneNumber",
          "Content-Type": "application/json",
        },
      }
    );

    if (newApiResponse.ok) {
      const payload = await newApiResponse.json().catch(() => ({} as Record<string, unknown>));
      const normalizedFromNewApi =
        normalizeUsForwardNumber(payload?.internationalPhoneNumber) ||
        normalizeUsForwardNumber(payload?.nationalPhoneNumber);
      if (normalizedFromNewApi) {
        return {
          suggestedForwardNumber: normalizedFromNewApi,
          forwardNumberSource: "places_new",
        };
      }
    }
  } catch {
    // Best-effort lookup only. Place ID persistence should not fail due to phone lookup.
  }

  try {
    const legacyResponse = await fetch(
      `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(
        placeId
      )}&fields=formatted_phone_number,international_phone_number&key=${encodeURIComponent(apiKey)}`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (legacyResponse.ok) {
      const payload = await legacyResponse.json().catch(() => ({} as Record<string, any>));
      const normalizedFromLegacy =
        normalizeUsForwardNumber(payload?.result?.international_phone_number) ||
        normalizeUsForwardNumber(payload?.result?.formatted_phone_number);
      if (normalizedFromLegacy) {
        return {
          suggestedForwardNumber: normalizedFromLegacy,
          forwardNumberSource: "places_legacy",
        };
      }
    }
  } catch {
    // Best-effort lookup only. Place ID persistence should not fail due to phone lookup.
  }

  return {
    suggestedForwardNumber: null,
    forwardNumberSource: null,
  };
}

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
    const restaurantId = String(body?.restaurantId || "").trim();
    const placeId = String(body?.placeId || "").trim();
    const clientSuggestedForwardNumber = normalizeUsForwardNumber(
      body?.clientSuggestedForwardNumber
    );

    if (!restaurantId || typeof restaurantId !== "string" || !isUuid(restaurantId)) {
      return NextResponse.json({ error: "restaurantId required" }, { status: 400 });
    }

    if (!placeId || placeId.length > MAX_PLACE_ID_LENGTH) {
      return NextResponse.json({ error: "placeId required" }, { status: 400 });
    }

    const admin = createAdminClient();

    const { data: membership } = await admin
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .eq("restaurant_id", restaurantId)
      .limit(1)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const { data: restaurant, error: restaurantError } = await admin
      .from("restaurants")
      .select("id, primary_forward_number")
      .eq("id", restaurantId)
      .limit(1)
      .maybeSingle();

    if (restaurantError || !restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    let suggestedForwardNumber: string | null = null;
    let forwardNumberSource: ForwardNumberSource = null;
    const googlePlacesApiKey = resolveGooglePlacesApiKey();

    if (googlePlacesApiKey) {
      const lookup = await fetchSuggestedForwardNumberFromPlaces(placeId, googlePlacesApiKey);
      suggestedForwardNumber = lookup.suggestedForwardNumber;
      forwardNumberSource = lookup.forwardNumberSource;
    }

    if (!suggestedForwardNumber && clientSuggestedForwardNumber) {
      suggestedForwardNumber = clientSuggestedForwardNumber;
      forwardNumberSource = "places_client";
    }

    const hasExistingForwardNumber = String(restaurant.primary_forward_number || "").trim().length > 0;
    const persistedForwardNumber = !hasExistingForwardNumber && Boolean(suggestedForwardNumber);
    const updatePayload: { google_place_id: string; primary_forward_number?: string } = {
      google_place_id: placeId,
    };

    if (persistedForwardNumber && suggestedForwardNumber) {
      updatePayload.primary_forward_number = suggestedForwardNumber;
    }

    const { error } = await admin
      .from("restaurants")
      .update(updatePayload)
      .eq("id", restaurantId);

    if (error) {
      logMobileFlowEvent(
        "onboarding_place_id_failed_update",
        {
          ...buildMobileFlowLogContext(request, {
            userId: user.id,
            restaurantId,
            placeId,
          }),
          error: summarizeErrorForLogs(error),
        },
        "error"
      );
      console.error("Error saving Place ID:", error);
      return NextResponse.json({ error: "Failed to save Place ID" }, { status: 500 });
    }

    logMobileFlowEvent(
      "onboarding_place_id_saved",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId,
        placeId,
        suggestedForwardNumber,
        forwardNumberSource,
        persistedForwardNumber,
      })
    );

    return NextResponse.json({
      success: true,
      suggestedForwardNumber,
      forwardNumberSource,
      persistedForwardNumber,
    });
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "onboarding_place_id_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return NextResponse.json({ error: "Failed to save Place ID" }, { status: 500 });
  }
}
