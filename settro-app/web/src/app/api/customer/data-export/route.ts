import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

interface ExportData {
  exportDate: string;
  profile: ProfileData | null;
  conversations: ConversationExport[];
  orders: OrderExport[];
  feedback: FeedbackExport[];
  contactSubmissions: ContactSubmissionExport[];
}

interface ProfileData {
  id: string;
  name: string | null;
  phone: string;
  createdAt: string;
  updatedAt: string;
  orderCount: number;
  lastOrderType: string | null;
  savedDeliveryAddress: string | null;
  savedDeliveryInstructions: string | null;
  optedOut: boolean;
}

interface ConversationExport {
  id: string;
  channel: string;
  state: string;
  createdAt: string;
  updatedAt: string;
  detectedLanguage: string | null;
  messages: MessageExport[];
}

interface MessageExport {
  id: string;
  type: string;
  content: string | null;
  createdAt: string;
}

interface OrderExport {
  id: string;
  status: string | null;
  customerName: string | null;
  orderText: string | null;
  totalCents: number | null;
  fulfillmentType: string | null;
  deliveryAddress: string | null;
  deliveryInstructions: string | null;
  estimatedPickupTime: string | null;
  createdAt: string;
  completedAt: string | null;
  items: OrderItemExport[];
}

interface OrderItemExport {
  itemName: string;
  itemDescription: string | null;
  quantity: number;
  unitPriceCents: number | null;
  totalPriceCents: number | null;
  modifiers: unknown;
}

