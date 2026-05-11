import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import { clearPendingFacebookConnectCookie } from "@/lib/facebook-pending-connect";
import { normalizeRelativeReturnTo } from "@/lib/onboarding-flow";
import {
  isNativeSocialCallbackTarget,
  normalizeSocialCallbackTarget,
} from "@/lib/social-callback-target";
import { createSocialOauthPendingSession } from "@/lib/social-oauth-pending-sessions";

const FACEBOOK_APP_ID = process.env.FACEBOOK_APP_ID;
const FACEBOOK_LOGIN_CONFIG_ID = process.env.FACEBOOK_LOGIN_CONFIG_ID;
const NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL;
const REDIRECT_URI = `${NEXT_PUBLIC_APP_URL}/api/social/facebook/callback`;

// Debug logging for OAuth configuration
console.log("[Facebook Connect] Environment check:", {
  FACEBOOK_APP_ID: FACEBOOK_APP_ID ? `${FACEBOOK_APP_ID.slice(0, 6)}...` : "NOT SET",
  FACEBOOK_LOGIN_CONFIG_ID: FACEBOOK_LOGIN_CONFIG_ID
    ? `${FACEBOOK_LOGIN_CONFIG_ID.slice(0, 6)}...`
    : "NOT SET",
  NEXT_PUBLIC_APP_URL: NEXT_PUBLIC_APP_URL || "NOT SET",
  REDIRECT_URI: REDIRECT_URI,
});

// Facebook OAuth permissions needed for page messaging
const SCOPES = [
  "pages_show_list",
  "business_management",
  "pages_messaging",
  "pages_read_engagement",
  "pages_manage_metadata",
  "pages_manage_posts",
  "publish_video",
].join(",");

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const body = await request.json().catch(() => ({}));
    const returnTo = normalizeRelativeReturnTo(
      body?.returnTo,
      "/settings?tab=social"
    );
    const callbackTarget = normalizeSocialCallbackTarget(
      body?.callbackTarget,
      returnTo
    );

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

    if (!FACEBOOK_APP_ID) {
      return NextResponse.json(
        { error: "Facebook App not configured" },
        { status: 500 }
      );
    }

    const isNativeCallbackTarget = isNativeSocialCallbackTarget(callbackTarget);
    const pendingSession = isNativeCallbackTarget
      ? await createSocialOauthPendingSession({
          provider: "facebook",
          restaurantId: userRestaurant.restaurant_id,
          createdBy: user.id,
          callbackTarget,
        })
      : null;

    const state = Buffer.from(
      JSON.stringify(
        pendingSession
          ? {
              pendingSessionId: pendingSession.id,
            }
          : {
              restaurantId: userRestaurant.restaurant_id,
              returnTo,
              callbackTarget,
            }
      )
    ).toString("base64");

    // Build Facebook OAuth URL
    const authUrl = new URL("https://www.facebook.com/v19.0/dialog/oauth");
    authUrl.searchParams.set("client_id", FACEBOOK_APP_ID);
    authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
    if (FACEBOOK_LOGIN_CONFIG_ID) {
      authUrl.searchParams.set("config_id", FACEBOOK_LOGIN_CONFIG_ID);
    } else {
      authUrl.searchParams.set("scope", SCOPES);
    }
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("auth_type", "rerequest");

    const response = NextResponse.json({ url: authUrl.toString() });
    clearPendingFacebookConnectCookie(response);
    return response;
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error initiating Facebook OAuth:", error);
    return NextResponse.json(
      { error: "Failed to initiate Facebook connection" },
      { status: 500 }
    );
  }
}
