/**
 * Instagram Webhook Route
 *
 * Handles Instagram Messaging API webhooks via the Meta/Facebook Graph API.
 *
 * Two endpoints:
 * - GET: Webhook verification (Meta verifies the endpoint on setup)
 * - POST: Receive incoming messages from Instagram DMs
 *
 * @see https://developers.facebook.com/docs/messenger-platform/webhooks
 */

import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";
import { getFacebookAppCredentials, getInstagramWebhookSecrets } from "@/lib/meta-app-config";
import { getSupabaseAdmin } from "../_shared/supabase-admin";
import {
  verifyInstagramSignature,
  verifyLegacyMetaSignature,
} from "../_shared/signature";
import { shouldForwardSocialWebhook } from "../_shared/forwarding";
import {
  getOrCreateConversation,
  isServiceActive,
} from "../_shared/conversation";

// Types for Instagram webhook payloads
interface InstagramSender {
  id: string;
}

interface InstagramRecipient {
  id: string;
}

interface InstagramMessageAttachment {
  type: string;
  payload: {
    url?: string;
    sticker_id?: number;
  };
}

interface InstagramMessage {
  mid: string;
  text?: string;
  attachments?: InstagramMessageAttachment[];
  is_echo?: boolean;
  is_deleted?: boolean;
  reply_to?: {
    mid: string;
  };
}

interface InstagramMessagingEvent {
  sender: InstagramSender;
  recipient: InstagramRecipient;
  timestamp: number;
  message?: InstagramMessage;
  read?: {
    watermark: number;
  };
  delivery?: {
    mids: string[];
    watermark: number;
  };
  reaction?: {
    mid: string;
    action: "react" | "unreact";
    reaction?: string;
    emoji?: string;
  };
}

interface InstagramWebhookEntry {
  id: string;
  time: number;
  messaging?: InstagramMessagingEvent[];
}

interface InstagramWebhookPayload {
  object: string;
  entry: InstagramWebhookEntry[];
}

async function fetchInstagramBusinessAccountIdFromFacebookPage(
  pageId: string,
  pageAccessToken: string
): Promise<string | null> {
  try {
    const pageUrl = new URL(`https://graph.facebook.com/v19.0/${pageId}`);
    pageUrl.searchParams.set("fields", "instagram_business_account{id}");
    pageUrl.searchParams.set("access_token", pageAccessToken);

    const response = await fetch(pageUrl.toString());
    const data = await response.json();
    const businessId = data?.instagram_business_account?.id;
    return typeof businessId === "string" && businessId.length > 0
      ? businessId
      : null;
  } catch (error) {
    Sentry.captureException(error);
    return null;
  }
}

async function hydrateInstagramBusinessAccountIdFromSenderHistory(
  instagramAccountId: string,
  senderId: string
): Promise<any | null> {
  const { data: contactRows, error: contactsError } = await getSupabaseAdmin()
    .from("contacts")
    .select("restaurant_id")
    .eq("instagram_user_id", senderId)
    .limit(10);

  if (contactsError) {
    console.error("[Instagram] Failed sender-history lookup:", contactsError);
    return null;
  }

  const restaurantIds = Array.from(
    new Set((contactRows || []).map((row) => row.restaurant_id).filter(Boolean))
  );

  if (restaurantIds.length !== 1) {
    return null;
  }

  const restaurantId = restaurantIds[0];
  const { data: restaurant, error: restaurantError } = (await getSupabaseAdmin()
    .from("restaurants")
    .select("*")
    .eq("id", restaurantId)
    .single()) as { data: any; error: unknown };

  if (restaurantError || !restaurant?.instagram_access_token) {
    return null;
  }

  const currentBusinessId = String(restaurant.instagram_business_account_id || "");
  if (currentBusinessId !== instagramAccountId) {
    const { error: updateError } = await getSupabaseAdmin()
      .from("restaurants")
      .update({ instagram_business_account_id: instagramAccountId })
      .eq("id", restaurantId);

    if (updateError) {
      console.error(
        "[Instagram] Failed to backfill instagram_business_account_id from sender history:",
        updateError
      );
      return null;
    }

    restaurant.instagram_business_account_id = instagramAccountId;
    console.log(
      `[Instagram] Backfilled instagram_business_account_id from sender history for restaurant ${restaurantId}`
    );
  }

  return restaurant;
}

