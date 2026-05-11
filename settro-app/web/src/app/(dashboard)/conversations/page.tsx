import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ConversationsList } from "@/components/ConversationsList";

export default async function ConversationsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Get user's restaurant
  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id")
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/onboarding");
  }

  // Get conversations with contacts
  const { data: rawConversations } = await supabase
    .from("conversations")
    .select(
      `
      id,
      state,
      last_trigger_source,
      channel,
      created_at,
      updated_at,
      contacts(id, name, phone_e164, facebook_user_id, instagram_user_id, profile_picture_url)
    `
    )
    .eq("restaurant_id", userRestaurant.restaurant_id)
    .order("updated_at", { ascending: false })
    .limit(50);

  // Transform data - Supabase returns contacts as array, we need single object
  const conversations = (rawConversations || []).map((conv) => ({
    ...conv,
    contacts: Array.isArray(conv.contacts) ? conv.contacts[0] || null : conv.contacts,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="heading-1">Conversations</h1>
        <p className="text-sm text-text-secondary mt-1">
          View and manage customer conversations
        </p>
      </div>

      <ConversationsList
        conversations={conversations}
        restaurantId={userRestaurant.restaurant_id}
      />
    </div>
  );
}
