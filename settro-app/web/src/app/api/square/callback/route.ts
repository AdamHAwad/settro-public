import { NextRequest, NextResponse } from "next/server";
import { SquareClient, SquareEnvironment } from "square";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import { parsePosConnectState } from "@/lib/pos-connect-state";
import { appendMobileAuthCallbackParams } from "@/lib/auth/mobile-callback-target.mjs";
import { ensureRestaurantWebsiteSlug } from "@/lib/restaurant-website-slug.mjs";
import * as Sentry from "@sentry/nextjs";

function getSquareEnvironment() {
  const env = String(process.env.SQUARE_ENVIRONMENT || "").toLowerCase().trim();
  if (env === "sandbox") return SquareEnvironment.Sandbox;
  return SquareEnvironment.Production;
}

function extractOnboardingStepFromReturnTo(returnTo: string | null | undefined) {
  try {
    const url = new URL(
      String(returnTo || "/onboarding?step=5"),
      getAppBaseUrl()
    );
    if (url.pathname !== "/onboarding") return 5;
    const step = Number.parseInt(String(url.searchParams.get("step") || ""), 10);
    if (!Number.isFinite(step)) return 5;
    return Math.min(8, Math.max(1, step));
  } catch {
    return 5;
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const parsedState = state ? parsePosConnectState(String(state)) : null;
    const restaurantId = parsedState?.restaurantId || null;

    if (!code || !restaurantId) {
      return NextResponse.json(
        { error: "Missing code or state" },
        { status: 400 }
      );
    }

    const clientId = process.env.SQUARE_APP_ID;
    const clientSecret = process.env.SQUARE_APP_SECRET;
    if (!clientId || !clientSecret) {
      return NextResponse.json(
        { error: "Square App not configured" },
        { status: 500 }
      );
    }

    // Must exactly match the Redirect URL configured in Square Developer Dashboard.
    const redirectUri = `${getAppBaseUrl()}/api/square/callback`;

    const oauthClient = new SquareClient({
      environment: getSquareEnvironment(),
    });

    const tokenResponse = await oauthClient.oAuth.obtainToken({
      clientId,
      clientSecret,
      code,
      redirectUri,
      grantType: "authorization_code",
    });

    const accessToken = tokenResponse.accessToken;
    const refreshToken = tokenResponse.refreshToken;
    const expiresAt = tokenResponse.expiresAt;
    const merchantId = tokenResponse.merchantId;

    if (!accessToken || !refreshToken) {
      return NextResponse.json(
        {
          error: "Square token exchange failed",
          details: tokenResponse?.errors?.[0]?.detail || null,
        },
        { status: 500 }
      );
    }

    // Fetch locations and store the first one.
    const authedClient = new SquareClient({
      token: accessToken,
      environment: getSquareEnvironment(),
    });
    const locationsResponse = await authedClient.locations.list();
    const firstLocation = locationsResponse?.locations?.[0];
    const locationId = firstLocation?.id || null;

    const supabase = createAdminClient();

    // Merge with existing ordering_site_config to avoid clobbering unrelated keys.
    const { data: existingRestaurant } = await supabase
      .from("restaurants")
      .select("ordering_site_config, website_slug")
      .eq("id", restaurantId)
      .single();

    const existingConfig =
      (existingRestaurant?.ordering_site_config as Record<string, unknown>) || {};

    const updatedConfig = {
      ...existingConfig,
      square_location_id: locationId,
      square_merchant_id: merchantId,
      square_access_token: accessToken,
      square_refresh_token: refreshToken,
      square_token_expires_at: expiresAt,
    };

    const nowIso = new Date().toISOString();
    const flow = parsedState?.flow || "onboarding";
    const isSwitchFlow = flow === "switch";
    const isReconnectFlow = flow === "reconnect";
    const switchId = parsedState?.switchId || null;
    const onboardingReturnTo = parsedState?.returnTo || "/onboarding?step=5";

    const updatePayload: Record<string, unknown> = {
      ordering_site_config: updatedConfig,
      updated_at: nowIso,
    };

    if (flow === "onboarding") {
      updatePayload.ordering_site_type = "square";
      updatePayload.ordering_url = null;
      updatePayload.ai_ordering_enabled = true;
      updatePayload.onboarding_step =
        extractOnboardingStepFromReturnTo(onboardingReturnTo);
    }

    const { error: updateError } = await supabase
      .from("restaurants")
      .update(updatePayload)
      .eq("id", restaurantId);

    if (updateError) {
      console.error("Error updating restaurant Square config:", updateError);
      return NextResponse.json(
        { error: "Failed to save Square connection" },
        { status: 500 }
      );
    }

    if (isSwitchFlow && switchId) {
      const { error: switchUpdateError } = await supabase
        .from("restaurant_pos_switches")
        .update({
          status: "syncing_target_menu",
          error: null,
          authorization_completed_at: nowIso,
        })
        .eq("id", switchId)
        .eq("restaurant_id", restaurantId)
        .eq("to_provider", "square")
        .in("status", ["awaiting_auth", "syncing_target_menu"]);

      if (switchUpdateError) {
        return NextResponse.json(
          { error: "Failed to update POS switch state" },
          { status: 500 }
        );
      }
    }

    // Trigger menu sync (async).
    fetch(`${getAppBaseUrl()}/api/menu/scrape`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        isSwitchFlow
          ? {
              restaurantId,
              posType: "square",
              requireActiveProvider: false,
              switchId,
            }
          : { restaurantId }
      ),
    }).catch((err) => {
      Sentry.captureException(err);
      console.error("Failed to trigger Square menu sync:", err);

      if (isSwitchFlow && switchId) {
        void (async () => {
          await supabase
            .from("restaurant_pos_switches")
            .update({
              status: "failed",
              error: "Failed to trigger Square menu sync",
              completed_at: new Date().toISOString(),
            })
            .eq("id", switchId);
        })();
      }
    });

    // Ensure we have a website_slug for the hosted menu preview.
    if (!existingRestaurant?.website_slug) {
      try {
        await ensureRestaurantWebsiteSlug(supabase, restaurantId);
      } catch (err) {
        Sentry.captureException(err);
        console.error("Failed to generate website slug after Square connect:", err);
      }
    }

    if (parsedState?.callbackTarget) {
      return NextResponse.redirect(
        appendMobileAuthCallbackParams(parsedState.callbackTarget, {
          pos: "connected",
          provider: "square",
          flow,
        })
      );
    }

    if (flow === "onboarding") {
      return NextResponse.redirect(
        new URL(onboardingReturnTo, getAppBaseUrl())
      );
    }

    if (isReconnectFlow) {
      const returnTo = parsedState?.returnTo || "/settings?tab=ordering";
      const targetUrl = new URL(returnTo, getAppBaseUrl());
      targetUrl.searchParams.set("ordering", "pos_reconnected");
      targetUrl.searchParams.set("provider", "square");
      return NextResponse.redirect(targetUrl.toString());
    }

    const targetUrl = new URL(parsedState?.returnTo || "/settings?tab=ordering", getAppBaseUrl());
    targetUrl.searchParams.set("ordering", "switch_pending");
    if (switchId) {
      targetUrl.searchParams.set("switch_id", switchId);
    }
    return NextResponse.redirect(targetUrl.toString());
  } catch (error) {
    Sentry.captureException(error);
    console.error("Square OAuth callback error:", error);

    // Return minimal details to aid debugging; avoid leaking secrets.
    const safeDetails =
      error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message || "")
        : null;

    return NextResponse.json(
      { error: "Square OAuth callback failed", details: safeDetails },
      { status: 500 }
    );
  }
}
