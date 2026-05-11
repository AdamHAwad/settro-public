import { createAdminClient } from "@/lib/supabase/admin";

export interface AuthorizedRestaurantMembership {
  restaurantId: string;
  role: string | null;
}

export async function getAuthorizedRestaurantMembershipForUser(
  userId: string,
  requestedRestaurantId?: string | null
): Promise<AuthorizedRestaurantMembership | null> {
  const admin = createAdminClient();
  const restaurantId = String(requestedRestaurantId || "").trim();

  let query = admin
    .from("user_restaurants")
    .select("restaurant_id, role")
    .eq("user_id", userId)
    .limit(1);

  if (restaurantId) {
    query = query.eq("restaurant_id", restaurantId);
  }

  const { data, error } = await query.maybeSingle();
  if (error) {
    throw error;
  }

  if (!data?.restaurant_id) {
    return null;
  }

  return {
    restaurantId: data.restaurant_id,
    role: typeof data.role === "string" ? data.role : null,
  };
}
