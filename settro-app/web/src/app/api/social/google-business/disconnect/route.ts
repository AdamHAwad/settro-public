import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";

export async function POST() {
  try {
    const supabase = await createClient();

    // Get authenticated user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get user's restaurant
    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    if (!userRestaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    // Clear Google Business Profile connection data
    const { error: updateError } = await supabase
      .from("restaurants")
      .update({
        google_business_profile_account_id: null,
        google_business_profile_location_id: null,
        google_business_profile_name: null,
        google_business_profile_access_token: null,
        google_business_profile_refresh_token: null,
      })
      .eq("id", userRestaurant.restaurant_id);

    if (updateError) {
      console.error("Failed to disconnect Google Business:", updateError);
      return NextResponse.json(
        { error: "Failed to disconnect" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error disconnecting Google Business:", error);
    return NextResponse.json(
      { error: "Failed to disconnect Google Business" },
      { status: 500 }
    );
  }
}
