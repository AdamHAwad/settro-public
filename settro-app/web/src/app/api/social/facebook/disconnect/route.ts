import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import { clearPendingFacebookConnectCookie } from "@/lib/facebook-pending-connect";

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

    // Clear Facebook connection data
    const { error: updateError } = await supabase
      .from("restaurants")
      .update({
        facebook_page_id: null,
        facebook_page_access_token: null,
        facebook_page_name: null,
        facebook_oauth_user_id: null,
      })
      .eq("id", userRestaurant.restaurant_id);

    if (updateError) {
      console.error("Failed to disconnect Facebook:", updateError);
      return NextResponse.json(
        { error: "Failed to disconnect" },
        { status: 500 }
      );
    }

    const response = NextResponse.json({ success: true });
    clearPendingFacebookConnectCookie(response);
    return response;
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error disconnecting Facebook:", error);
    return NextResponse.json(
      { error: "Failed to disconnect Facebook" },
      { status: 500 }
    );
  }
}