async function hydrateInstagramBusinessAccountIdFromFacebookPageLookup(
  instagramAccountId: string
): Promise<any | null> {
  const { data: candidates, error: candidatesError } = (await getSupabaseAdmin()
    .from("restaurants")
    .select(
      "id, instagram_access_token, facebook_page_id, facebook_page_access_token, instagram_business_account_id"
    )
    .not("instagram_access_token", "is", null)
    .not("facebook_page_id", "is", null)
    .not("facebook_page_access_token", "is", null)
    .limit(100)) as { data: any[] | null; error: unknown };

  if (candidatesError || !candidates?.length) {
    return null;
  }

  for (const candidate of candidates) {
    const pageId = String(candidate.facebook_page_id || "").trim();
    const pageAccessToken = String(candidate.facebook_page_access_token || "").trim();
    if (!pageId || !pageAccessToken) continue;

    const resolvedBusinessId = await fetchInstagramBusinessAccountIdFromFacebookPage(
      pageId,
      pageAccessToken
    );

    if (resolvedBusinessId !== instagramAccountId) {
      continue;
    }

    const { error: updateError } = await getSupabaseAdmin()
      .from("restaurants")
      .update({ instagram_business_account_id: instagramAccountId })
      .eq("id", candidate.id);

    if (updateError) {
      console.error(
        "[Instagram] Failed to backfill instagram_business_account_id from page lookup:",
        updateError
      );
      return null;
    }

    const { data: fullRestaurant } = (await getSupabaseAdmin()
      .from("restaurants")
      .select("*")
      .eq("id", candidate.id)
      .single()) as { data: any };

    if (fullRestaurant) {
      console.log(
        `[Instagram] Backfilled instagram_business_account_id from Facebook page lookup for restaurant ${candidate.id}`
      );
      return fullRestaurant;
    }
  }

  return null;
}

/**
 * Backfill instagram_business_account_id for a restaurant and return the full row.
 */
async function backfillIgbaIdAndReturn(
  restaurantId: string,
  igbaId: string,
  strategy: string
): Promise<any | null> {
  const { error: updateError } = await getSupabaseAdmin()
    .from("restaurants")
    .update({ instagram_business_account_id: igbaId })
    .eq("id", restaurantId);

  if (updateError) {
    console.error(
      `[Instagram] Failed to backfill instagram_business_account_id (${strategy}):`,
      updateError
    );
    return null;
  }

  const { data: fullRestaurant } = (await getSupabaseAdmin()
    .from("restaurants")
    .select("*")
    .eq("id", restaurantId)
    .single()) as { data: any };

  if (fullRestaurant) {
    console.log(
      `[Instagram] Backfilled instagram_business_account_id via ${strategy} for restaurant ${restaurantId}`
    );
  }

  return fullRestaurant || null;
}

/**
 * Level 5 self-heal: three strategies to map webhook entry ID → restaurant.
 *
 * Strategy 1: Direct node probe — try to read the IGBA node via both
 *   graph.facebook.com and graph.instagram.com with the restaurant's token.
 * Strategy 2: debug_token — ask Meta to inspect the token; if profile_id
 *   matches the webhook entry ID, confirmed match.
 * Strategy 3: Single unmatched candidate — if exactly one restaurant has a
 *   valid Instagram token but no IGBA ID, and no other restaurant claims
 *   this webhook entry ID, assume it's the match.
 */
