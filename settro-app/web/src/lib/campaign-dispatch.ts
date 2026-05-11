import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import type { CampaignChannel } from "@/lib/campaigns";

export interface RestaurantMessagingConfig {
  id: string;
  name: string;
  twilio_number: string | null;
  twilio_messaging_service_sid: string | null;
  twilio_number_status: string | null;
  a2p_status: string | null;
  facebook_page_id: string | null;
  facebook_page_access_token: string | null;
  instagram_account_id: string | null;
  instagram_access_token: string | null;
}

export interface CampaignChannelReadiness {
  channel: CampaignChannel;
  ready: boolean;
  blocks: string[];
}

export interface CampaignPreflightResult {
  ready: boolean;
  channelReadiness: CampaignChannelReadiness[];
  hardBlocks: Array<{
    code: string;
    message: string;
    channel?: CampaignChannel;
  }>;
}

export function buildCampaignPreflight(
  restaurant: RestaurantMessagingConfig,
  channels: CampaignChannel[]
): CampaignPreflightResult {
  const channelReadiness: CampaignChannelReadiness[] = [];

  for (const channel of channels) {
    const blocks: string[] = [];

    if (channel === "sms") {
      if (!restaurant.twilio_number) {
        blocks.push("SMS sender number is not configured");
      }
      if (restaurant.a2p_status !== "approved") {
        blocks.push("A2P registration is not approved");
      }
      if (restaurant.twilio_number_status !== "active") {
        blocks.push("Twilio number status is not active");
      }
    }

    if (channel === "facebook") {
      if (!restaurant.facebook_page_id) {
        blocks.push("Facebook page is not connected");
      }
      if (!restaurant.facebook_page_access_token) {
        blocks.push("Facebook page access token is missing");
      }
    }

    if (channel === "instagram") {
      if (!restaurant.instagram_account_id) {
        blocks.push("Instagram account is not connected");
      }
      if (!restaurant.instagram_access_token && !restaurant.facebook_page_access_token) {
        blocks.push("Instagram delivery token is missing");
      }
    }

    channelReadiness.push({
      channel,
      ready: blocks.length === 0,
      blocks,
    });
  }

  const hardBlocks = channelReadiness.flatMap((row) =>
    row.blocks.map((message) => ({
      code: `${row.channel}_not_ready`,
      message,
      channel: row.channel,
    }))
  );

  return {
    ready: hardBlocks.length === 0,
    channelReadiness,
    hardBlocks,
  };
}

export async function enqueueCampaignDispatchToBackend(params: {
  campaignId: string;
  idempotencyKey: string;
  requestedBy: string;
  source: "api_send" | "scheduled";
}) {
  const response = await fetch(`${getBackendApiBaseUrl()}/campaigns/dispatch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.INTERNAL_API_KEY
        ? { "x-internal-api-key": process.env.INTERNAL_API_KEY }
        : {}),
    },
    body: JSON.stringify(params),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.error || "Failed to enqueue campaign dispatch";
    throw new Error(message);
  }

  return payload;
}
