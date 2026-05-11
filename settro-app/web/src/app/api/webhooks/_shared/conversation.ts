import { getSupabaseAdmin } from "./supabase-admin";

export async function getOrCreateConversation(
  restaurantId: string,
  contactId: string,
  channel: "sms" | "instagram" | "facebook",
  triggerSource: "inbound_facebook" | "inbound_instagram"
): Promise<{ id: string } | null> {
  const supabase = getSupabaseAdmin();

  // If there's a pending post-order feedback request for this contact, reuse the original
  // order conversation (even if it's IDLE) so the rating + review flow stays in a single thread.
  try {
    const { data: pendingFeedback } = await supabase
      .from("feedback_requests")
      .select("order_id, sent_at, feedback_received_at")
      .eq("restaurant_id", restaurantId)
      .eq("contact_id", contactId)
      .not("sent_at", "is", null)
      .is("feedback_received_at", null)
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pendingFeedback?.order_id) {
      const { data: order } = await supabase
        .from("orders")
        .select("conversation_id")
        .eq("id", pendingFeedback.order_id)
        .maybeSingle();

      if (order?.conversation_id) {
        const { data: conv } = await supabase
          .from("conversations")
          .select("id, channel")
          .eq("id", order.conversation_id)
          .maybeSingle();

        if (conv?.id && conv.channel === channel) {
          await supabase
            .from("conversations")
            .update({
              updated_at: new Date().toISOString(),
              last_trigger_source: triggerSource,
            })
            .eq("id", conv.id);

          return { id: conv.id };
        }
      }
    }
  } catch (err) {
    console.warn("[Webhooks] Pending feedback conversation lookup failed:", err);
  }

  const { data: existingConversation, error: existingConversationError } = await supabase
    .from("conversations")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .eq("contact_id", contactId)
    .eq("channel", channel)
    .neq("state", "IDLE")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingConversationError) {
    console.error("Failed to lookup existing conversation:", existingConversationError);
  }

  if (existingConversation) {
    await supabase
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", existingConversation.id);

    return existingConversation;
  }

  const { data: newConversation, error } = await supabase
    .from("conversations")
    .insert({
      restaurant_id: restaurantId,
      contact_id: contactId,
      channel,
      state: "IDLE",
      last_trigger_source: triggerSource,
    })
    .select("id")
    .single();

  if (error) {
    console.error("Failed to create conversation:", error);
    return null;
  }

  return newConversation;
}

export function isServiceActive(restaurant: {
  subscription_status?: string;
  service_suspended_at?: string | null;
}): boolean {
  const status = restaurant.subscription_status;
  const activeStatuses = ["pending", "trial", "active", "grace_period"];

  if (!activeStatuses.includes(status || "")) {
    return false;
  }

  if (status === "grace_period" && restaurant.service_suspended_at) {
    return false;
  }

  return true;
}
