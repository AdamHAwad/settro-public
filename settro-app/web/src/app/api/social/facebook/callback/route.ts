import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import {
  FACEBOOK_REQUIRED_PAGE_PERMISSIONS,
  exchangeFacebookUserToken,
  fetchFacebookUserId,
  fetchFacebookGrantedPermissions,
  fetchFacebookManagedPageInventory,
} from "@/lib/facebook-connection";
import {
  buildFacebookPagesUnavailableMessage,
  resolveFacebookPageConnection,
} from "@/lib/facebook-connect-finalization";
import {
  buildPendingFacebookConnectCookie,
  clearPendingFacebookConnectCookie,
  encodePendingFacebookConnectState,
} from "@/lib/facebook-pending-connect";
import { normalizeRelativeReturnTo } from "@/lib/onboarding-flow";
import {
  appendCallbackTargetParams,
  buildWebCallbackTarget,
  normalizeSocialCallbackTarget,
} from "@/lib/social-callback-target";
import {
  getSocialOauthPendingSessionForCallback,
} from "@/lib/social-oauth-pending-sessions";

const FACEBOOK_APP_ID = process.env.FACEBOOK_APP_ID;
const FACEBOOK_APP_SECRET = process.env.FACEBOOK_APP_SECRET;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";
const REDIRECT_URI = `${APP_URL}/api/social/facebook/callback`;
type FacebookConnectState =
  | {
      kind: "native";
      pendingSessionId: string;
    }
  | {
      kind: "web";
      restaurantId: string;
      returnTo: string;
      callbackTarget?: string | null;
    };

function redirectToCallbackTarget(callbackTarget: string): NextResponse {
  const response = NextResponse.redirect(callbackTarget);
  clearPendingFacebookConnectCookie(response);
  return response;
}

function redirectToCallbackTargetError(
  callbackTarget: string,
  errorCode: string,
  details?: string | null
): NextResponse {
  return redirectToCallbackTarget(
    appendCallbackTargetParams(callbackTarget, {
      error: errorCode,
      details: details || null,
    })
  );
}

