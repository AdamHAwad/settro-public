import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";
import { getSupabaseAdmin } from "../_shared/supabase-admin";
import { verifyFacebookSignature } from "../_shared/signature";
import { shouldForwardSocialWebhook } from "../_shared/forwarding";
import {
  getOrCreateConversation,
  isServiceActive,
} from "../_shared/conversation";

/**
 * Facebook Messenger Webhook
 *
 * Handles two types of requests:
 * 1. GET - Webhook verification (challenge-response for Facebook to verify the endpoint)
 * 2. POST - Event notifications (messages, reactions, etc.)
 *
 * Required environment variables:
 * - FACEBOOK_VERIFY_TOKEN: Token you create for webhook verification
 * - FACEBOOK_APP_SECRET: Your Facebook App Secret (for payload signature verification)
 * - FACEBOOK_PAGE_ACCESS_TOKEN: Page access token for sending messages (used by message handlers)
 */

/**
 * Webhook Verification (GET)
 *
 * Facebook sends a GET request to verify the webhook endpoint.
 * We must respond with the hub.challenge value if the verify token matches.
 */
async function handleGET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const verifyToken = process.env.FACEBOOK_VERIFY_TOKEN;

  if (!verifyToken) {
    console.error("FACEBOOK_VERIFY_TOKEN is not configured");
    return new NextResponse("Server configuration error", { status: 500 });
  }

  // Check if mode and token are present
  if (mode && token) {
    // Verify the mode is 'subscribe' and token matches
    if (mode === "subscribe" && token === verifyToken) {
      console.log("Facebook webhook verified successfully");
      // Return the challenge as plain text (not JSON)
      return new NextResponse(challenge, { status: 200 });
    } else {
      console.error("Facebook webhook verification failed: token mismatch");
      return new NextResponse("Forbidden", { status: 403 });
    }
  }

  return new NextResponse("Bad Request", { status: 400 });
}

/**
 * Messenger Event Notification Payload
 */
interface MessengerWebhookPayload {
  object: string;
  entry: Array<{
    id: string;
    time: number;
    messaging: Array<MessengerEvent>;
  }>;
}

interface MessengerEvent {
  sender: { id: string };
  recipient: { id: string };
  timestamp: number;
  message?: {
    mid: string;
    text?: string;
    /**
     * Echo messages are messages sent by the Page (i.e., our own outbound messages).
     * If we process these as inbound, we will create infinite auto-reply loops.
     */
    is_echo?: boolean;
    attachments?: Array<{
      type: string;
      payload: {
        url?: string;
        sticker_id?: number;
      };
    }>;
    quick_reply?: {
      payload: string;
    };
  };
  postback?: {
    title: string;
    payload: string;
  };
  reaction?: {
    reaction: string;
    emoji: string;
    action: "react" | "unreact";
    mid: string;
  };
  read?: {
    watermark: number;
  };
  delivery?: {
    mids: string[];
    watermark: number;
  };
}

async function forwardFacebookWebhookIfUnknownPage(
  rawBody: string,
  signature: string | null,
  pageIds: string[]
): Promise<boolean> {
  const configuredForwardUrl = process.env.SOCIAL_WEBHOOK_FORWARD_FACEBOOK_URL;
  if (!shouldForwardSocialWebhook("facebook", configuredForwardUrl)) return false;
  const forwardUrl = configuredForwardUrl!;

  const normalizedPageIds = Array.from(
    new Set(
      pageIds.map((value) => String(value || "").trim()).filter(Boolean)
    )
  );
  if (normalizedPageIds.length === 0) return false;

  try {
    const { data: restaurants, error } = await getSupabaseAdmin()
      .from("restaurants")
      .select("id")
      .in("facebook_page_id", normalizedPageIds)
      .limit(1);

    if (error) {
      console.error("[Facebook] Error checking restaurants for page ids:", error);
      return false;
    }

    // If this webhook doesn't match any restaurant in this environment,
    // forward it to the configured URL (e.g., staging).
    if (restaurants && restaurants.length > 0) return false;

    console.warn(
      `[Facebook] Unknown page id(s) ${normalizedPageIds.join(", ")}; forwarding to ${forwardUrl}`
    );

    void fetch(forwardUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(signature ? { "x-hub-signature-256": signature } : {}),
      },
      body: rawBody,
    })
      .then((resp) => {
        console.log(`[Facebook] Forwarded webhook to ${forwardUrl}: ${resp.status}`);
      })
      .catch((err) => {
        console.error("[Facebook] Failed to forward webhook:", err);
      });

    return true;
  } catch (err) {
    console.error("[Facebook] Error forwarding webhook:", err);
    return false;
  }
}

