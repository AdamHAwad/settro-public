import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import {
  fetchFacebookManagedPages,
  findFacebookManagedPage,
} from "@/lib/facebook-connection";
import { finalizeFacebookPageConnection } from "@/lib/facebook-connect-finalization";
import {
  FACEBOOK_PENDING_CONNECT_COOKIE,
  clearPendingFacebookConnectCookie,
  parsePendingFacebookConnectState,
} from "@/lib/facebook-pending-connect";
import {
  appendCallbackTargetParams,
  buildWebCallbackTarget,
} from "@/lib/social-callback-target";
import {
  getSocialOauthPendingSessionForCallback,
} from "@/lib/social-oauth-pending-sessions";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const pageId = String(body?.pageId || "").trim();
    const pendingSessionId = String(body?.pendingSessionId || "").trim();

    if (!pageId) {
      return errorResponse(
        "Choose a Facebook Page before continuing.",
        400,
        "facebook_page_required"
      );
    }

    let page;
    let facebookOauthUserId: string | null = null;
    let callbackTarget = buildWebCallbackTarget("/settings?tab=social");
    let restaurantId = "";
    let databaseClient;

    if (pendingSessionId) {
      let pendingSession;
      try {
        pendingSession = await getSocialOauthPendingSessionForCallback({
          id: pendingSessionId,
          provider: "facebook",
        });

        if (pendingSession.isExpired) {
          throw Object.assign(new Error("Pending session expired"), {
            code: "pending_session_expired",
          });
        }
      } catch (error) {
        const code =
          typeof (error as { code?: unknown } | null)?.code === "string"
            ? String((error as { code?: string }).code)
            : "invalid_state";
        return errorResponse(
          "Facebook page selection expired. Reconnect Facebook and try again.",
          400,
          code
        );
      }

      page = findFacebookManagedPage(pendingSession.candidatePages, pageId);
      facebookOauthUserId = pendingSession.facebookOauthUserId;
      callbackTarget = pendingSession.callbackTarget;
      restaurantId = pendingSession.restaurantId;
      databaseClient = createAdminClient();
    } else {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        return errorResponse("Unauthorized", 401, "unauthorized");
      }

      const { data: userRestaurant } = await supabase
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .single();

      if (!userRestaurant?.restaurant_id) {
        return errorResponse(
          "Restaurant not found",
          404,
          "restaurant_not_found"
        );
      }

      restaurantId = userRestaurant.restaurant_id;
      databaseClient = supabase;
      const cookieStore = await cookies();
      const pendingCookie = cookieStore.get(FACEBOOK_PENDING_CONNECT_COOKIE)?.value;

      let pendingState;
      try {
        pendingState = parsePendingFacebookConnectState(pendingCookie, {
          restaurantId,
        });
      } catch (error) {
        const code =
          typeof (error as { code?: unknown } | null)?.code === "string"
            ? String((error as { code?: string }).code)
            : "invalid_state";
        const response = errorResponse(
          "Facebook page selection expired. Reconnect Facebook and try again.",
          400,
          code
        );
        clearPendingFacebookConnectCookie(response);
        return response;
      }

      let pages;
      try {
        pages = await fetchFacebookManagedPages({
          accessToken: pendingState.longLivedUserToken,
        });
      } catch (error) {
        const code =
          typeof (error as { code?: unknown } | null)?.code === "string"
            ? String((error as { code?: string }).code)
            : "facebook_pages_fetch_failed";
        const response = errorResponse(
          "Facebook page selection expired. Reconnect Facebook and try again.",
          400,
          code
        );
        clearPendingFacebookConnectCookie(response);
        return response;
      }

      page = findFacebookManagedPage(pages, pageId);
      facebookOauthUserId = pendingState.facebookOauthUserId;
      callbackTarget = buildWebCallbackTarget(pendingState.returnTo);
    }

    if (!page) {
      return errorResponse(
        "The selected Facebook Page is no longer available.",
        404,
        "facebook_page_not_found"
      );
    }

    try {
      await finalizeFacebookPageConnection({
        databaseClient,
        restaurantId,
        page,
        facebookOauthUserId,
        pendingSessionId: pendingSessionId || null,
      });
    } catch (error) {
      if (
        typeof (error as { code?: unknown } | null)?.code === "string" &&
        String((error as { code?: string }).code) === "facebook_page_update_failed"
      ) {
        console.error("Failed to update restaurant Facebook page:", error);
        return errorResponse(
          "Failed to connect the selected Facebook Page.",
          500,
          "facebook_page_update_failed"
        );
      }

      throw error;
    }

    const response = NextResponse.json({
      success: true,
      redirectUrl: appendCallbackTargetParams(callbackTarget, {
        social: "facebook_connected",
      }),
    });
    clearPendingFacebookConnectCookie(response);
    return response;
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error selecting Facebook page:", error);
    return errorResponse(
      "Failed to connect the selected Facebook Page.",
      500,
      "facebook_page_select_failed"
    );
  }
}
