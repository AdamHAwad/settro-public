import type { StudioProject, StudioQuotaState } from "@/lib/studio-types";

export type CampaignChannel = "sms" | "facebook" | "instagram";

export interface MenuAvailabilityItem {
  name: string;
  category: string;
  price_cents: number | null;
  description: string;
  auto_out_of_stock: boolean;
  effective_is_available: boolean;
  effective_unavailable_reason: string | null;
}

export interface MenuAvailabilityResponse {
  items: MenuAvailabilityItem[];
  last_synced_at: string | null;
  restaurant_id: string | null;
  ordering_site_type: string | null;
  pos_label: string;
  unsupported?: boolean;
}

export interface ReferralsResponse {
  referralCode: string;
  creditsEarnedCents: number;
  creditsAppliedCents: number;
  creditsPendingApplicationCents: number;
  currency: string;
  referredBy: { id: string; name: string } | null;
  stats: {
    totalReferrals: number;
    pendingReferrals: number;
    qualifiedReferrals: number;
    rewardedReferrals: number;
  };
  referrals: Array<{
    id: string;
    status: string;
    created_at: string;
    qualified_at: string | null;
    rewarded_at: string | null;
    rewardPlan: string | null;
    rewardAmountCents: number | null;
    currency: string;
    referred_restaurant: {
      id: string;
      name: string;
      created_at: string;
    } | null;
  }>;
}

export interface Campaign {
  id: string;
  name: string;
  description: string | null;
  status: string;
  message_template: string;
  audience_segment: string;
  channel_targets: CampaignChannel[];
  campaign_kind: "broadcast" | "offer";
  scheduled_at: string | null;
  total_recipients: number;
  sent_count: number;
  delivered_count: number;
  failed_count: number;
  created_at: string;
  channel_stats?: Record<string, {
    total: number;
    sent: number;
    delivered: number;
    failed: number;
    pending: number;
  }>;
}

export interface CampaignStats {
  total: number;
  draft: number;
  scheduled: number;
  sending: number;
  completed: number;
  completed_partial: number;
  failed: number;
  totalSent: number;
  totalDelivered: number;
}

export interface CampaignEntitlementsResponse {
  allowed_channels: CampaignChannel[];
  locked_channels: CampaignChannel[];
  sms_allowed: boolean;
  module_access: boolean;
  plan: string | null;
}

export interface CampaignsResponse {
  campaigns: Campaign[];
  stats: CampaignStats;
  entitlements?: {
    module_access: boolean;
    allowed_channels: CampaignChannel[];
    locked_channels: CampaignChannel[];
  };
}

export interface PhoneResponse {
  restaurant: {
    id: string;
    name: string;
    twilio_number: string | null;
    twilio_number_status: string | null;
    primary_forward_number: string | null;
    subscription_plan: string | null;
  };
  stats: {
    totalCalls: number;
    missedCalls: number;
    recoveredCalls: number;
    smsConversations: number;
  } | null;
}

export interface StudioProjectsResponse {
  projects: StudioProject[];
  quota: StudioQuotaState | null;
}

export interface ConversationMessagesResponse {
  messages: Array<Record<string, unknown>>;
}
