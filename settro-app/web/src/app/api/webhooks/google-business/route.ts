/**
 * Google Business Messages Webhook Route
 *
 * Handles Google Business Messages API webhooks for customers ordering
 * directly from Google Search/Maps.
 *
 * Two endpoints:
 * - GET: Webhook verification (not used by Google, but included for consistency)
 * - POST: Receive incoming messages from Google Business Messages
 *
 * @see https://developers.google.com/business-communications/business-messages/guides/concepts/webhook
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

// Types for Google Business Messages webhook payloads
interface GoogleBusinessSender {
  // The unique ID of the user sending the message
  name: string;
}

interface GoogleBusinessContext {
  // Entry point information (e.g., "ENTRY_POINT_UNSPECIFIED", "PLACESHEET", "MAPS")
  entryPoint?: string;
  // Place ID if message originated from a specific location
  placeId?: string;
  // User's locale
  userInfo?: {
    displayName?: string;
    userDeviceLocale?: string;
  };
}

interface GoogleBusinessMessage {
  // Unique message identifier
  messageId: string;
  // Message text content
  text?: string;
  // Rich card content (if any)
  richCard?: {
    standaloneCard?: {
      cardContent?: {
        title?: string;
        description?: string;
        media?: {
          height?: string;
          contentInfo?: {
            fileUrl?: string;
            thumbnailUrl?: string;
          };
        };
      };
    };
  };
  // Suggested reply selections
  suggestionResponse?: {
    text?: string;
    postbackData?: string;
  };
}

interface GoogleBusinessWebhookPayload {
  // Agent identifier (format: "brands/{brand_id}/agents/{agent_id}")
  agent: string;
  // Conversation identifier
  conversationId: string;
  // Custom agent ID (the Google Business agent ID we store)
  customAgentId?: string;
  // Request ID for deduplication
  requestId: string;
  // Message details
  message?: GoogleBusinessMessage;
  // Sender information
  sender?: GoogleBusinessSender;
  // Context about the conversation entry point
  context?: GoogleBusinessContext;
  // Event type for non-message events
  userStatus?: {
    isTyping?: boolean;
    createTime?: string;
  };
  // Receipts for message delivery/read
  receipts?: {
    receiptType?: "DELIVERED" | "READ";
    messageId?: string;
    createTime?: string;
  };
  // Timestamp
  sendTime?: string;
}

// Pub/Sub wrapper format (Google sends messages via Cloud Pub/Sub)
interface PubSubMessage {
  message: {
    data: string; // Base64 encoded GoogleBusinessWebhookPayload
    messageId: string;
    publishTime: string;
  };
  subscription: string;
}

// Lazy initialization for Supabase admin client
let supabaseAdminInstance: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient {
  if (!supabaseAdminInstance) {
    supabaseAdminInstance = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return supabaseAdminInstance;
}

/**
 * Verify the Google Business Messages webhook signature.
 * Google uses SHA512 HMAC with the client token as the key.
 */
function verifySignature(
  messageData: string,
  signature: string | null,
  clientToken: string
): boolean {
  if (!signature) {
    console.warn("No X-Goog-Signature header found");
    return false;
  }

  try {
    // Create HMAC with SHA512 using client token as key
    const hmac = crypto.createHmac("sha512", clientToken);
    // Update with the base64-decoded message data
    const messageBuffer = Buffer.from(messageData, "base64");
    hmac.update(messageBuffer);
    // Get base64-encoded hash
    const expectedSignature = hmac.digest("base64");

    // Use timing-safe comparison to prevent timing attacks
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );
  } catch (error) {
    console.error("Signature verification error:", error);
    return false;
  }
}

/**
 * GET /api/webhooks/google-business
 *
 * Webhook verification endpoint.
 * Google Business Messages uses a different verification method than Facebook/Instagram.
 * This endpoint is included for consistency and potential future use.
 */
