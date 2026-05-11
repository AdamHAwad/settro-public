import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";

const GOOGLE_BUSINESS_CLIENT_ID = process.env.GOOGLE_BUSINESS_CLIENT_ID;
const NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL;
const REDIRECT_URI = `${NEXT_PUBLIC_APP_URL}/api/social/google-business/callback`;

// Google Business Profile OAuth scope
const SCOPES = [
  "https://www.googleapis.com/auth/business.manage",
].join(" ");

export async function POST(request: NextRequest) {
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

    if (!GOOGLE_BUSINESS_CLIENT_ID) {
      return NextResponse.json(
        { error: "Google Business not configured" },
        { status: 500 }
      );
    }

    // Create state parameter with restaurant ID for callback (CSRF protection)
    const state = Buffer.from(
      JSON.stringify({ restaurantId: userRestaurant.restaurant_id })
    ).toString("base64");

    // Build Google OAuth URL
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", GOOGLE_BUSINESS_CLIENT_ID);
    authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
    authUrl.searchParams.set("scope", SCOPES);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("access_type", "offline"); // Gets refresh_token
    authUrl.searchParams.set("prompt", "consent"); // Forces refresh_token on reconnect

    return NextResponse.json({ url: authUrl.toString() });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error initiating Google Business OAuth:", error);
    return NextResponse.json(
      { error: "Failed to initiate Google Business connection" },
      { status: 500 }
    );
  }
}
