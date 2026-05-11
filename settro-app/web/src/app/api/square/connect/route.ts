import { NextRequest, NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import { createClient } from "@/lib/supabase/server";
import { getOwnedRestaurantMembership } from "@/lib/pos-switch-server";
import { buildSquareAuthorizationUrl } from "@/lib/pos-connect-authorize";
import * as Sentry from "@sentry/nextjs";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const restaurantId = searchParams.get("restaurant_id") || searchParams.get("restaurantId");
    const flowParam = String(searchParams.get("flow") || "onboarding").trim().toLowerCase();
    const flow =
      flowParam === "reconnect" ? "reconnect" : flowParam === "switch" ? "switch" : "onboarding";
    const switchId = String(searchParams.get("switch_id") || searchParams.get("switchId") || "").trim();
    const returnTo = String(searchParams.get("return_to") || searchParams.get("returnTo") || "").trim();

    if (!restaurantId) {
      return NextResponse.json({ error: "restaurant_id required" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(`${getAppBaseUrl()}/login`);
    }

    const membership = await getOwnedRestaurantMembership(user.id, restaurantId);
    if (!membership?.restaurant_id) {
      return NextResponse.redirect(`${getAppBaseUrl()}/settings?tab=ordering&ordering=connect_unauthorized`);
    }

    const authorization = await buildSquareAuthorizationUrl({
      restaurantId,
      flow,
      switchId,
      returnTo,
    });

    if (!authorization.ok) {
      if (authorization.code === "app_not_configured") {
        return NextResponse.json({ error: authorization.message }, { status: 500 });
      }

      return NextResponse.redirect(
        `${getAppBaseUrl()}/onboarding?error=${authorization.code}`
      );
    }

    return NextResponse.redirect(authorization.url);
  } catch (error) {
    Sentry.captureException(error);
    console.error("Square connect error:", error);
    return NextResponse.json({ error: "Failed to start Square OAuth" }, { status: 500 });
  }
}
