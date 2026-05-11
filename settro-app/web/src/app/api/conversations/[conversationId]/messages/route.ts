import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

/**
 * GET /api/conversations/[conversationId]/messages
 * Fetches messages for a conversation (uses server auth via cookies)
 */
async function handler(
  request: NextRequest,
  { params }: { params: Promise<{ conversationId: string }> }
) {
  try {
    const { conversationId } = await params;
    const supabase = await createClient();

    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Get user's restaurant to verify access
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

    // Verify the conversation belongs to the user's restaurant
    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("id, restaurant_id")
      .eq("id", conversationId)
      .single();

    if (convError || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    if (conversation.restaurant_id !== userRestaurant.restaurant_id) {
      return NextResponse.json(
        { error: "Access denied to this conversation" },
        { status: 403 }
      );
    }

    // Fetch messages (including SMS, Facebook, and Instagram channels)
    const { data: messages, error: messagesError } = await supabase
      .from("events")
      .select("*")
      .eq("conversation_id", conversationId)
      .in("type", [
        "inbound_sms",
        "outbound_sms",
        "inbound_facebook",
        "outbound_facebook",
        "inbound_instagram",
        "outbound_instagram",
        "dial_result",
        "link_click",
      ])
      .order("created_at", { ascending: true });

    if (messagesError) {
      console.error("[API] Error fetching messages:", messagesError);
      return NextResponse.json(
        { error: "Failed to fetch messages" },
        { status: 500 }
      );
    }

    return NextResponse.json({ messages: messages || [] });
  } catch (error) {
    Sentry.captureException(error);
    console.error("[API] Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// Export with rate limiting applied (authenticated endpoints - 100 req/min)
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ conversationId: string }> }
) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.authenticated);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handler(request, context);
}