async function hydrateInstagramBusinessAccountIdFromTokenProbe(
  webhookEntryId: string
): Promise<any | null> {
  const { data: candidates, error: candidatesError } = (await getSupabaseAdmin()
    .from("restaurants")
    .select("id, instagram_access_token, instagram_business_account_id")
    .not("instagram_access_token", "is", null)
    .limit(100)) as { data: any[] | null; error: unknown };

  if (candidatesError || !candidates?.length) {
    return null;
  }

  // Only probe restaurants that don't already have a matching IGBA ID
  const needsProbe = candidates.filter(
    (r) => String(r.instagram_business_account_id || "") !== webhookEntryId
  );

  if (needsProbe.length === 0) return null;

  // Strategy 1: Direct node probe via Facebook Graph API then Instagram Graph API.
  // IGBA IDs are Facebook-side nodes, so graph.facebook.com is more likely to work.
  for (const candidate of needsProbe) {
    const token = String(candidate.instagram_access_token || "").trim();
    if (!token) continue;

    for (const baseUrl of [
      "https://graph.facebook.com/v21.0",
      "https://graph.instagram.com/v21.0",
    ]) {
      try {
        const probeUrl = new URL(`${baseUrl}/${webhookEntryId}`);
        probeUrl.searchParams.set("fields", "id,username");
        probeUrl.searchParams.set("access_token", token);

        const response = await fetch(probeUrl.toString());
        if (!response.ok) continue;

        const data = await response.json();
        if (data?.id && String(data.id) === webhookEntryId) {
          return await backfillIgbaIdAndReturn(candidate.id, webhookEntryId, "node probe");
        }
      } catch {
        continue;
      }
    }
  }

  // Strategy 2: debug_token — Meta's token inspection may return profile_id = IGBA ID.
  const fbCreds = getFacebookAppCredentials();
  if (fbCreds) {
    const appToken = `${fbCreds.appId}|${fbCreds.appSecret}`;
    for (const candidate of needsProbe) {
      const token = String(candidate.instagram_access_token || "").trim();
      if (!token) continue;

      try {
        const debugUrl = new URL("https://graph.facebook.com/v21.0/debug_token");
        debugUrl.searchParams.set("input_token", token);
        debugUrl.searchParams.set("access_token", appToken);

        const response = await fetch(debugUrl.toString());
        if (!response.ok) continue;

        const data = await response.json();
        const profileId = String(data?.data?.profile_id || "");

        if (profileId && profileId === webhookEntryId) {
          return await backfillIgbaIdAndReturn(candidate.id, webhookEntryId, "debug_token");
        }
      } catch {
        continue;
      }
    }
  }

  // Strategy 3: Single unmatched candidate — if exactly one restaurant has an
  // Instagram token but no instagram_business_account_id, it's very likely the
  // one this webhook is for. Validate that the token is still active first.
  const unmatched = needsProbe.filter((r) => !r.instagram_business_account_id);
  if (unmatched.length === 1) {
    const candidate = unmatched[0];
    const token = String(candidate.instagram_access_token || "").trim();
    if (token) {
      try {
        const meUrl = new URL("https://graph.instagram.com/me");
        meUrl.searchParams.set("fields", "id");
        meUrl.searchParams.set("access_token", token);

        const response = await fetch(meUrl.toString());
        if (response.ok) {
          console.log(
            `[Instagram] Single unmatched candidate ${candidate.id} has valid token; assigning IGBA ID ${webhookEntryId}`
          );
          return await backfillIgbaIdAndReturn(candidate.id, webhookEntryId, "single candidate");
        }
      } catch {
        // Token validation failed; skip
      }
    }
  }

  return null;
}

