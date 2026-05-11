import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";
import {
  getFacebookAppCredentials,
  getInstagramAppSecretForClient,
  getInstagramClientId,
} from "@/lib/meta-app-config";
import { normalizeRelativeReturnTo } from "@/lib/onboarding-flow";
import {
  appendCallbackTargetParams,
  buildWebCallbackTarget,
  normalizeSocialCallbackTarget,
} from "@/lib/social-callback-target";
import {
  deleteSocialOauthPendingSession,
  getSocialOauthPendingSessionForCallback,
} from "@/lib/social-oauth-pending-sessions";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";
const REDIRECT_URI = `${APP_URL}/api/social/instagram/callback`;
const INSTAGRAM_WEBHOOK_FIELDS = [
  "messages",
  "messaging_postbacks",
  "messaging_seen",
  "messaging_referral",
  "message_reactions",
];

type InstagramTokenPayload = {
  access_token?: unknown;
  user_id?: unknown;
};

function normalizeNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function normalizeInstagramUserId(value: unknown): string | null {
  const stringValue = normalizeNonEmptyString(value);
  if (stringValue) return stringValue;

  // Instagram IDs are integer identifiers; normalize numeric payloads into a
  // stable string representation for downstream storage.
  if (typeof value === "number" && Number.isFinite(value) && Number.isInteger(value)) {
    return String(value);
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  return null;
}

function extractInstagramTokenPayload(tokenData: unknown): {
  shortLivedToken: string | null;
  instagramUserId: string | null;
} {
  if (!tokenData || typeof tokenData !== "object") {
    return {
      shortLivedToken: null,
      instagramUserId: null,
    };
  }

  const directPayload = tokenData as InstagramTokenPayload & {
    data?: unknown;
  };
  const directAccessToken = normalizeNonEmptyString(directPayload.access_token);
  const directUserId = normalizeInstagramUserId(directPayload.user_id);

  if (directAccessToken && directUserId) {
    return {
      shortLivedToken: directAccessToken,
      instagramUserId: directUserId,
    };
  }

  const nestedPayloads = Array.isArray(directPayload.data)
    ? directPayload.data
    : [];

  for (const entry of nestedPayloads) {
    if (!entry || typeof entry !== "object") continue;

    const nestedPayload = entry as InstagramTokenPayload;
    const nestedAccessToken = normalizeNonEmptyString(
      nestedPayload.access_token
    );
    const nestedUserId = normalizeInstagramUserId(nestedPayload.user_id);

    if (nestedAccessToken && nestedUserId) {
      return {
        shortLivedToken: nestedAccessToken,
        instagramUserId: nestedUserId,
      };
    }
  }

  return {
    shortLivedToken: directAccessToken,
    instagramUserId: directUserId,
  };
}

function shouldRetryInstagramLongLivedTokenAsGet(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;

  const error =
    "error" in data && data.error && typeof data.error === "object"
      ? data.error
      : null;
  const message =
    error && "message" in error ? normalizeNonEmptyString(error.message) : null;

  return message === "Unsupported request - method type: get";
}

function summarizeTokenResponseShape(tokenData: unknown): string[] {
  if (!tokenData || typeof tokenData !== "object") return [];
  return Object.keys(tokenData as Record<string, unknown>).sort();
}

async function fetchInstagramBusinessAccountIdFromFacebookPage(
  pageId: string,
  pageAccessToken: string
): Promise<string | null> {
  try {
    const pageUrl = new URL(`https://graph.facebook.com/v19.0/${pageId}`);
    pageUrl.searchParams.set("fields", "instagram_business_account{id,username}");
    pageUrl.searchParams.set("access_token", pageAccessToken);

    const response = await fetch(pageUrl.toString());
    const data = await response.json();
    const businessId = data?.instagram_business_account?.id;
    return typeof businessId === "string" && businessId.length > 0
      ? businessId
      : null;
  } catch (error) {
    Sentry.captureException(error);
    console.warn(
      "[Instagram callback] Unable to resolve instagram_business_account_id from Facebook page",
      { pageId }
    );
    return null;
  }
}

async function exchangeInstagramLongLivedToken(
  shortLivedToken: string,
  instagramAppSecret: string
): Promise<{
  longLivedResponse: Response;
  longLivedData: { access_token?: string; error?: unknown };
}> {
  const readJsonBody = async (
    response: Response
  ): Promise<{ access_token?: string; error?: unknown }> => {
    try {
      return (await response.json()) as { access_token?: string; error?: unknown };
    } catch {
      return {};
    }
  };

  const longLivedUrl = new URL("https://graph.instagram.com/access_token");
  longLivedUrl.searchParams.set("grant_type", "ig_exchange_token");
  longLivedUrl.searchParams.set("client_secret", instagramAppSecret);
  longLivedUrl.searchParams.set("access_token", shortLivedToken);

  const longLivedResponse = await fetch(longLivedUrl.toString());
  const longLivedData = await readJsonBody(longLivedResponse);

  // Meta's docs still describe GET, but some production edges currently reject
  // GET with method-type errors. Fall back to POST only for that exact signal.
  if (longLivedResponse.ok || !shouldRetryInstagramLongLivedTokenAsGet(longLivedData)) {
    return {
      longLivedResponse,
      longLivedData,
    };
  }

  const postBody = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: instagramAppSecret,
    access_token: shortLivedToken,
  }).toString();
  const postHeaders = { "Content-Type": "application/x-www-form-urlencoded" };
  let postUrl = "https://graph.instagram.com/access_token";

  const MAX_POST_REDIRECTS = 3;
  for (let redirectCount = 0; redirectCount <= MAX_POST_REDIRECTS; redirectCount += 1) {
    const postResponse = await fetch(postUrl, {
      method: "POST",
      headers: postHeaders,
      body: postBody,
      redirect: "manual",
    });
    const postData = await readJsonBody(postResponse);
    const locationHeader = normalizeNonEmptyString(
      postResponse.headers.get("location")
    );
    const isRedirect =
      postResponse.status >= 300 &&
      postResponse.status < 400 &&
      Boolean(locationHeader);

    if (isRedirect && locationHeader && redirectCount < MAX_POST_REDIRECTS) {
      postUrl = new URL(locationHeader, postUrl).toString();
      continue;
    }

    return {
      longLivedResponse: postResponse,
      longLivedData: postData,
    };
  }

  // Defensive fallback if the redirect loop exits unexpectedly.
  return {
    longLivedResponse,
    longLivedData,
  };
}

