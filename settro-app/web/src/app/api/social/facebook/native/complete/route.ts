import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import {
  FACEBOOK_REQUIRED_PAGE_PERMISSIONS,
  exchangeFacebookUserToken,
  fetchFacebookGrantedPermissions,
  fetchFacebookManagedPageInventory,
  inspectFacebookUserAccessToken,
} from "@/lib/facebook-connection";
import {
  buildFacebookPagesUnavailableMessage,
  resolveFacebookPageConnection,
} from "@/lib/facebook-connect-finalization";

const FACEBOOK_APP_ID = process.env.FACEBOOK_APP_ID;
const FACEBOOK_APP_SECRET = process.env.FACEBOOK_APP_SECRET;
const MOBILE_FACEBOOK_CALLBACK_TARGET = "settrostudio://social/facebook";

function jsonError(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const userAccessToken = String(body?.userAccessToken || "").trim();

    if (!userAccessToken) {
      return jsonError(
        "Facebook did not return a user access token to Settro.",
        400,
        "facebook_user_access_token_required"
      );
    }

    if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET) {
      return jsonError(
        "Facebook connect is not configured on the server.",
        500,
        "facebook_not_configured"
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return jsonError("Unauthorized", 401, "unauthorized");
    }

    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    const restaurantId = String(userRestaurant?.restaurant_id || "").trim();
    if (!restaurantId) {
      return jsonError("Restaurant not found", 404, "restaurant_not_found");
    }

    const inspectedToken = await inspectFacebookUserAccessToken({
      userAccessToken,
      appId: FACEBOOK_APP_ID,
      appSecret: FACEBOOK_APP_SECRET,
    });

    if (!inspectedToken.isValid) {
      return jsonError(
        "Facebook could not verify the returned user token.",
        400,
        "facebook_token_invalid"
      );
    }

    if (inspectedToken.appId !== FACEBOOK_APP_ID) {
      return jsonError(
        "Facebook returned a token for a different Meta app.",
        400,
        "facebook_token_app_mismatch"
      );
    }

    if (inspectedToken.type !== "USER") {
      return jsonError(
        "Facebook returned the wrong token type for mobile login.",
        400,
        "facebook_token_wrong_type"
      );
    }

    if (inspectedToken.expiresAt > 0 && inspectedToken.expiresAt <= Date.now() / 1000) {
      return jsonError(
        "Facebook returned an expired user token.",
        400,
        "facebook_token_expired"
      );
    }

    const longLivedUserToken = await exchangeFacebookUserToken({
      userAccessToken,
      appId: FACEBOOK_APP_ID,
      appSecret: FACEBOOK_APP_SECRET,
    });

    const permissionState = await fetchFacebookGrantedPermissions({
      accessToken: longLivedUserToken,
    });

    const missingRequiredPermissions = FACEBOOK_REQUIRED_PAGE_PERMISSIONS.filter(
      (permission) => !permissionState.granted.includes(permission)
    );

    if (missingRequiredPermissions.length) {
      return jsonError(
        `Approve all requested Facebook Page permissions and try again. Missing: ${missingRequiredPermissions.join(
          ", "
        )}.`,
        400,
        "facebook_permissions_incomplete"
      );
    }

    const pageInventory = await fetchFacebookManagedPageInventory({
      accessToken: longLivedUserToken,
    });
    const pages = pageInventory.filter((page) => page.hasAccessToken);

    if (!pages.length) {
      if (pageInventory.length > 0) {
        return jsonError(
          buildFacebookPagesUnavailableMessage(pageInventory),
          400,
          "facebook_pages_unavailable"
        );
      }

      return jsonError(
        "No manageable Facebook Pages were returned. Make sure the Facebook user can manage the Page, then connect Facebook again.",
        400,
        "facebook_no_managed_pages"
      );
    }

    let connectionResult;
    try {
      connectionResult = await resolveFacebookPageConnection({
        databaseClient: supabase,
        restaurantId,
        createdBy: user.id,
        longLivedUserToken,
        facebookOauthUserId: inspectedToken.userId || null,
        callbackTarget: MOBILE_FACEBOOK_CALLBACK_TARGET,
        pages: pages.map((page) => ({
          id: page.id,
          name: page.name || null,
          accessToken: page.accessToken,
        })),
      });
    } catch (error) {
      if (
        typeof (error as { code?: unknown } | null)?.code === "string" &&
        String((error as { code?: string }).code) === "facebook_page_update_failed"
      ) {
        console.error("Failed to update restaurant Facebook page:", error);
        return jsonError(
          "Failed to connect the selected Facebook Page.",
          500,
          "facebook_page_update_failed"
        );
      }

      throw error;
    }

    if (connectionResult.status === "select_page") {
      return NextResponse.json({
        status: "select_page",
        pendingSessionId: connectionResult.pendingSessionId,
      });
    }

    if (connectionResult.status !== "connected") {
      return jsonError(
        "Facebook returned an invalid page selection session. Connect Facebook again.",
        500,
        "facebook_native_complete_failed"
      );
    }

    return NextResponse.json({ status: "connected" });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error completing native Facebook connection:", error);
    return jsonError(
      "Settro couldn’t finish the Facebook connection.",
      500,
      "facebook_native_complete_failed"
    );
  }
}