interface FeedbackExport {
  orderId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

interface ContactSubmissionExport {
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  smsConsent: boolean;
  marketingConsent: boolean;
  consentVersion: string | null;
  consentSource: string | null;
  smsConsentText: string | null;
  marketingConsentText: string | null;
  privacyPolicyUrl: string | null;
  termsUrl: string | null;
  consentCapturedAt: string | null;
  createdAt: string;
}

/**
 * GET /api/customer/data-export
 * GDPR data export - allows customers to download all their data
 * Requires authentication via session cookies
 */
async function handler(request: NextRequest) {
  try {
    const supabase = await createClient();

    // Verify user is authenticated
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get user's restaurant
    const { data: userRestaurant, error: restaurantError } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    if (restaurantError || !userRestaurant) {
      return NextResponse.json(
        { error: "No restaurant access" },
        { status: 403 }
      );
    }

    const restaurantId = userRestaurant.restaurant_id;

    // Get optional contact_id query param to export specific customer's data
    const { searchParams } = new URL(request.url);
    const contactId = searchParams.get("contact_id");

    if (!contactId) {
      return NextResponse.json(
        { error: "contact_id query parameter is required" },
        { status: 400 }
      );
    }

    // Verify the contact belongs to the restaurant
    const { data: contact, error: contactError } = await supabase
      .from("contacts")
      .select("*")
      .eq("id", contactId)
      .eq("restaurant_id", restaurantId)
      .single();

    if (contactError || !contact) {
      return NextResponse.json(
        { error: "Contact not found or access denied" },
        { status: 404 }
      );
    }

    // Gather all customer data in parallel
    const [
      conversationsResult,
      ordersResult,
      feedbackResult,
      contactSubmissionsResult,
    ] = await Promise.all([
      // Get conversations with messages
      supabase
        .from("conversations")
        .select(
          `
          id,
          channel,
          state,
          created_at,
          updated_at,
          detected_language,
          events (
            id,
            type,
            payload,
            created_at
          )
        `
        )
        .eq("contact_id", contactId)
        .eq("restaurant_id", restaurantId)
        .order("created_at", { ascending: false }),

      // Get orders with items
      supabase
        .from("orders")
        .select(
          `
          id,
          status,
          customer_name,
          order_text,
          total_cents,
          fulfillment_type,
          delivery_address,
          delivery_instructions,
          estimated_pickup_time,
          created_at,
          completed_at,
          order_items (
            item_name,
            item_description,
            quantity,
            unit_price_cents,
            total_price_cents,
            modifiers
          )
        `
        )
        .eq("contact_id", contactId)
        .eq("restaurant_id", restaurantId)
        .order("created_at", { ascending: false }),

      // Get feedback
      supabase
        .from("order_feedback")
        .select("order_id, rating, comment, created_at")
        .eq("contact_id", contactId)
        .eq("restaurant_id", restaurantId)
        .order("created_at", { ascending: false }),

      // Get contact submissions (matched by phone)
      supabase
        .from("contact_submissions")
        .select(
          "first_name, last_name, phone, email, sms_consent, marketing_consent, consent_version, consent_source, sms_consent_text, marketing_consent_text, privacy_policy_url, terms_url, consent_captured_at, created_at"
        )
        .eq("restaurant_id", restaurantId)
        .eq("phone", contact.phone_e164),
    ]);

    // Process conversations data
    const conversations: ConversationExport[] = (
      conversationsResult.data || []
    ).map((conv) => ({
      id: conv.id,
      channel: conv.channel || "sms",
      state: conv.state,
      createdAt: conv.created_at,
      updatedAt: conv.updated_at,
      detectedLanguage: conv.detected_language,
      messages: (conv.events || [])
        .filter((e) =>
          [
            "inbound_sms",
            "outbound_sms",
            "inbound_instagram",
            "outbound_instagram",
            "inbound_facebook",
            "outbound_facebook",
            "inbound_google_business",
            "outbound_google_business",
          ].includes(e.type)
        )
        .map((e) => ({
          id: e.id,
          type: e.type,
          content: extractMessageContent(e.payload),
          createdAt: e.created_at,
        })),
    }));

    // Process orders data
    const orders: OrderExport[] = (ordersResult.data || []).map((order) => ({
      id: order.id,
      status: order.status,
      customerName: order.customer_name,
      orderText: order.order_text,
      totalCents: order.total_cents,
      fulfillmentType: order.fulfillment_type,
      deliveryAddress: order.delivery_address,
      deliveryInstructions: order.delivery_instructions,
      estimatedPickupTime: order.estimated_pickup_time,
      createdAt: order.created_at,
      completedAt: order.completed_at,
      items: (order.order_items || []).map((item) => ({
        itemName: item.item_name,
        itemDescription: item.item_description,
        quantity: item.quantity,
        unitPriceCents: item.unit_price_cents,
        totalPriceCents: item.total_price_cents,
        modifiers: item.modifiers,
      })),
    }));

    // Process feedback data
    const feedback: FeedbackExport[] = (feedbackResult.data || []).map((fb) => ({
      orderId: fb.order_id,
      rating: fb.rating,
      comment: fb.comment,
      createdAt: fb.created_at,
    }));

    // Process contact submissions
    const contactSubmissions: ContactSubmissionExport[] = (
      contactSubmissionsResult.data || []
    ).map((sub) => ({
      firstName: sub.first_name,
      lastName: sub.last_name,
      phone: sub.phone,
      email: sub.email,
      smsConsent: sub.sms_consent || false,
      marketingConsent: sub.marketing_consent || false,
      consentVersion: sub.consent_version || null,
      consentSource: sub.consent_source || null,
      smsConsentText: sub.sms_consent_text || null,
      marketingConsentText: sub.marketing_consent_text || null,
      privacyPolicyUrl: sub.privacy_policy_url || null,
      termsUrl: sub.terms_url || null,
      consentCapturedAt: sub.consent_captured_at || null,
      createdAt: sub.created_at,
    }));

    // Build profile data
    const profile: ProfileData = {
      id: contact.id,
      name: contact.name,
      phone: contact.phone_e164,
      createdAt: contact.created_at,
      updatedAt: contact.updated_at,
      orderCount: contact.order_counter,
      lastOrderType: contact.last_order_type,
      savedDeliveryAddress: contact.saved_delivery_address,
      savedDeliveryInstructions: contact.saved_delivery_instructions,
      optedOut: contact.opted_out,
    };

    // Build export data
    const exportData: ExportData = {
      exportDate: new Date().toISOString(),
      profile,
      conversations,
      orders,
      feedback,
      contactSubmissions,
    };

    // Return as downloadable JSON file
    const filename = `customer-data-export-${contactId}-${Date.now()}.json`;

    return new NextResponse(JSON.stringify(exportData, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("[API] GDPR data export error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * Extract message content from event payload
 */
function extractMessageContent(
  payload: Record<string, unknown> | null
): string | null {
  if (!payload) return null;

  // Handle SMS messages
  if (typeof payload.Body === "string") return payload.Body;
  if (typeof payload.body === "string") return payload.body;

  // Handle social media messages
  if (typeof payload.message === "string") return payload.message;
  if (typeof payload.text === "string") return payload.text;
  if (typeof payload.content === "string") return payload.content;

  return null;
}

// Export with rate limiting (authenticated endpoints - 100 req/min)
export async function GET(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(
    request,
    rateLimitConfigs.authenticated
  );
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handler(request);
}