async function resolveRestaurantForInstagramWebhook(
  instagramAccountId: string,
  senderId: string
): Promise<any | null> {
  const { data: primaryMatch } = (await getSupabaseAdmin()
    .from("restaurants")
    .select("*")
    .eq("instagram_account_id", instagramAccountId)
    .single()) as { data: any };

  if (primaryMatch) return primaryMatch;

  const { data: fallbackMatch } = (await getSupabaseAdmin()
    .from("restaurants")
    .select("*")
    .eq("instagram_business_account_id", instagramAccountId)
    .single()) as { data: any };

  if (fallbackMatch) return fallbackMatch;

  const senderHistoryMatch = await hydrateInstagramBusinessAccountIdFromSenderHistory(
    instagramAccountId,
    senderId
  );
  if (senderHistoryMatch) return senderHistoryMatch;

  const pageLookupMatch = await hydrateInstagramBusinessAccountIdFromFacebookPageLookup(
    instagramAccountId
  );
  if (pageLookupMatch) return pageLookupMatch;

  // Level 5: Token probe — try each restaurant's Instagram token against the webhook entry ID
  const tokenProbeMatch = await hydrateInstagramBusinessAccountIdFromTokenProbe(
    instagramAccountId
  );
  if (tokenProbeMatch) return tokenProbeMatch;

  return null;
}

async function forwardInstagramWebhookIfUnknownAccount(
  rawBody: string,
  signature256: string | null,
  signatureSha1: string | null,
  instagramAccountIds: string[]
): Promise<boolean> {
  const configuredForwardUrl = process.env.SOCIAL_WEBHOOK_FORWARD_INSTAGRAM_URL;
  if (!shouldForwardSocialWebhook("instagram", configuredForwardUrl)) return false;
  const forwardUrl = configuredForwardUrl!;

  const normalizedAccountIds = Array.from(
    new Set(
      instagramAccountIds
        .map((value) => String(value || "").trim())
        .filter(Boolean)
    )
  );
  if (normalizedAccountIds.length === 0) return false;

  try {
    const { data: primaryMatches, error: primaryError } = await getSupabaseAdmin()
      .from("restaurants")
      .select("id")
      .in("instagram_account_id", normalizedAccountIds)
      .limit(1);

    if (primaryError) {
      console.error(
        "[Instagram] Error checking restaurants for instagram_account_id:",
        primaryError
      );
      return false;
    }

    if (primaryMatches && primaryMatches.length > 0) return false;

    const { data: fallbackMatches, error: fallbackError } = await getSupabaseAdmin()
      .from("restaurants")
      .select("id")
      .in("instagram_business_account_id", normalizedAccountIds)
      .limit(1);

    if (fallbackError) {
      console.error(
        "[Instagram] Error checking restaurants for instagram_business_account_id:",
        fallbackError
      );
      return false;
    }

    if (fallbackMatches && fallbackMatches.length > 0) return false;

    console.warn(
      `[Instagram] Unknown account id(s) ${normalizedAccountIds.join(", ")}; forwarding to ${forwardUrl}`
    );

    void fetch(forwardUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(signature256 ? { "x-hub-signature-256": signature256 } : {}),
        ...(signatureSha1 ? { "x-hub-signature": signatureSha1 } : {}),
      },
      body: rawBody,
    })
      .then((resp) => {
        console.log(`[Instagram] Forwarded webhook to ${forwardUrl}: ${resp.status}`);
      })
      .catch((err) => {
        console.error("[Instagram] Failed to forward webhook:", err);
      });

    return true;
  } catch (err) {
    console.error("[Instagram] Error forwarding webhook:", err);
    return false;
  }
}

/**
 * GET /api/webhooks/instagram
 *
 * Webhook verification endpoint. Meta sends a GET request with:
 * - hub.mode: "subscribe"
 * - hub.verify_token: The token you set in the Meta dashboard
 * - hub.challenge: A random string to echo back
 *
 * Returns the challenge if the verify token matches.
 */