async function ensureInstagramAppWebhookFields() {
  // The graph.facebook.com/{appId}/subscriptions endpoint is a Facebook Graph API
  // endpoint that requires the Facebook App's credentials, not the Instagram App's.
  const fbCreds = getFacebookAppCredentials();
  const verifyToken =
    process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN ||
    process.env.FACEBOOK_VERIFY_TOKEN;

  if (!fbCreds || !verifyToken) {
    console.warn(
      "[Instagram callback] Skipping app webhook field check due to missing app credentials/verify token"
    );
    return;
  }

  const { appId, appSecret } = fbCreds;
  const appAccessToken = `${appId}|${appSecret}`;
  const readUrl = new URL(`https://graph.facebook.com/v24.0/${appId}/subscriptions`);
  readUrl.searchParams.set("access_token", appAccessToken);

  const readResponse = await fetch(readUrl.toString());
  const readData = (await readResponse.json()) as {
    data?: Array<{
      object?: string;
      callback_url?: string;
      fields?: Array<{ name?: string }> | null;
    }>;
    error?: { message?: string };
  };

  if (!readResponse.ok || readData.error) {
    console.warn(
      "[Instagram callback] Failed reading app subscriptions:",
      readData.error || readData
    );
    return;
  }

  const instagramSubscription =
    readData.data?.find((entry) => entry?.object === "instagram") || null;
  if (!instagramSubscription) {
    console.warn(
      "[Instagram callback] No instagram app subscription found; skipping webhook field repair"
    );
    return;
  }

  const callbackUrl =
    typeof instagramSubscription.callback_url === "string" &&
    instagramSubscription.callback_url.trim().length > 0
      ? instagramSubscription.callback_url.trim()
      : `${APP_URL}/api/webhooks/instagram`;

  const currentFields = new Set(
    (instagramSubscription.fields || [])
      .map((field) => String(field?.name || "").trim())
      .filter(Boolean)
  );

  const missingFields = INSTAGRAM_WEBHOOK_FIELDS.filter(
    (field) => !currentFields.has(field)
  );

  if (missingFields.length === 0) return;

  const mergedFields = Array.from(
    new Set([...Array.from(currentFields), ...INSTAGRAM_WEBHOOK_FIELDS])
  );

  const writeBody = new URLSearchParams({
    object: "instagram",
    callback_url: callbackUrl,
    verify_token: verifyToken,
    fields: mergedFields.join(","),
    access_token: appAccessToken,
  });

  const writeResponse = await fetch(
    `https://graph.facebook.com/v24.0/${appId}/subscriptions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: writeBody,
    }
  );
  const writeData = await writeResponse.json();

  if (!writeResponse.ok || writeData?.error) {
    console.warn(
      "[Instagram callback] Failed repairing instagram app webhook fields:",
      writeData?.error || writeData
    );
    return;
  }

  console.log("[Instagram callback] Repaired instagram app webhook fields", {
    addedFields: missingFields,
    callbackUrl,
  });
}

function parseInstagramConnectState(
  value: string | null
):
  | {
      kind: "native";
      pendingSessionId: string;
    }
  | {
      kind: "web";
      restaurantId: string;
      returnTo: string;
      callbackTarget?: string | null;
    }
  | null {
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
    const parsedState = parseInstagramConnectState(state);
    const defaultReturnTo = "/settings?tab=social";
    let restaurantId = "";
    let returnTo = defaultReturnTo;
    let callbackTarget = buildWebCallbackTarget(defaultReturnTo);
    let pendingSessionId: string | null = null;
    let supabase;

    if (!parsedState) {
      return NextResponse.redirect(
        appendCallbackTargetParams(buildWebCallbackTarget(defaultReturnTo), {
          error: "invalid_state",
        })
      );
    }

    if (parsedState.kind === "native") {
      pendingSessionId = parsedState.pendingSessionId;

      let pendingSession;
      try {
        pendingSession = await getSocialOauthPendingSessionForCallback({
          id: pendingSessionId,
          provider: "instagram",
        });
      } catch {
        return NextResponse.redirect(
          appendCallbackTargetParams(buildWebCallbackTarget(defaultReturnTo), {
            error: "invalid_state",
          })
        );
      }

      callbackTarget = pendingSession.callbackTarget;
      restaurantId = pendingSession.restaurantId;

      if (pendingSession.isExpired) {
        return NextResponse.redirect(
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

      supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        return NextResponse.redirect(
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
        return NextResponse.redirect(
          appendCallbackTargetParams(callbackTarget, {
            error: "unauthorized_restaurant",
          })
        );
      }
    }

    const redirectWithParams = (params: Record<string, string>) =>
      NextResponse.redirect(appendCallbackTargetParams(callbackTarget, params));

    // Handle OAuth errors
    if (error) {
      console.error("Instagram OAuth error:", error);
      return redirectWithParams({
        error: "instagram_oauth_denied",
      });
    }

    if (!code || !state) {
      return redirectWithParams({
        error: "invalid_callback",
      });
    }

    const instagramClientId = getInstagramClientId();
    if (!instagramClientId) {
      console.error(
        "Instagram app ID is not configured (set INSTAGRAM_CLIENT_ID or INSTAGRAM_APP_ID)"
      );
      return redirectWithParams({
        error: "instagram_not_configured",
      });
    }

    const instagramAppSecret =
      getInstagramAppSecretForClient(instagramClientId);

    if (!instagramAppSecret) {
      console.error(
        "Instagram app secret is not configured (checked INSTAGRAM_APP_SECRET, FACEBOOK_APP_SECRET, META_APP_SECRET)"
      );
      return redirectWithParams({
        error: "instagram_not_configured",
      });
    }

    // Step 1: Exchange code for short-lived token via Instagram API
    const tokenResponse = await fetch(
      "https://api.instagram.com/oauth/access_token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: instagramClientId,
          client_secret: instagramAppSecret,
          grant_type: "authorization_code",
          redirect_uri: REDIRECT_URI,
          code,
        }),
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || tokenData.error_type) {
      console.error("Failed to exchange code for token:", tokenData);
      return redirectWithParams({
        error: "token_exchange_failed",
      });
    }

    const { shortLivedToken, instagramUserId } =
      extractInstagramTokenPayload(tokenData);

    if (!shortLivedToken || !instagramUserId) {
      console.error(
        "[Instagram callback] Token exchange response missing access token or user id",
        {
          responseKeys: summarizeTokenResponseShape(tokenData),
          hasAccessToken: Boolean(shortLivedToken),
          hasUserId: Boolean(instagramUserId),
        }
      );
      return redirectWithParams({
        error: "token_exchange_failed",
      });
    }

    // Step 2: Exchange short-lived token for long-lived token
    const { longLivedResponse, longLivedData } =
      await exchangeInstagramLongLivedToken(
        shortLivedToken,
        instagramAppSecret
      );

    if (!longLivedResponse.ok || longLivedData.error) {
      console.error("Failed to get long-lived token:", longLivedData);
      return redirectWithParams({
        error: "long_lived_token_failed",
      });
    }

    const longLivedToken = normalizeNonEmptyString(longLivedData.access_token);

    if (!longLivedToken) {
      console.error(
        "[Instagram callback] Long-lived token exchange succeeded without an access token",
        {
          responseKeys: summarizeTokenResponseShape(longLivedData),
        }
      );
      return redirectWithParams({
        error: "long_lived_token_failed",
      });
    }

    // Step 3: Fetch Instagram account info (username + possible webhook-facing id)
    const meUrl = new URL("https://graph.instagram.com/me");
    meUrl.searchParams.set("fields", "id,user_id,username");
    meUrl.searchParams.set("access_token", longLivedToken);

    const meResponse = await fetch(meUrl.toString());
    const meData = await meResponse.json();

    const instagramAccountName = meData.username || null;
    const meId = typeof meData?.id === "string" ? meData.id : null;

    // Step 5: Save Instagram connection to database
    // First, read the existing instagram_account_id to preserve it as the
    // business account ID (IGBA ID from Facebook Page connection) if it differs
    // from the native OAuth user ID. Webhooks may use either ID.
    const { data: existingRestaurant } = await supabase
      .from("restaurants")
      .select(
        "instagram_account_id, instagram_business_account_id, facebook_page_id, facebook_page_access_token"
      )
      .eq("id", restaurantId)
      .single();

    // Meta may deliver webhook recipient IDs as the Instagram Business Account ID (often 178...),
    // while OAuth returns the Instagram-scoped user id. Persist both so webhook matching is stable.
    let instagramBusinessAccountId: string | null = null;

    if (meId && meId !== instagramUserId) {
      instagramBusinessAccountId = meId;
    } else {
      // The Instagram /me endpoint returned the app-scoped user ID, not the IGBA ID.
      // Try additional discovery methods to find the IGBA ID.

      // Probe A: Try the Facebook Graph API /me with the Instagram token.
      // The Facebook endpoint may return the IGBA ID even when Instagram returns app-scoped.
      try {
        const fbMeUrl = new URL("https://graph.facebook.com/v21.0/me");
        fbMeUrl.searchParams.set("fields", "id");
        fbMeUrl.searchParams.set("access_token", longLivedToken);
        const fbMeResponse = await fetch(fbMeUrl.toString());
        if (fbMeResponse.ok) {
          const fbMeData = await fbMeResponse.json();
          const fbMeId = typeof fbMeData?.id === "string" ? fbMeData.id : null;
          if (fbMeId && fbMeId !== instagramUserId) {
            instagramBusinessAccountId = fbMeId;
          }
        }
      } catch (fbMeError) {
        console.warn("[Instagram callback] Facebook /me probe failed (non-fatal):", fbMeError);
      }

      // Probe B: Try fetching connected pages to get instagram_business_account.
      if (!instagramBusinessAccountId) {
        try {
          const pagesUrl = new URL("https://graph.facebook.com/v21.0/me/accounts");
          pagesUrl.searchParams.set("fields", "instagram_business_account{id}");
          pagesUrl.searchParams.set("access_token", longLivedToken);
          const pagesResponse = await fetch(pagesUrl.toString());
          if (pagesResponse.ok) {
            const pagesData = await pagesResponse.json();
            const pages = pagesData?.data || [];
            for (const page of pages) {
              const igbaId = page?.instagram_business_account?.id;
              if (typeof igbaId === "string" && igbaId.length > 0) {
                instagramBusinessAccountId = igbaId;
                break;
              }
            }
          }
        } catch (pagesError) {
          console.warn("[Instagram callback] Pages IGBA probe failed (non-fatal):", pagesError);
        }
      }

      // Probe C (existing): Try via already-connected Facebook Page
      if (
        !instagramBusinessAccountId &&
        existingRestaurant?.facebook_page_id &&
        existingRestaurant?.facebook_page_access_token
      ) {
        instagramBusinessAccountId =
          await fetchInstagramBusinessAccountIdFromFacebookPage(
            existingRestaurant.facebook_page_id,
            existingRestaurant.facebook_page_access_token
          );
      }
    }

    const updateData: Record<string, string | null> = {
      instagram_account_id: instagramUserId,
      instagram_account_name: instagramAccountName,
      instagram_access_token: longLivedToken,
      instagram_oauth_user_id: instagramUserId,
    };

    // If there was a previous instagram_account_id that differs from the
    // native OAuth user ID, preserve it as instagram_business_account_id
    // so webhook lookups still work for old subscriptions.
    if (
      existingRestaurant?.instagram_account_id &&
      existingRestaurant.instagram_account_id !== instagramUserId
    ) {
      updateData.instagram_business_account_id =
        existingRestaurant.instagram_account_id;
    }

    if (instagramBusinessAccountId) {
      updateData.instagram_business_account_id = instagramBusinessAccountId;
    }

    // If we already had a different business account id on file, preserve it.
    if (
      !updateData.instagram_business_account_id &&
      existingRestaurant?.instagram_business_account_id &&
      existingRestaurant.instagram_business_account_id !== instagramUserId
    ) {
      updateData.instagram_business_account_id =
        existingRestaurant.instagram_business_account_id;
    }

    if (!updateData.instagram_business_account_id) {
      console.warn(
        "[Instagram callback] Proceeding without instagram_business_account_id; webhook self-heal may be required",
        { restaurantId, instagramUserId }
      );
    }

    const { error: updateError } = await supabase
      .from("restaurants")
      .update(updateData)
      .eq("id", restaurantId);

    if (updateError) {
      console.error("Failed to update restaurant:", updateError);
      return redirectWithParams({
        error: "update_failed",
      });
    }

    if (pendingSessionId) {
      await deleteSocialOauthPendingSession(pendingSessionId);
    }

    // Step 6: Subscribe to webhook events for this Instagram account
    try {
      const subscribeUrl = `https://graph.instagram.com/v21.0/${instagramUserId}/subscribed_apps`;
      const subscribeResponse = await fetch(subscribeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          subscribed_fields: "messages",
          access_token: longLivedToken,
        }),
      });

      const subscribeData = await subscribeResponse.json();
      if (!subscribeResponse.ok || subscribeData.error) {
        console.error("Failed to subscribe to Instagram webhooks:", subscribeData);
      } else {
        console.log("Successfully subscribed to Instagram webhooks for user:", instagramUserId);
      }
    } catch (subscribeError) {
      Sentry.captureException(subscribeError);
      console.error("Error subscribing to Instagram webhooks:", subscribeError);
    }

    // Step 7: Self-heal app-level webhook fields if they were removed in App Dashboard.
    // Keep the currently configured callback URL and only patch missing fields.
    try {
      await ensureInstagramAppWebhookFields();
    } catch (subscriptionRepairError) {
      Sentry.captureException(subscriptionRepairError);
      console.error(
        "Error ensuring app-level Instagram webhook field subscription:",
        subscriptionRepairError
      );
    }

    // Redirect back to settings with success
    return redirectWithParams({
      social: "instagram_connected",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in Instagram callback:", error);
    return NextResponse.redirect(
      appendCallbackTargetParams(buildWebCallbackTarget("/settings?tab=social"), {
        error: "callback_failed",
      })
    );
  }
}