async function handleGET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const clientToken = searchParams.get("clientToken");
  const secret = searchParams.get("secret");

  const configuredToken = process.env.GOOGLE_BUSINESS_CLIENT_TOKEN;

  if (!configuredToken) {
    console.error("GOOGLE_BUSINESS_CLIENT_TOKEN is not configured");
    return NextResponse.json(
      { error: "Webhook not configured" },
      { status: 500 }
    );
  }

  // Google verification: if clientToken matches, return the secret
  if (clientToken && clientToken === configuredToken && secret) {
    console.log("Google Business Messages webhook verified successfully");
    return new NextResponse(secret, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  console.error("Google Business Messages webhook verification failed");
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * POST /api/webhooks/google-business
 *
 * Receives incoming Google Business Messages.
 * Messages are delivered via Cloud Pub/Sub push subscription.
 */
async function handlePOST(request: NextRequest) {
  const clientToken = process.env.GOOGLE_BUSINESS_CLIENT_TOKEN;

  if (!clientToken) {
    console.error("GOOGLE_BUSINESS_CLIENT_TOKEN is not configured");
    return NextResponse.json(
      { error: "Server configuration error" },
      { status: 500 }
    );
  }

  // Get raw body for signature verification
  const rawBody = await request.text();
  let pubSubMessage: PubSubMessage;

  try {
    pubSubMessage = JSON.parse(rawBody);
  } catch {
    console.error("Failed to parse Google Business Messages webhook payload");
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Extract the base64-encoded message data
  const messageData = pubSubMessage.message?.data;

  if (!messageData) {
    console.error("No message data in webhook payload");
    return NextResponse.json({ error: "Missing message data" }, { status: 400 });
  }

  // Verify signature if present (optional but recommended)
  const signature = request.headers.get("x-goog-signature");
  if (signature) {
    if (!verifySignature(messageData, signature, clientToken)) {
      console.error("Google Business Messages signature verification failed");
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  } else {
    console.warn(
      "No X-Goog-Signature header - skipping signature verification"
    );
  }

  // Decode the message payload
  let payload: GoogleBusinessWebhookPayload;
  try {
    const decodedData = Buffer.from(messageData, "base64").toString("utf-8");
    payload = JSON.parse(decodedData);
  } catch (error) {
    console.error("Failed to decode message payload:", error);
    return NextResponse.json(
      { error: "Invalid message payload" },
      { status: 400 }
    );
  }

  // Return 200 immediately to acknowledge receipt
  // Process the message asynchronously
  const response = NextResponse.json({ received: true });

  // Process message asynchronously (don't await)
  processGoogleBusinessMessage(payload, pubSubMessage.message.messageId).catch(
    (error) => {
      Sentry.captureException(error);
      console.error("Error processing Google Business Message:", error);
    }
  );

  return response;
}

/**
 * Process a Google Business Message asynchronously.
 */
async function processGoogleBusinessMessage(
  payload: GoogleBusinessWebhookPayload,
  pubSubMessageId: string
): Promise<void> {
  // Skip non-message events (typing indicators, receipts)
  if (payload.userStatus) {
    console.log(
      `[Google Business] User status event: isTyping=${payload.userStatus.isTyping}`
    );
    return;
  }

  if (payload.receipts) {
    console.log(
      `[Google Business] Receipt: ${payload.receipts.receiptType} for message ${payload.receipts.messageId}`
    );
    return;
  }

  // Must have a message
  if (!payload.message) {
    console.log("[Google Business] No message in event, skipping");
    return;
  }

  // Extract agent ID from the agent path (format: "brands/{brand_id}/agents/{agent_id}")
  const agentIdMatch = payload.agent?.match(/agents\/([^/]+)/);
  const agentId = agentIdMatch ? agentIdMatch[1] : payload.customAgentId;

  if (!agentId) {
    console.error("[Google Business] Could not extract agent ID from payload");
    return;
  }

  const senderId = payload.sender?.name || payload.conversationId;
  const messageId = payload.message.messageId;
  const messageText =
    payload.message.text ||
    payload.message.suggestionResponse?.text ||
    "";

  console.log(
    `[Google Business] Message ${messageId} from ${senderId} to agent ${agentId}: "${messageText.substring(0, 50)}..."`
  );

  // Find the restaurant by Google Business agent ID
  const { data: restaurant, error: restaurantError } = await getSupabaseAdmin()
    .from("restaurants")
    .select("*")
    .eq("google_business_agent_id", agentId)
    .single();

  if (restaurantError || !restaurant) {
    console.error(
      `[Google Business] No restaurant found for agent ID: ${agentId}`
    );
    return;
  }

  // Check if services are active (subscription + grace period check)
  if (!isServiceActive(restaurant)) {
    console.log(
      `[Google Business] Service suspended for restaurant ${restaurant.id} - ignoring message`
    );
    return;
  }

  // Get or create contact by Google Business conversation ID
  const contact = await getOrCreateGoogleBusinessContact(
    restaurant.id,
    senderId,
    payload.context?.userInfo?.displayName
  );

  if (!contact) {
    console.error(
      "[Google Business] Failed to get or create contact for user"
    );
    return;
  }

  // Check if contact opted out
  if (contact.opted_out) {
    console.log(
      `[Google Business] Contact ${senderId} has opted out, ignoring message`
    );
    return;
  }

  // Create idempotency key to prevent duplicate processing
  const idempotencyKey = `google_business_${messageId}_${pubSubMessageId}`;

  // Check for duplicate
  const { data: existingEvent } = await getSupabaseAdmin()
    .from("events")
    .select("id")
    .eq("idempotency_key", idempotencyKey)
    .single();

  if (existingEvent) {
    console.log(`[Google Business] Duplicate message ${messageId}, skipping`);
    return;
  }

  // Get or create conversation
  const conversation = await getOrCreateConversation(
    restaurant.id,
    contact.id,
    "google_business"
  );

  if (!conversation) {
    console.error("[Google Business] Failed to get or create conversation");
    return;
  }

  // Build message payload with Google Business-specific format
  const eventPayload = {
    sender_id: senderId,
    recipient_id: agentId,
    message_id: messageId,
    conversation_id: payload.conversationId,
    text: messageText,
    suggestion_response: payload.message.suggestionResponse
      ? {
          text: payload.message.suggestionResponse.text,
          postback_data: payload.message.suggestionResponse.postbackData,
        }
      : undefined,
    rich_card: payload.message.richCard,
    context: payload.context
      ? {
          entry_point: payload.context.entryPoint,
          place_id: payload.context.placeId,
          display_name: payload.context.userInfo?.displayName,
          locale: payload.context.userInfo?.userDeviceLocale,
        }
      : undefined,
    timestamp: payload.sendTime,
    channel: "google_business",
  };

  // Log the inbound message event
  const { error: eventError } = await getSupabaseAdmin().from("events").insert({
    restaurant_id: restaurant.id,
    conversation_id: conversation.id,
    contact_id: contact.id,
    type: "inbound_google_business",
    payload: eventPayload,
    idempotency_key: idempotencyKey,
  });

  if (eventError) {
    console.error(
      "[Google Business] Failed to log message event:",
      eventError
    );
    return;
  }

  console.log(
    `[Google Business] Message logged for restaurant ${restaurant.id}, conversation ${conversation.id}`
  );

  // TODO: Integrate with state machine for automated responses
  // Future: stateMachine.handleInboundGoogleBusiness(restaurant, contact, messageText, idempotencyKey)
}

/**
 * Get or create a contact for a Google Business Messages user.
 */
async function getOrCreateGoogleBusinessContact(
  restaurantId: string,
  googleBusinessUserId: string,
  displayName?: string
): Promise<{ id: string; opted_out: boolean } | null> {
  const supabase = getSupabaseAdmin();

  // First, try to find existing contact by Google Business user ID
  const { data: existingContact } = await supabase
    .from("contacts")
    .select("id, opted_out")
    .eq("restaurant_id", restaurantId)
    .eq("google_business_user_id", googleBusinessUserId)
    .single();

  if (existingContact) {
    return existingContact;
  }

  // Create new contact for Google Business user
  // Note: Google Business users don't have phone numbers, so we use a placeholder
  // The google_business_user_id is the unique identifier
  const { data: newContact, error } = await supabase
    .from("contacts")
    .insert({
      restaurant_id: restaurantId,
      phone_e164: `google_business:${googleBusinessUserId}`, // Placeholder format
      google_business_user_id: googleBusinessUserId,
      name: displayName || null,
      opted_out: false,
    })
    .select("id, opted_out")
    .single();

  if (error) {
    console.error("[Google Business] Failed to create contact:", error);
    return null;
  }

  return newContact;
}

/**
 * Get or create a conversation for Google Business Messages.
 */
async function getOrCreateConversation(
  restaurantId: string,
  contactId: string,
  channel: "sms" | "instagram" | "facebook" | "google_business"
): Promise<{ id: string } | null> {
  const supabase = getSupabaseAdmin();

  // Look for existing active conversation with the same channel
  const { data: existingConversation } = await supabase
    .from("conversations")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .eq("contact_id", contactId)
    .eq("channel", channel)
    .neq("state", "IDLE")
    .order("updated_at", { ascending: false })
    .limit(1)
    .single();

  if (existingConversation) {
    // Update the conversation's updated_at timestamp
    await supabase
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", existingConversation.id);

    return existingConversation;
  }

  // Create new conversation
  const { data: newConversation, error } = await supabase
    .from("conversations")
    .insert({
      restaurant_id: restaurantId,
      contact_id: contactId,
      channel,
      state: "IDLE",
      last_trigger_source: "inbound_google_business",
    })
    .select("id")
    .single();

  if (error) {
    console.error("[Google Business] Failed to create conversation:", error);
    return null;
  }

  return newConversation;
}

/**
 * Check if restaurant services are active (subscription valid).
 * Mirrors the logic from utils/subscription.js
 */
function isServiceActive(restaurant: {
  subscription_status?: string;
  service_suspended_at?: string | null;
}): boolean {
  const status = restaurant.subscription_status;

  // Allow pending (new signups), trial, active, and grace_period
  const activeStatuses = ["pending", "trial", "active", "grace_period"];

  if (!activeStatuses.includes(status || "")) {
    return false;
  }

  // If in grace period, check if service has been suspended
  if (status === "grace_period" && restaurant.service_suspended_at) {
    return false;
  }

  return true;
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
