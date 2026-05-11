import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { hasPhoneFeatures } from "@/lib/utils";

interface PhoneRestaurant {
  id: string;
  name: string;
  twilio_number: string | null;
  twilio_number_status: string | null;
  primary_forward_number: string | null;
  subscription_plan: string | null;
}

interface PhoneStats {
  totalCalls: number;
  missedCalls: number;
  recoveredCalls: number;
  smsConversations: number;
}

function normalizeUsForwardNumber(value: unknown): string | null {
  if (value === null) return null;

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

async function getRestaurantForCurrentUser() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const { data: membership } = await supabase
    .from("user_restaurants")
    .select("restaurant_id")
    .eq("user_id", user.id)
    .single();

  if (!membership?.restaurant_id) {
    return {
      supabase,
      error: NextResponse.json({ error: "Restaurant not found" }, { status: 404 }),
    };
  }

  const { data: restaurant, error: restaurantError } = await supabase
    .from("restaurants")
    .select("id, name, twilio_number, twilio_number_status, primary_forward_number, subscription_plan")
    .eq("id", membership.restaurant_id)
    .single();

  if (restaurantError || !restaurant) {
    return {
      supabase,
      error: NextResponse.json({ error: "Restaurant not found" }, { status: 404 }),
    };
  }

  return {
    supabase,
    restaurant: restaurant as PhoneRestaurant,
    error: null as NextResponse<unknown> | null,
  };
}

async function getPhoneStats(supabase: Awaited<ReturnType<typeof createClient>>, restaurantId: string): Promise<PhoneStats> {
  const { data: conversations, error } = await supabase
    .from("conversations")
    .select("channel, last_order_status, last_trigger_source")
    .eq("restaurant_id", restaurantId)
    .or("channel.eq.sms,last_trigger_source.eq.missed_call");

  if (error) {
    throw error;
  }

  const missedCalls = (conversations || []).filter(
    (conversation) => conversation.last_trigger_source === "missed_call"
  ).length;
  const smsConversations = (conversations || []).filter(
    (conversation) =>
      conversation.channel === "sms" &&
      conversation.last_trigger_source !== "missed_call"
  ).length;
  const recoveredCalls = (conversations || []).filter(
    (conversation) =>
      conversation.last_trigger_source === "missed_call" &&
      conversation.last_order_status === "completed"
  ).length;

  return {
    totalCalls: missedCalls + smsConversations,
    missedCalls,
    recoveredCalls,
    smsConversations,
  };
}

export async function GET() {
  try {
    const { supabase, restaurant, error } = await getRestaurantForCurrentUser();
    if (error) {
      return error;
    }
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const stats = hasPhoneFeatures(restaurant.subscription_plan)
      ? await getPhoneStats(supabase, restaurant.id)
      : null;

    return NextResponse.json({
      restaurant,
      stats,
    });
  } catch (exception) {
    Sentry.captureException(exception);
    console.error("Phone GET error:", exception);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));

    if (!("primary_forward_number" in body)) {
      return NextResponse.json(
        { error: "primary_forward_number is required" },
        { status: 400 }
      );
    }

    if (
      body.primary_forward_number !== null &&
      typeof body.primary_forward_number !== "string"
    ) {
      return NextResponse.json(
        { error: "primary_forward_number must be a string or null" },
        { status: 400 }
      );
    }

    const normalizedForwardNumber = normalizeUsForwardNumber(
      body.primary_forward_number
    );

    if (
      body.primary_forward_number &&
      String(body.primary_forward_number).trim() &&
      normalizedForwardNumber === null
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid phone number. Enter a valid US number in 10-digit or +1 format.",
        },
        { status: 400 }
      );
    }

    const { supabase, restaurant, error } = await getRestaurantForCurrentUser();
    if (error) {
      return error;
    }
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    if (!hasPhoneFeatures(restaurant.subscription_plan)) {
      return NextResponse.json(
        {
          error: "Phone settings are only available on Growth and Scale plans",
          code: "phone_plan_upgrade_required",
        },
        { status: 403 }
      );
    }

    const { data: updatedRestaurant, error: updateError } = await supabase
      .from("restaurants")
      .update({ primary_forward_number: normalizedForwardNumber })
      .eq("id", restaurant.id)
      .select("id, name, twilio_number, twilio_number_status, primary_forward_number, subscription_plan")
      .single();

    if (updateError || !updatedRestaurant) {
      return NextResponse.json(
        { error: "Failed to update phone settings" },
        { status: 500 }
      );
    }

    const stats = await getPhoneStats(supabase, restaurant.id);

    return NextResponse.json({
      restaurant: updatedRestaurant as PhoneRestaurant,
      stats,
    });
  } catch (exception) {
    Sentry.captureException(exception);
    console.error("Phone PATCH error:", exception);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