/**
 * Event Notification Handler (POST)
 *
 * Facebook sends POST requests with event notifications.
 * We must respond with 200 OK within 5 seconds.
 */
async function handlePOST(request: NextRequest) {
  const appSecret = process.env.FACEBOOK_APP_SECRET;

  if (!appSecret) {
    console.error("FACEBOOK_APP_SECRET is not configured");
    return NextResponse.json(
      { error: "Server configuration error" },
      { status: 500 }
    );
  }

  // Get the raw body for signature verification
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  // Verify the payload signature
  if (!verifyFacebookSignature(rawBody, signature, appSecret)) {
    console.error("Facebook webhook signature verification failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  let body: MessengerWebhookPayload;
  try {
    body = JSON.parse(rawBody);
  } catch {
    console.error("Failed to parse webhook payload");
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Check that this is a page subscription
  if (body.object !== "page") {
    console.warn(`Received non-page webhook object: ${body.object}`);
    return new NextResponse("Not Found", { status: 404 });
  }

  // If this webhook is for a page not present in this environment's DB,
  // forward it (useful when Meta is configured to deliver to prod but you're testing staging).
  const pageIds =
    body.entry
      ?.map((entry) => String(entry?.id ?? "").trim())
      .filter(Boolean) || [];
  if (await forwardFacebookWebhookIfUnknownPage(rawBody, signature, pageIds)) {
    return new NextResponse("EVENT_RECEIVED", { status: 200 });
  }

  // Process each entry (there may be batched events)
  for (const entry of body.entry) {
    const pageId = entry.id;

    // Process each messaging event in the entry
    for (const event of entry.messaging) {
      await handleMessengerEvent(pageId, event);
    }
  }

  // Always respond with 200 OK to acknowledge receipt
  return new NextResponse("EVENT_RECEIVED", { status: 200 });
}

/**
 * Handle individual messenger events
 * This is where you'd integrate with your message processing pipeline
 */
async function handleMessengerEvent(
  pageId: string,
  event: MessengerEvent
): Promise<void> {
  const senderId = event.sender.id;
  const timestamp = event.timestamp;

  console.log(
    `[Facebook] Event from sender ${senderId} to page ${pageId} at ${new Date(timestamp).toISOString()}`
  );

  // Ignore echo messages (our own outbound messages) to avoid infinite loops.
  // Sender may also be the page ID for echo messages.
  if (event.message?.is_echo || senderId === pageId) {
    console.log(`[Facebook] Skipping echo message from page ${pageId}`);
    return;
  }

  // Handle different event types
  if (event.message) {
    await handleMessage(pageId, senderId, event.message, timestamp);
  } else if (event.postback) {
    await handlePostback(pageId, senderId, event.postback, timestamp);
  } else if (event.reaction) {
    console.log(
      `[Facebook] Reaction ${event.reaction.action}: ${event.reaction.emoji} on message ${event.reaction.mid}`
    );
  } else if (event.read) {
    console.log(
      `[Facebook] Messages read up to ${new Date(event.read.watermark).toISOString()}`
    );
  } else if (event.delivery) {
    console.log(
      `[Facebook] Messages delivered: ${event.delivery.mids?.join(", ") || "unknown"}`
    );
  } else {
    console.log(`[Facebook] Unknown event type:`, JSON.stringify(event));
  }
}

/**
 * Handle incoming text messages
 */
async function handleMessage(
  pageId: string,
  senderId: string,
  message: NonNullable<MessengerEvent["message"]>,
  timestamp: number
): Promise<void> {
  const messageId = message.mid;
  const messageText = message.text || "";
  const attachments = message.attachments || [];

  console.log(
    `[Facebook] Message ${messageId} from ${senderId}: "${messageText.substring(0, 50)}..."`
  );

  // Find the restaurant by Facebook page ID
  const { data: restaurant, error: restaurantError } = await getSupabaseAdmin()
    .from("restaurants")
    .select("*")
    .eq("facebook_page_id", pageId)
    .single();

  if (restaurantError || !restaurant) {
    console.error(`No restaurant found for Facebook page: ${pageId}`);
    return;
  }

  // Check if services are active (subscription + grace period check)
  if (!isServiceActive(restaurant)) {
    console.log(
      `Service suspended for restaurant ${restaurant.id} - ignoring Facebook message`
    );
    return;
  }

  // Get or create contact by Facebook PSID
  const contact = await getOrCreateFacebookContact(
    restaurant.id,
    senderId,
    pageId,
    restaurant.facebook_page_access_token
  );

  if (!contact) {
    console.error("Failed to get or create contact for Facebook user");
    return;
  }

  // Check if contact opted out
  if (contact.opted_out) {
    console.log(`Contact ${senderId} has opted out, ignoring message`);
    return;
  }

  // Create idempotency key to prevent duplicate processing
  const idempotencyKey = `facebook_${messageId}`;

  // Check for duplicate
  const { data: existingEvent } = await getSupabaseAdmin()
    .from("events")
    .select("id")
    .eq("idempotency_key", idempotencyKey)
    .single();

  if (existingEvent) {
    console.log(`Duplicate Facebook message ${messageId}, skipping`);
    return;
  }

  // Get or create conversation
  const conversation = await getOrCreateConversation(
    restaurant.id,
    contact.id,
    "facebook",
    "inbound_facebook"
  );

  if (!conversation) {
    console.error("Failed to get or create conversation");
    return;
  }

  // Build message payload with Facebook-specific format
  const payload = {
    sender_id: senderId,
    recipient_id: pageId,
    message_id: messageId,
    text: messageText,
    attachments: attachments.map((att) => ({
      type: att.type,
      url: att.payload?.url,
      sticker_id: att.payload?.sticker_id,
    })),
    quick_reply: message.quick_reply?.payload,
    timestamp,
    channel: "facebook",
  };

  // Log the inbound message event
  const { error: eventError } = await getSupabaseAdmin().from("events").insert({
    restaurant_id: restaurant.id,
    conversation_id: conversation.id,
    contact_id: contact.id,
    type: "inbound_facebook",
    payload,
    idempotency_key: idempotencyKey,
  });

  if (eventError) {
    console.error("Failed to log Facebook message event:", eventError);
    return;
  }

  console.log(
    `Facebook message logged for restaurant ${restaurant.id}, conversation ${conversation.id}`
  );

  // Forward to Express backend for state machine processing
  // This triggers automated responses through the state machine
  const apiBaseUrl = getBackendApiBaseUrl();
  const internalApiKey = process.env.INTERNAL_API_KEY;

  try {
    const response = await fetch(`${apiBaseUrl}/facebook/process-message`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(internalApiKey && { "X-Internal-API-Key": internalApiKey }),
      },
      body: JSON.stringify({
        restaurantId: restaurant.id,
        contactId: contact.id,
        conversationId: conversation.id,
        facebookPsid: senderId,
        message: messageText,
        messageId,
      }),
    });

    if (!response.ok) {
      console.error(
        `Failed to forward Facebook message to state machine: ${response.status}`
      );
    } else {
      console.log(
        `Facebook message forwarded to state machine for processing`
      );
    }
  } catch (forwardError) {
    Sentry.captureException(forwardError);
    console.error("Error forwarding Facebook message to state machine:", forwardError);
    // Don't throw - the message was already logged, just missed the auto-reply
  }
}

/**
 * Handle postback events (button clicks, etc.)
 */
async function handlePostback(
  pageId: string,
  senderId: string,
  postback: NonNullable<MessengerEvent["postback"]>,
  timestamp: number
): Promise<void> {
  console.log(
    `[Facebook] Postback from ${senderId}: title="${postback.title}", payload="${postback.payload}"`
  );

  // Find the restaurant by Facebook page ID
  const { data: restaurant, error: restaurantError } = await getSupabaseAdmin()
    .from("restaurants")
    .select("*")
    .eq("facebook_page_id", pageId)
    .single();

  if (restaurantError || !restaurant) {
    console.error(`No restaurant found for Facebook page: ${pageId}`);
    return;
  }

  // Check if services are active
  if (!isServiceActive(restaurant)) {
    console.log(
      `Service suspended for restaurant ${restaurant.id} - ignoring Facebook postback`
    );
    return;
  }

  // Get or create contact by Facebook PSID
  const contact = await getOrCreateFacebookContact(
    restaurant.id,
    senderId,
    pageId,
    restaurant.facebook_page_access_token
  );

  if (!contact) {
    console.error("Failed to get or create contact for Facebook user");
    return;
  }

  // Create idempotency key for the postback
  const idempotencyKey = `facebook_postback_${senderId}_${timestamp}`;

  // Check for duplicate
  const { data: existingEvent } = await getSupabaseAdmin()
    .from("events")
    .select("id")
    .eq("idempotency_key", idempotencyKey)
    .single();

  if (existingEvent) {
    console.log(`Duplicate Facebook postback, skipping`);
    return;
  }

  // Get or create conversation
  const conversation = await getOrCreateConversation(
    restaurant.id,
    contact.id,
    "facebook",
    "inbound_facebook"
  );

  if (!conversation) {
    console.error("Failed to get or create conversation");
    return;
  }

  // Build postback payload
  const payload = {
    sender_id: senderId,
    recipient_id: pageId,
    title: postback.title,
    postback_payload: postback.payload,
    timestamp,
    channel: "facebook",
    event_type: "postback",
  };

  // Log the postback event
  const { error: eventError } = await getSupabaseAdmin().from("events").insert({
    restaurant_id: restaurant.id,
    conversation_id: conversation.id,
    contact_id: contact.id,
    type: "inbound_facebook",
    payload,
    idempotency_key: idempotencyKey,
  });

  if (eventError) {
    console.error("Failed to log Facebook postback event:", eventError);
    return;
  }

  console.log(
    `Facebook postback logged for restaurant ${restaurant.id}, conversation ${conversation.id}`
  );

  // Handle specific postback payloads
  // GET_STARTED is treated as a greeting, so we forward "Hi" to trigger greeting flow
  const messageToForward =
    postback.payload === "GET_STARTED" ? "Hi" : postback.payload;

  // Forward to Express backend for state machine processing
  const apiBaseUrl = getBackendApiBaseUrl();
  const internalApiKey = process.env.INTERNAL_API_KEY;

  try {
    const response = await fetch(`${apiBaseUrl}/facebook/process-message`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(internalApiKey && { "X-Internal-API-Key": internalApiKey }),
      },
      body: JSON.stringify({
        restaurantId: restaurant.id,
        contactId: contact.id,
        conversationId: conversation.id,
        facebookPsid: senderId,
        message: messageToForward,
        messageId: idempotencyKey, // Use idempotency key as message ID for postbacks
      }),
    });

    if (!response.ok) {
      console.error(
        `Failed to forward Facebook postback to state machine: ${response.status}`
      );
    } else {
      console.log(`Facebook postback forwarded to state machine for processing`);
    }
  } catch (forwardError) {
    Sentry.captureException(forwardError);
    console.error("Error forwarding Facebook postback to state machine:", forwardError);
  }
}

