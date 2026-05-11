import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import { getInstagramClientId } from "@/lib/meta-app-config";
import { normalizeRelativeReturnTo } from "@/lib/onboarding-flow";
import {
  isNativeSocialCallbackTarget,
  normalizeSocialCallbackTarget,
} from "@/lib/social-callback-target";
import { createSocialOauthPendingSession } from "@/lib/social-oauth-pending-sessions";

const REDIRECT_URI = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/instagram/callback`;

const SCOPES = [
  "instagram_business_basic",
  "instagram_business_manage_messages",
  "instagram_business_content_publish",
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

    const isNativeCallbackTarget = isNativeSocialCallbackTarget(callbackTarget);
    const pendingSession = isNativeCallbackTarget
      ? await createSocialOauthPendingSession({
          provider: "instagram",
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

    // Build Instagram OAuth URL (native Instagram authorization)
    const instagramClientId = getInstagramClientId();
    if (!instagramClientId) {
      console.error(
        "Instagram OAuth not configured: missing INSTAGRAM_CLIENT_ID/INSTAGRAM_APP_ID"
      );
      return NextResponse.json(
        {
          error:
            "Instagram connect is not configured on the server. Set INSTAGRAM_CLIENT_ID (or INSTAGRAM_APP_ID) and INSTAGRAM_APP_SECRET from Meta App Dashboard > Instagram > API setup with Instagram login > Business login settings.",
        },
        { status: 503 }
      );
    }

    const authUrl = new URL("https://www.instagram.com/oauth/authorize");
    authUrl.searchParams.set("client_id", instagramClientId);
    authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
    authUrl.searchParams.set("scope", SCOPES);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("force_reauth", "true");

    return NextResponse.json({ url: authUrl.toString() });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error initiating Instagram OAuth:", error);
    return NextResponse.json(
      { error: "Failed to initiate Instagram connection" },
      { status: 500 }
    );
  }
}