async function handleGET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  // Get the verify token from environment
  const verifyToken = process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN;

  if (!verifyToken) {
    console.error("INSTAGRAM_WEBHOOK_VERIFY_TOKEN is not configured");
    return NextResponse.json(
      { error: "Webhook not configured" },
      { status: 500 }
    );
  }

  if (mode === "subscribe" && token === verifyToken) {
    console.log("Instagram webhook verified successfully");
    // Return the challenge as plain text (required by Meta)
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  console.error("Instagram webhook verification failed", { mode, token });
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * POST /api/webhooks/instagram
 *
 * Receives incoming Instagram messages.
 * Message payload structure:
 * {
 *   "object": "instagram",
 *   "entry": [{
 *     "id": "<INSTAGRAM_BUSINESS_ACCOUNT_ID>",
 *     "time": 1234567890,
 *     "messaging": [{
 *       "sender": { "id": "<IGSID>" },
 *       "recipient": { "id": "<INSTAGRAM_BUSINESS_ACCOUNT_ID>" },
 *       "timestamp": 1234567890,
 *       "message": {
 *         "mid": "<MESSAGE_ID>",
 *         "text": "Hello!"
 *       }
 *     }]
 *   }]
 * }
 */
async function handlePOST(request: NextRequest) {
  const appSecrets = getInstagramWebhookSecrets();

  // Get raw body for signature verification
  const rawBody = await request.text();
  const signature256 = request.headers.get("x-hub-signature-256");
  const signatureSha1 = request.headers.get("x-hub-signature");

  // Verify signature if app secret is configured
  if (appSecrets.length > 0) {
    const signature256Valid = appSecrets.some((secret) =>
      verifyInstagramSignature(rawBody, signature256, secret)
    );

    const signatureSha1Valid =
      !signature256Valid &&
      !!signatureSha1 &&
      appSecrets.some((secret) =>
        verifyLegacyMetaSignature(rawBody, signatureSha1, secret)
      );

    if (!signature256Valid && !signatureSha1Valid) {
      console.error("Instagram webhook signature verification failed", {
        hasSignature256: !!signature256,
        hasSignatureSha1: !!signatureSha1,
        secretCandidates: appSecrets.length,
      });
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  } else {
    console.warn(
      "No Instagram/Facebook/Meta app secret configured - skipping signature verification"
    );
  }

  let body: InstagramWebhookPayload;
  try {
    body = JSON.parse(rawBody);
  } catch {
    console.error("Failed to parse Instagram webhook payload");
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Only handle Instagram events
  if (body.object !== "instagram") {
    console.log(`Ignoring non-Instagram webhook: ${body.object}`);
    return NextResponse.json({ received: true });
  }

  // If this webhook is for an Instagram account not present in this environment's DB,
  // forward it (useful when Meta is configured to deliver to prod but you're testing staging).
  const instagramAccountIds =
    body.entry
      ?.map((entry) => String(entry?.id ?? "").trim())
      .filter(Boolean) || [];
  if (
    await forwardInstagramWebhookIfUnknownAccount(
      rawBody,
      signature256,
      signatureSha1,
      instagramAccountIds
    )
  ) {
    return NextResponse.json({ received: true });
  }

  // Return 200 immediately to avoid Meta's timeout
  // Process messages asynchronously
  const response = NextResponse.json({ received: true });

  // Process each entry asynchronously (don't await)
  processWebhookEntries(body.entry).catch((error) => {
    Sentry.captureException(error);
    console.error("Error processing Instagram webhook entries:", error);
  });

  return response;
}

/**
 * Process webhook entries asynchronously.
 */
async function processWebhookEntries(
  entries: InstagramWebhookEntry[]
): Promise<void> {
  for (const entry of entries) {
    const instagramAccountId = entry.id;

    if (!entry.messaging) {
      continue;
    }

    for (const event of entry.messaging) {
      try {
        await processMessagingEvent(instagramAccountId, event);
      } catch (error) {
        Sentry.captureException(error);
        console.error("Error processing messaging event:", error, {
          instagramAccountId,
          event,
        });
      }
    }
  }
}

/**
 * Process a single messaging event.
 */
async function processMessagingEvent(
  instagramAccountId: string,
  event: InstagramMessagingEvent
): Promise<void> {
  // Skip echo messages (messages sent by the business)
  if (event.message?.is_echo) {
    console.log("Skipping echo message");
    return;
  }

  // Skip deleted messages
  if (event.message?.is_deleted) {
    console.log("Skipping deleted message");
    return;
  }

  // Skip read receipts
  if (event.read) {
    console.log(
      `[Instagram] Messages read up to ${new Date(event.read.watermark).toISOString()}`
    );
    return;
  }

  // Skip delivery confirmations
  if (event.delivery) {
    console.log(
      `[Instagram] Messages delivered: ${event.delivery.mids?.join(", ") || "unknown"}`
    );
    return;
  }

  // Skip reactions (for now)
  if (event.reaction) {
    console.log(
      `[Instagram] Reaction ${event.reaction.action}: ${event.reaction.emoji || event.reaction.reaction} on message ${event.reaction.mid}`
    );
    return;
  }

  // Must have a message
  if (!event.message) {
    console.log("No message in event, skipping");
    return;
  }

  const senderId = event.sender.id;
  const messageId = event.message.mid;
  const messageText = event.message.text || "";
  const attachments = event.message.attachments || [];

  console.log(
    `Instagram DM: ${senderId} -> ${instagramAccountId}: "${messageText.substring(0, 50)}..." (${messageId})`
  );

  // Find the restaurant by Instagram account ID.
  // Try native user ID first, then fall back to business account ID (IGBA ID
  // from a previous Facebook Page connection) since webhooks may use either.
  const restaurant: any = await resolveRestaurantForInstagramWebhook(
    instagramAccountId,
    senderId
  );

  if (!restaurant) {
    console.error(
      `No restaurant found for Instagram account: ${instagramAccountId}`
    );
    return;
  }

  // Check if services are active (subscription + grace period check)
  if (!isServiceActive(restaurant)) {
    console.log(
      `Service suspended for restaurant ${restaurant.id} - ignoring Instagram DM`
    );
    return;
  }

  // Get or create contact by Instagram user ID
  // Use whichever token is available: Facebook Page token or native Instagram token
  const accessTokenForProfile = restaurant.facebook_page_access_token || restaurant.instagram_access_token;
  const isNativeInstagramToken = !restaurant.facebook_page_access_token && !!restaurant.instagram_access_token;

  const contact = await getOrCreateInstagramContact(
    restaurant.id,
    senderId,
    instagramAccountId,
    accessTokenForProfile,
    isNativeInstagramToken
  );

  if (!contact) {
    console.error("Failed to get or create contact for Instagram user");
    return;
  }

  // Check if contact opted out
  if (contact.opted_out) {
    console.log(`Contact ${senderId} has opted out, ignoring message`);
    return;
  }

  // Create idempotency key to prevent duplicate processing
  const idempotencyKey = `instagram_${messageId}`;

  const payload = {
    sender_id: senderId,
    recipient_id: instagramAccountId,
    message_id: messageId,
    text: messageText,
    attachments: attachments.map((att) => ({
      type: att.type,
      url: att.payload?.url,
    })),
    timestamp: event.timestamp,
    channel: "instagram",
    // Include reply context if present
    reply_to: event.message.reply_to?.mid,
  };

  // Reserve idempotency before creating/reusing a conversation.
  // This prevents duplicate conversation rows under concurrent webhook deliveries.
  const { data: reservedEvent, error: reserveEventError } = await getSupabaseAdmin()
    .from("events")
    .insert({
      restaurant_id: restaurant.id,
      conversation_id: null,
      contact_id: contact.id,
      type: "inbound_instagram",
      payload,
      idempotency_key: idempotencyKey,
    })
    .select("id")
    .single();

  if (reserveEventError) {
    if (reserveEventError.code === "23505") {
      console.log(`Duplicate Instagram message ${messageId}, skipping`);
      return;
    }

    console.error("Failed to reserve Instagram message event:", reserveEventError);
    return;
  }

  // Get or create conversation
  const conversation = await getOrCreateConversation(
    restaurant.id,
    contact.id,
    "instagram",
    "inbound_instagram"
  );

  if (!conversation) {
    console.error("Failed to get or create conversation");
    // Release reservation so a retry can process this inbound event.
    await getSupabaseAdmin()
      .from("events")
      .delete()
      .eq("id", reservedEvent.id);
    return;
  }

  const { error: linkEventError } = await getSupabaseAdmin()
    .from("events")
    .update({
      conversation_id: conversation.id,
      payload,
    })
    .eq("id", reservedEvent.id);

  if (linkEventError) {
    console.error("Failed to link Instagram message event to conversation:", linkEventError);
    return;
  }

  console.log(
    `Instagram message logged for restaurant ${restaurant.id}, conversation ${conversation.id}`
  );

  // Forward to Express backend for state machine processing
  const apiBaseUrl = getBackendApiBaseUrl();
  const internalApiKey = process.env.INTERNAL_API_KEY;

  try {
    const response = await fetch(`${apiBaseUrl}/instagram/process-message`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(internalApiKey && { "X-Internal-API-Key": internalApiKey }),
      },
      body: JSON.stringify({
        restaurantId: restaurant.id,
        contactId: contact.id,
        conversationId: conversation.id,
        instagramUserId: senderId,
        message: messageText,
        messageId,
      }),
    });

    if (!response.ok) {
      console.error(
        `Failed to forward Instagram message to state machine: ${response.status}`
      );
    } else {
      console.log(
        `Instagram message forwarded to state machine for processing`
      );
    }
  } catch (forwardError) {
    console.error("Error forwarding Instagram message to state machine:", forwardError);
  }
}

/**
 * Get or create a contact for an Instagram user.
 */
async function getOrCreateInstagramContact(
  restaurantId: string,
  instagramUserId: string,
  _instagramAccountId: string,
  accessToken?: string | null,
  isNativeInstagramToken: boolean = false
): Promise<{ id: string; opted_out: boolean } | null> {
  const supabase = getSupabaseAdmin();
  const instagramPhoneKey = `instagram:${instagramUserId}`;

  // First, try to find existing contact by Instagram user ID
  const { data: existingContact } = await supabase
    .from("contacts")
    .select("id, opted_out, name, instagram_user_id")
    .eq("restaurant_id", restaurantId)
    .eq("instagram_user_id", instagramUserId)
    .single();

  if (existingContact) {
    if (accessToken) {
      const profile = await fetchInstagramUserProfile(instagramUserId, accessToken, isNativeInstagramToken);
      const updates: Record<string, string> = {};
      if (!existingContact.name && profile.name) updates.name = profile.name;
      if (profile.profilePicUrl) updates.profile_picture_url = profile.profilePicUrl;
      if (Object.keys(updates).length > 0) {
        await supabase
          .from("contacts")
          .update(updates)
          .eq("id", existingContact.id);
      }
    }
    return existingContact;
  }

  // Legacy/race-safe fallback: resolve by deterministic Instagram phone key.
  // Older rows may exist with this key before instagram_user_id was populated.
  const { data: existingByPhone } = await supabase
    .from("contacts")
    .select("id, opted_out, name, instagram_user_id")
    .eq("restaurant_id", restaurantId)
    .eq("phone_e164", instagramPhoneKey)
    .single();

  if (existingByPhone) {
    if (!existingByPhone.instagram_user_id) {
      await supabase
        .from("contacts")
        .update({ instagram_user_id: instagramUserId })
        .eq("id", existingByPhone.id);
    }

    if (accessToken) {
      const profile = await fetchInstagramUserProfile(
        instagramUserId,
        accessToken,
        isNativeInstagramToken
      );
      const updates: Record<string, string> = {};
      if (!existingByPhone.name && profile.name) updates.name = profile.name;
      if (profile.profilePicUrl) updates.profile_picture_url = profile.profilePicUrl;
      if (Object.keys(updates).length > 0) {
        await supabase
          .from("contacts")
          .update(updates)
          .eq("id", existingByPhone.id);
      }
    }

    return {
      id: existingByPhone.id,
      opted_out: existingByPhone.opted_out,
    };
  }

  // Try to fetch the user's profile from Instagram Graph API
  let userName: string | null = null;
  let profilePicUrl: string | null = null;
  if (accessToken) {
    const profile = await fetchInstagramUserProfile(instagramUserId, accessToken, isNativeInstagramToken);
    userName = profile.name;
    profilePicUrl = profile.profilePicUrl;
  }

  // Create new contact for Instagram user
  // Note: Instagram users don't have phone numbers, so we use a placeholder
  // The instagram_user_id is the unique identifier
  const { data: newContact, error } = await supabase
    .from("contacts")
    .insert({
      restaurant_id: restaurantId,
      phone_e164: instagramPhoneKey, // Placeholder format for Instagram contacts
      instagram_user_id: instagramUserId,
      name: userName,
      profile_picture_url: profilePicUrl,
      opted_out: false,
    })
    .select("id, opted_out")
    .single();

  // Handle race/duplicate delivery safely: another worker may have inserted this row first.
  if (error?.code === "23505") {
    console.warn(
      `[Instagram] Contact insert conflict for ${instagramPhoneKey}; reusing existing contact`
    );

    const { data: conflictContact } = await supabase
      .from("contacts")
      .select("id, opted_out, instagram_user_id")
      .eq("restaurant_id", restaurantId)
      .eq("phone_e164", instagramPhoneKey)
      .single();

    if (conflictContact) {
      if (!conflictContact.instagram_user_id) {
        await supabase
          .from("contacts")
          .update({ instagram_user_id: instagramUserId })
          .eq("id", conflictContact.id);
      }

      return {
        id: conflictContact.id,
        opted_out: conflictContact.opted_out,
      };
    }
  }

  if (error) {
    console.error("Failed to create Instagram contact:", error);
    return null;
  }

  return newContact;
}

/**
 * Fetch an Instagram user's profile (name + profile pic) from the Graph API.
 * Uses the Instagram-scoped user ID (IGSID) to query the user's profile.
 */
async function fetchInstagramUserProfile(
  instagramUserId: string,
  accessToken: string,
  _isNativeInstagramToken: boolean = false
): Promise<{ name: string | null; profilePicUrl: string | null }> {
  // Try graph.facebook.com first (works for reading other users' profiles
  // with a Page token), then fall back to graph.instagram.com.
  for (const baseUrl of [
    'https://graph.facebook.com/v21.0',
    'https://graph.instagram.com/v21.0',
  ]) {
    try {
      // The Messaging User Profile API only supports 'name' and 'profile_pic'.
      // Requesting 'username' returns an error for messaging participants.
      const response = await fetch(
        `${baseUrl}/${instagramUserId}?fields=name,profile_pic&access_token=${accessToken}`
      );

      if (!response.ok) continue;

      const data = await response.json();
      if (data.name || data.profile_pic) {
        return {
          name: data.name || null,
          profilePicUrl: data.profile_pic || null,
        };
      }
    } catch {
      continue;
    }
  }

  console.warn(`[Instagram] Failed to fetch profile for ${instagramUserId} from both Graph APIs`);
  return { name: null, profilePicUrl: null };
}

// Export handlers with rate limiting applied (webhook endpoints - 1000 req/min)
export async function GET(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.webhook);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handleGET(request);
}

export async function POST(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.webhook);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handlePOST(request);
}