/**
 * Get or create a contact for a Facebook user.
 */
async function getOrCreateFacebookContact(
  restaurantId: string,
  facebookPsid: string,
  _pageId: string,
  pageAccessToken?: string | null
): Promise<{ id: string; opted_out: boolean } | null> {
  const supabase = getSupabaseAdmin();

  // First, try to find existing contact by Facebook PSID
  const { data: existingContact } = await supabase
    .from("contacts")
    .select("id, opted_out, name")
    .eq("restaurant_id", restaurantId)
    .eq("facebook_user_id", facebookPsid)
    .single();

  if (existingContact) {
    if (pageAccessToken) {
      const profile = await fetchFacebookUserProfile(facebookPsid, pageAccessToken);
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

  // Try to fetch the user's profile from Facebook Graph API
  let userName: string | null = null;
  let profilePicUrl: string | null = null;
  if (pageAccessToken) {
    const profile = await fetchFacebookUserProfile(facebookPsid, pageAccessToken);
    userName = profile.name;
    profilePicUrl = profile.profilePicUrl;
  }

  // Create new contact for Facebook user
  // Note: Facebook users don't have phone numbers, so we use a placeholder
  // The facebook_user_id (PSID) is the unique identifier
  const { data: newContact, error } = await supabase
    .from("contacts")
    .insert({
      restaurant_id: restaurantId,
      phone_e164: `facebook:${facebookPsid}`, // Placeholder format for Facebook contacts
      facebook_user_id: facebookPsid,
      name: userName,
      profile_picture_url: profilePicUrl,
      opted_out: false,
    })
    .select("id, opted_out")
    .single();

  if (error) {
    console.error("Failed to create Facebook contact:", error);
    return null;
  }

  return newContact;
}

/**
 * Fetch a Facebook user's profile (name + profile pic) from the Graph API.
 */
async function fetchFacebookUserProfile(
  psid: string,
  pageAccessToken: string
): Promise<{ name: string | null; profilePicUrl: string | null }> {
  try {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${psid}?fields=name,profile_pic&access_token=${pageAccessToken}`
    );

    if (!response.ok) {
      console.warn(`Failed to fetch Facebook user profile for ${psid}: ${response.status}`);
      return { name: null, profilePicUrl: null };
    }

    const data = await response.json();
    return {
      name: data.name || null,
      profilePicUrl: data.profile_pic || null,
    };
  } catch (error) {
    console.warn("Error fetching Facebook user profile:", error);
    return { name: null, profilePicUrl: null };
  }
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
