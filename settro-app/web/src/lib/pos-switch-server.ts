import { SquareClient, SquareEnvironment } from "square";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  type SupportedPosProvider,
  POS_PROVIDER_CONFIG_KEYS,
  removeProviderConfigKeys,
} from "@/lib/pos-types";
import { formatPosSwitchBlockerReason } from "@/lib/pos-switch";

const ACTIVE_ORDER_STATUSES = ["processing", "cart_ready", "payment_pending", "placing"];
const ACTIVE_CONVERSATION_STATES = [
  "PROCESSING_ORDER",
  "WAITING_CART_CONFIRM",
  "WAITING_MODIFICATION",
  "WAITING_PAYMENT",
  "PLACING_ORDER",
];

export class PosSwitchSchemaNotReadyError extends Error {
  constructor(message?: string) {
    super(
      message ||
        "POS switching is not enabled in this environment yet. Apply the database migration before retrying."
    );
    this.name = "PosSwitchSchemaNotReadyError";
  }
}

function isMissingRelationErrorMessage(message: string) {
  return (
    /restaurant_pos_switches/i.test(message) &&
    (/does not exist/i.test(message) ||
      /schema cache/i.test(message) ||
      /could not find the table/i.test(message))
  );
}

function toErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  if ("message" in error && typeof error.message === "string") {
    return error.message;
  }
  if ("details" in error && typeof error.details === "string") {
    return error.details;
  }
  return "";
}

export async function getOwnedRestaurantForUser(userId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_restaurants")
    .select("restaurant_id, role")
    .eq("user_id", userId)
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function getOwnedRestaurantMembership(
  userId: string,
  restaurantId: string
) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_restaurants")
    .select("restaurant_id, role")
    .eq("user_id", userId)
    .eq("restaurant_id", restaurantId)
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function getRestaurantMembership(
  userId: string,
  restaurantId: string
) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_restaurants")
    .select("restaurant_id, role")
    .eq("user_id", userId)
    .eq("restaurant_id", restaurantId)
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function assertPosSwitchSchemaReady() {
  const admin = createAdminClient();
  const { error } = await admin
    .from("restaurant_pos_switches")
    .select("id", { head: true, count: "exact" })
    .limit(1);

  if (!error) return;

  const message = `${toErrorMessage(error)} ${typeof (error as { details?: unknown }).details === "string" ? (error as { details: string }).details : ""}`.trim();
  if (isMissingRelationErrorMessage(message)) {
    throw new PosSwitchSchemaNotReadyError();
  }

  throw error;
}

export async function getPosSwitchBlockers(
  restaurantId: string,
  targetProvider: SupportedPosProvider,
  excludeSwitchId?: string | null
) {
  const admin = createAdminClient();
  await assertPosSwitchSchemaReady();

  const { data: restaurant, error: restaurantError } = await admin
    .from("restaurants")
    .select("ordering_site_type")
    .eq("id", restaurantId)
    .maybeSingle();

  if (restaurantError) throw restaurantError;

  const currentProvider =
    typeof restaurant?.ordering_site_type === "string"
      ? (restaurant.ordering_site_type as SupportedPosProvider)
      : null;

  const rawReasons: string[] = [];

  if (!currentProvider) {
    rawReasons.push("restaurant_not_found");
  } else {
    if (currentProvider !== "square" && currentProvider !== "clover") {
      rawReasons.push("unsupported_current_provider");
    }

    if (currentProvider === targetProvider) {
      rawReasons.push("same_provider");
    }
  }

  const { count: activeOrdersCount, error: activeOrdersError } = await admin
    .from("orders")
    .select("id", { head: true, count: "exact" })
    .eq("restaurant_id", restaurantId)
    .in("status", ACTIVE_ORDER_STATUSES);

  if (activeOrdersError) throw activeOrdersError;
  if ((activeOrdersCount || 0) > 0) {
    rawReasons.push("active_orders");
  }

  const { count: activeConversationsCount, error: activeConversationsError } = await admin
    .from("conversations")
    .select("id", { head: true, count: "exact" })
    .eq("restaurant_id", restaurantId)
    .in("state", ACTIVE_CONVERSATION_STATES);

  if (activeConversationsError) throw activeConversationsError;
  if ((activeConversationsCount || 0) > 0) {
    rawReasons.push("active_conversations");
  }

  const posTypesToCheck = [currentProvider, targetProvider].filter(
    (value): value is SupportedPosProvider => value === "square" || value === "clover"
  );

  if (posTypesToCheck.length > 0) {
    const { count: menuSyncCount, error: menuSyncError } = await admin
      .from("restaurant_menu_cache")
      .select("id", { head: true, count: "exact" })
      .eq("restaurant_id", restaurantId)
      .eq("scrape_status", "in_progress")
      .in("pos_type", posTypesToCheck);

    if (menuSyncError) throw menuSyncError;
    if ((menuSyncCount || 0) > 0) {
      rawReasons.push("menu_sync_in_progress");
    }
  }

  let switchQuery = admin
    .from("restaurant_pos_switches")
    .select("id", { head: true, count: "exact" })
    .eq("restaurant_id", restaurantId)
    .in("status", ["awaiting_auth", "syncing_target_menu"]);

  if (excludeSwitchId) {
    switchQuery = switchQuery.neq("id", excludeSwitchId);
  }

  const { count: activeSwitchCount, error: activeSwitchError } = await switchQuery;
  if (activeSwitchError) throw activeSwitchError;
  if ((activeSwitchCount || 0) > 0) {
    rawReasons.push("switch_in_progress");
  }

  return {
    blocked: rawReasons.length > 0,
    rawReasons,
    reasons: rawReasons.map(formatPosSwitchBlockerReason),
    currentProvider,
  };
}

export async function revokeSquareAuthorization(accessToken: string | null | undefined) {
  if (!accessToken) return;

  const clientId = process.env.SQUARE_APP_ID;
  if (!clientId) return;

  const env = String(process.env.SQUARE_ENVIRONMENT || "").toLowerCase().trim();
  const environment =
    env === "sandbox" ? SquareEnvironment.Sandbox : SquareEnvironment.Production;

  const client = new SquareClient({ environment });
  await client.oAuth.revokeToken({
    clientId,
    accessToken,
  });
}

export function clearStagedProviderConfig(
  config: Record<string, unknown> | null | undefined,
  provider: SupportedPosProvider
) {
  return removeProviderConfigKeys(config, provider);
}

export function getProviderConfigKeys(provider: SupportedPosProvider): string[] {
  return POS_PROVIDER_CONFIG_KEYS[provider];
}
