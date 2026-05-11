import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

function normalizeNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

async function resolveAuthenticatedMembership() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      response: errorResponse("Unauthorized", 401, "unauthorized"),
    } as const;
  }

  const { data: membership } = await supabase
    .from("user_restaurants")
    .select("restaurant_id")
    .eq("user_id", user.id)
    .single();

  if (!membership?.restaurant_id) {
    return {
      response: errorResponse(
        "Restaurant not found",
        404,
        "restaurant_not_found"
      ),
    } as const;
  }

  return {
    userId: user.id,
    restaurantId: membership.restaurant_id,
  } as const;
}

export async function POST(request: NextRequest) {
  try {
    const membership = await resolveAuthenticatedMembership();
    if ("response" in membership) {
      return membership.response;
    }

    const body = await request.json().catch(() => ({}));
    const deviceToken = normalizeNonEmptyString(body?.deviceToken);
    const environment =
      normalizeNonEmptyString(body?.environment)?.toLowerCase() || "production";
    const deviceName = normalizeNonEmptyString(body?.deviceName);

    if (!deviceToken) {
      return errorResponse(
        "Device token is required",
        400,
        "device_token_required"
      );
    }

    if (!["sandbox", "production"].includes(environment)) {
      return errorResponse(
        "Environment must be sandbox or production",
        400,
        "invalid_environment"
      );
    }

    const admin = createAdminClient();
    const timestamp = new Date().toISOString();
    const { data, error } = await admin
      .from("mobile_device_registrations")
      .upsert(
        {
          user_id: membership.userId,
          restaurant_id: membership.restaurantId,
          platform: "ios",
          device_token: deviceToken,
          environment,
          device_name: deviceName,
          last_seen_at: timestamp,
        },
        {
          onConflict: "user_id,restaurant_id,device_token",
        }
      )
      .select(
        "id, user_id, restaurant_id, platform, device_token, environment, device_name, last_seen_at, created_at"
      )
      .single();

    if (error || !data) {
      throw new Error("Failed to register mobile device");
    }

    return NextResponse.json(
      {
        registration: {
          id: data.id,
          platform: data.platform,
          environment: data.environment,
          deviceName: data.device_name,
          lastSeenAt: data.last_seen_at,
          createdAt: data.created_at,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Mobile device registration failed", error);
    return errorResponse(
      "Failed to register mobile device",
      500,
      "mobile_device_registration_failed"
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const membership = await resolveAuthenticatedMembership();
    if ("response" in membership) {
      return membership.response;
    }

    const body = await request.json().catch(() => ({}));
    const deviceToken = normalizeNonEmptyString(body?.deviceToken);

    if (!deviceToken) {
      return errorResponse(
        "Device token is required",
        400,
        "device_token_required"
      );
    }

    const admin = createAdminClient();
    const { error } = await admin
      .from("mobile_device_registrations")
      .delete()
      .eq("user_id", membership.userId)
      .eq("restaurant_id", membership.restaurantId)
      .eq("device_token", deviceToken);

    if (error) {
      throw new Error("Failed to unregister mobile device");
    }

    return NextResponse.json(
      { success: true },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Mobile device unregister failed", error);
    return errorResponse(
      "Failed to unregister mobile device",
      500,
      "mobile_device_unregister_failed"
    );
  }
}