function parseFacebookConnectState(value: string | null): FacebookConnectState | null {
  if (!value) return null;

  try {
    const stateData = JSON.parse(Buffer.from(value, "base64").toString());
    const pendingSessionId = String(stateData?.pendingSessionId || "").trim();
    if (pendingSessionId) {
      return {
        kind: "native",
        pendingSessionId,
      };
    }

    const restaurantId = String(stateData?.restaurantId || "").trim();
    if (!restaurantId) return null;

    return {
      kind: "web",
      restaurantId,
      returnTo: normalizeRelativeReturnTo(
        stateData?.returnTo,
        "/settings?tab=social"
      ),
      callbackTarget:
        typeof stateData?.callbackTarget === "string"
          ? stateData.callbackTarget
          : null,
    };
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const error = searchParams.get("error");
    const parsedState = parseFacebookConnectState(state);
    const defaultReturnTo = "/settings?tab=social";

    if (!parsedState) {
      return redirectToCallbackTarget(
        appendCallbackTargetParams(buildWebCallbackTarget(defaultReturnTo), {
          error: "invalid_state",
        })
      );
    }

    let restaurantId = "";
    let returnTo = defaultReturnTo;
    let callbackTarget = buildWebCallbackTarget(returnTo);
    let isWebCallbackTarget = true;
    let pendingSessionId: string | null = null;
    let createdBy: string | null = null;
    let supabase;

    if (parsedState.kind === "native") {
      pendingSessionId = parsedState.pendingSessionId;

      let pendingSession;
      try {
        pendingSession = await getSocialOauthPendingSessionForCallback({
          id: pendingSessionId,
          provider: "facebook",
        });
      } catch {
        return redirectToCallbackTarget(
          appendCallbackTargetParams(buildWebCallbackTarget(defaultReturnTo), {
            error: "invalid_state",
          })
        );
      }

      callbackTarget = pendingSession.callbackTarget;
      restaurantId = pendingSession.restaurantId;
      createdBy = pendingSession.createdBy;
      isWebCallbackTarget = false;

      if (pendingSession.isExpired) {
        return redirectToCallbackTarget(
          appendCallbackTargetParams(callbackTarget, {
            error: "pending_session_expired",
          })
        );
      }

      supabase = createAdminClient();
    } else {
      returnTo = parsedState.returnTo;
      callbackTarget = normalizeSocialCallbackTarget(
        parsedState.callbackTarget,
        returnTo
      );
      restaurantId = parsedState.restaurantId;
      isWebCallbackTarget =
        new URL(callbackTarget).origin === new URL(APP_URL).origin;

      supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        return redirectToCallbackTarget(
          appendCallbackTargetParams(callbackTarget, {
            error: "unauthorized",
          })
        );
      }

      const { data: userRestaurant } = await supabase
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .eq("restaurant_id", restaurantId)
        .single();

      if (!userRestaurant) {
        return redirectToCallbackTarget(
          appendCallbackTargetParams(callbackTarget, {
            error: "unauthorized_restaurant",
          })
        );
      }

      createdBy = user.id;
    }

    if (error) {
      console.error("Facebook OAuth error:", error);
      return redirectToCallbackTarget(
        appendCallbackTargetParams(callbackTarget, {
          error: "facebook_oauth_denied",
        })
      );
    }

    if (!code || !state) {
      return redirectToCallbackTarget(
        appendCallbackTargetParams(callbackTarget, {
          error: "invalid_callback",
        })
      );
    }

    if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET) {
      return redirectToCallbackTarget(
        appendCallbackTargetParams(callbackTarget, {
          error: "facebook_not_configured",
        })
      );
    }

    const tokenUrl = new URL("https://graph.facebook.com/v19.0/oauth/access_token");
    tokenUrl.searchParams.set("client_id", FACEBOOK_APP_ID);
    tokenUrl.searchParams.set("client_secret", FACEBOOK_APP_SECRET);
    tokenUrl.searchParams.set("redirect_uri", REDIRECT_URI);
    tokenUrl.searchParams.set("code", code);

    const tokenResponse = await fetch(tokenUrl.toString());
    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || tokenData.error) {
      console.error("Failed to exchange code for token:", tokenData);
      return redirectToCallbackTarget(
        appendCallbackTargetParams(callbackTarget, {
          error: "token_exchange_failed",
        })
      );
    }

    const userAccessToken = tokenData.access_token;

    let longLivedUserToken = "";
    try {
      longLivedUserToken = await exchangeFacebookUserToken({
        userAccessToken,
        appId: FACEBOOK_APP_ID,
        appSecret: FACEBOOK_APP_SECRET,
      });
    } catch (longLivedTokenError) {
      console.error("Failed to get long-lived token:", longLivedTokenError);
      return redirectToCallbackTarget(
        appendCallbackTargetParams(callbackTarget, {
          error: "long_lived_token_failed",
        })
      );
    }

    let facebookOauthUserId: string | null = null;
    try {
      facebookOauthUserId = await fetchFacebookUserId({
        accessToken: longLivedUserToken,
      });
      if (!facebookOauthUserId) {
        console.warn("Failed to fetch Facebook OAuth user id", {
          restaurantId,
        });
      }
    } catch (fetchUserIDError) {
      Sentry.captureException(fetchUserIDError);
      console.warn("Error fetching Facebook OAuth user id", { restaurantId });
    }

    const permissionState = await fetchFacebookGrantedPermissions({
      accessToken: longLivedUserToken,
    }).catch((permissionsError) => {
      console.warn("Failed to fetch Facebook permissions:", permissionsError);
      return null;
    });

    const missingRequiredPermissions = permissionState
      ? FACEBOOK_REQUIRED_PAGE_PERMISSIONS.filter(
          (permission) => !permissionState.granted.includes(permission)
        )
      : [];

    if (missingRequiredPermissions.length) {
      return redirectToCallbackTargetError(
        callbackTarget,
        "facebook_permissions_incomplete",
        `Approve all requested Facebook Page permissions and try again. Missing: ${missingRequiredPermissions.join(
          ", "
        )}.`
      );
    }

    const pageInventory = await fetchFacebookManagedPageInventory({
      accessToken: longLivedUserToken,
    }).catch((pagesError) => {
      console.error("Failed to fetch Facebook pages:", pagesError);
      return [];
    });

    const pages = pageInventory.filter((page) => page.hasAccessToken);

    if (!pages.length) {
      if (pageInventory.length > 0) {
        return redirectToCallbackTargetError(
          callbackTarget,
          "facebook_pages_unavailable",
          buildFacebookPagesUnavailableMessage(pageInventory)
        );
      }

      return redirectToCallbackTarget(
        appendCallbackTargetParams(callbackTarget, {
          error: "no_pages_found",
        })
      );
    }

    let connectionResult;
    try {
      connectionResult = await resolveFacebookPageConnection({
        databaseClient: supabase,
        restaurantId,
        createdBy,
        longLivedUserToken,
        facebookOauthUserId,
        callbackTarget,
        pages: pages.map((page) => ({
          id: page.id,
          name: page.name || null,
          accessToken: page.accessToken,
        })),
        pendingSessionId,
      });
    } catch (error) {
      if (
        typeof (error as { code?: unknown } | null)?.code === "string" &&
        String((error as { code?: string }).code) === "facebook_page_update_failed"
      ) {
        console.error("Failed to update restaurant:", error);
        return redirectToCallbackTarget(
          appendCallbackTargetParams(callbackTarget, {
            error: "update_failed",
          })
        );
      }

      throw error;
    }

    if (connectionResult.status === "select_page") {
      if (isWebCallbackTarget) {
        const response = NextResponse.redirect(
          appendCallbackTargetParams(callbackTarget, {
            social: "facebook_select_page",
            pendingSessionId: connectionResult.pendingSessionId,
          })
        );
        const pendingCookie = buildPendingFacebookConnectCookie(
          encodePendingFacebookConnectState({
            restaurantId,
            longLivedUserToken,
            facebookOauthUserId,
            returnTo,
          })
        );
        response.cookies.set(pendingCookie.name, String(pendingCookie.value), {
          httpOnly: pendingCookie.httpOnly,
          secure: pendingCookie.secure,
          sameSite: "strict",
          maxAge: pendingCookie.maxAge,
          path: pendingCookie.path,
        });
        return response;
      }

      return redirectToCallbackTarget(
        appendCallbackTargetParams(callbackTarget, {
          social: "facebook_select_page",
          pendingSessionId: connectionResult.pendingSessionId,
        })
      );
    }

    return redirectToCallbackTarget(
      appendCallbackTargetParams(callbackTarget, {
        social: "facebook_connected",
      })
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in Facebook callback:", error);
    return redirectToCallbackTarget(
      appendCallbackTargetParams(buildWebCallbackTarget("/settings?tab=social"), {
        error: "callback_failed",
      })
    );
  }
}
