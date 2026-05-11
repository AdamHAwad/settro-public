import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";

const GOOGLE_BUSINESS_CLIENT_ID = process.env.GOOGLE_BUSINESS_CLIENT_ID;
const GOOGLE_BUSINESS_CLIENT_SECRET = process.env.GOOGLE_BUSINESS_CLIENT_SECRET;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";
const REDIRECT_URI = `${APP_URL}/api/social/google-business/callback`;

interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope: string;
  error?: string;
  error_description?: string;
}

interface GoogleAccount {
  name: string; // Format: accounts/{accountId}
  accountName: string;
  type: string;
  role: string;
}

interface GoogleAccountsResponse {
  accounts?: GoogleAccount[];
  error?: {
    code: number;
    message: string;
  };
}

interface GoogleLocation {
  name: string; // Format: locations/{locationId}
  title: string;
  storefrontAddress?: {
    addressLines?: string[];
    locality?: string;
    administrativeArea?: string;
    postalCode?: string;
  };
}

interface GoogleLocationsResponse {
  locations?: GoogleLocation[];
  error?: {
    code: number;
    message: string;
  };
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const error = searchParams.get("error");

    // Handle OAuth errors
    if (error) {
      console.error("Google Business OAuth error:", error);
      return NextResponse.redirect(
        new URL("/settings?error=google_oauth_denied", APP_URL)
      );
    }

    if (!code || !state) {
      return NextResponse.redirect(
        new URL("/settings?error=invalid_callback", APP_URL)
      );
    }

    if (!GOOGLE_BUSINESS_CLIENT_ID || !GOOGLE_BUSINESS_CLIENT_SECRET) {
      return NextResponse.redirect(
        new URL("/settings?error=google_not_configured", APP_URL)
      );
    }

    // Decode state to get restaurant ID
    let restaurantId: string;
    try {
      const stateData = JSON.parse(Buffer.from(state, "base64").toString());
      restaurantId = stateData.restaurantId;
    } catch {
      return NextResponse.redirect(
        new URL("/settings?error=invalid_state", APP_URL)
      );
    }

    // Exchange code for access token
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_BUSINESS_CLIENT_ID,
        client_secret: GOOGLE_BUSINESS_CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });

    const tokenData: GoogleTokenResponse = await tokenResponse.json();

    if (!tokenResponse.ok || tokenData.error) {
      console.error("Failed to exchange code for token:", tokenData);
      return NextResponse.redirect(
        new URL("/settings?error=token_exchange_failed", APP_URL)
      );
    }

    const accessToken = tokenData.access_token;
    const refreshToken = tokenData.refresh_token;

    // Fetch user's business accounts
    const accountsResponse = await fetch(
      "https://mybusinessaccountmanagement.googleapis.com/v1/accounts",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    const accountsData: GoogleAccountsResponse = await accountsResponse.json();

    console.log("Google Accounts API response:", JSON.stringify(accountsData, null, 2));

    if (!accountsResponse.ok || accountsData.error) {
      console.error("Google Accounts API error:", accountsData);
      const errorMsg = accountsData.error?.message || "api_error";
      return NextResponse.redirect(
        new URL(`/settings?error=google_api_error&details=${encodeURIComponent(errorMsg)}`, APP_URL)
      );
    }

    if (!accountsData.accounts?.length) {
      console.error("No Google Business accounts found for user");
      return NextResponse.redirect(
        new URL("/settings?error=no_google_accounts_found", APP_URL)
      );
    }

    // Use the first account
    const account = accountsData.accounts[0];
    const accountId = account.name; // Format: accounts/{accountId}

    // Fetch locations for this account
    const locationsResponse = await fetch(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${accountId}/locations?readMask=name,title,storefrontAddress`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    const locationsData: GoogleLocationsResponse = await locationsResponse.json();

    let locationId: string | null = null;
    let locationName: string | null = null;

    if (locationsResponse.ok && locationsData.locations?.length) {
      const location = locationsData.locations[0];
      locationId = location.name; // Format: locations/{locationId}
      locationName = location.title;
    } else {
      // Some accounts may not have locations yet, but we can still store the account
      console.log("No locations found for account, storing account only");
    }

    // Verify restaurant access
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(
        new URL("/login?error=unauthorized", APP_URL)
      );
    }

    // Verify user has access to this restaurant
    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .eq("restaurant_id", restaurantId)
      .single();

    if (!userRestaurant) {
      return NextResponse.redirect(
        new URL("/settings?error=unauthorized_restaurant", APP_URL)
      );
    }

    // Update restaurant with Google Business Profile data
    const { error: updateError } = await supabase
      .from("restaurants")
      .update({
        google_business_profile_account_id: accountId,
        google_business_profile_location_id: locationId,
        google_business_profile_name: locationName || account.accountName,
        google_business_profile_access_token: accessToken,
        google_business_profile_refresh_token: refreshToken || null,
      })
      .eq("id", restaurantId);

    if (updateError) {
      console.error("Failed to update restaurant:", updateError);
      return NextResponse.redirect(
        new URL("/settings?error=update_failed", APP_URL)
      );
    }

    // Redirect back to settings with success
    return NextResponse.redirect(
      new URL("/settings?social=google_business_connected", APP_URL)
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in Google Business callback:", error);
    return NextResponse.redirect(
      new URL("/settings?error=callback_failed", APP_URL)
    );
  }
}
