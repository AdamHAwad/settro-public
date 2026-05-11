import { randomUUID } from "crypto";
import {
  getCampaignFeatureConfig,
  getCampaignChannelEntitlements,
  type CampaignChannelType,
} from "@/lib/utils";

export const CAMPAIGN_CHANNELS = ["sms", "facebook", "instagram"] as const;
export const CAMPAIGN_SEGMENTS = [
  "all_customers",
  "repeat_customers",
  "inactive_customers",
  "high_value",
  "new_customers",
] as const;
export const CAMPAIGN_KINDS = ["broadcast", "offer"] as const;

export type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number];
export type CampaignSegment = (typeof CAMPAIGN_SEGMENTS)[number];
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];

export type CampaignRewardType =
  | "free_item"
  | "percent_off"
  | "amount_off"
  | "free_drink";

export interface CampaignOfferInput {
  title: string;
  reward_type: CampaignRewardType;
  reward_value: string;
  reward_value_cents?: number | string | null;
  cta_keyword?: string | null;
  cta_token_prefix?: string | null;
  max_redemptions_per_contact?: number | null;
  expires_at?: string | null;
}

export interface CampaignOfferRecord {
  title: string;
  reward_type: CampaignRewardType;
  reward_value: string;
  reward_value_cents: number | null;
  cta_keyword: string;
  cta_token_prefix: string;
  max_redemptions_per_contact: number;
  expires_at: string | null;
}

export interface ScheduleValidationResult {
  ok: boolean;
  normalized: string | null;
  error?: string;
}

export function isCampaignOfferModeEnabled(): boolean {
  return getCampaignFeatureConfig().offerModeEnabled;
}

function normalizeString(value: unknown): string {
  return String(value || "").trim();
}

function parsePositiveMoneyToCents(value: unknown): number | null {
  const raw = normalizeString(value);
  if (!raw) return null;
  const normalized = raw.replace(/[^0-9.]/g, "");
  if (!normalized) return null;
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.max(1, Math.round(parsed * 100));
}

function parsePositiveInteger(value: unknown): number | null {
  const raw = Number(value);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return Math.floor(raw);
}

function parsePercent(value: unknown): number | null {
  const raw = normalizeString(value).replace("%", "");
  if (!raw) return null;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) return null;
  return parsed;
}

export function normalizeCampaignKind(value: unknown): CampaignKind {
  const raw = normalizeString(value).toLowerCase();
  return raw === "offer" ? "offer" : "broadcast";
}

export function normalizeCampaignSegment(value: unknown): CampaignSegment {
  const raw = normalizeString(value).toLowerCase();
  return CAMPAIGN_SEGMENTS.includes(raw as CampaignSegment)
    ? (raw as CampaignSegment)
    : "all_customers";
}

export function normalizeCampaignChannelTargets(
  value: unknown,
  fallback: CampaignChannel[] = ["sms"]
): CampaignChannel[] {
  if (!Array.isArray(value)) {
    return fallback;
  }

  const normalized = value
    .map((channel) => normalizeString(channel).toLowerCase())
    .filter((channel): channel is CampaignChannel =>
      CAMPAIGN_CHANNELS.includes(channel as CampaignChannel)
    );

  return normalized.length > 0 ? [...new Set(normalized)] : fallback;
}

export function ensureCampaignChannelsAllowed(
  plan: string | null | undefined,
  requestedChannels: CampaignChannel[]
): { allowed: boolean; forbidden: CampaignChannel[] } {
  const entitlements = getCampaignChannelEntitlements(plan);
  const forbidden = requestedChannels.filter(
    (channel) => !entitlements.allowedChannels.includes(channel as CampaignChannelType)
  );

  return {
    allowed: forbidden.length === 0,
    forbidden,
  };
}

export function validateScheduledAt(
  scheduledAt: unknown,
  now = new Date()
): ScheduleValidationResult {
  if (scheduledAt === null || scheduledAt === undefined || scheduledAt === "") {
    return { ok: true, normalized: null };
  }

  const parsed = new Date(String(scheduledAt));
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, normalized: null, error: "Invalid schedule timestamp" };
  }

  if (parsed.getTime() <= now.getTime()) {
    return {
      ok: false,
      normalized: null,
      error: "Scheduled campaigns must be set in the future",
    };
  }

  return { ok: true, normalized: parsed.toISOString() };
}

export function isValidSmsAddress(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("facebook:") || trimmed.startsWith("instagram:")) {
    return false;
  }
  return /^\+[1-9]\d{9,14}$/.test(trimmed);
}

function normalizeCtaKeyword(value: unknown): string {
  const candidate = normalizeString(value)
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "")
    .slice(0, 24);

  return candidate || "SETTROOFFER";
}

function normalizeCtaTokenPrefix(value: unknown): string {
  const candidate = normalizeString(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  return candidate || "STOFR";
}

export function normalizeCampaignOffer(
  value: unknown
): { ok: true; offer: CampaignOfferRecord } | { ok: false; error: string } {
  if (!isCampaignOfferModeEnabled()) {
    return { ok: false, error: "Offer campaigns are currently disabled" };
  }

  if (!value || typeof value !== "object") {
    return { ok: false, error: "Offer payload is required for offer campaigns" };
  }

  const raw = value as CampaignOfferInput;
  const title = normalizeString(raw.title);
  if (!title) {
    return { ok: false, error: "Offer title is required" };
  }

  const rewardType = normalizeString(raw.reward_type).toLowerCase() as CampaignRewardType;
  if (!["free_item", "percent_off", "amount_off", "free_drink"].includes(rewardType)) {
    return { ok: false, error: "Invalid offer reward_type" };
  }

  const rewardValue = normalizeString(raw.reward_value);
  if (!rewardValue) {
    return { ok: false, error: "Offer reward_value is required" };
  }

  const rewardPercent = rewardType === "percent_off" ? parsePercent(rewardValue) : null;
  if (rewardType === "percent_off" && rewardPercent === null) {
    return {
      ok: false,
      error: "Percent-off offers require reward_value between 0 and 100",
    };
  }

  const rewardValueCentsRaw = parsePositiveInteger(raw.reward_value_cents);
  const rewardValueCentsFromText = parsePositiveMoneyToCents(rewardValue);
  const rewardValueCents =
    rewardType === "percent_off"
      ? null
      : rewardValueCentsRaw ?? rewardValueCentsFromText;

  if (
    ["amount_off", "free_item", "free_drink"].includes(rewardType) &&
    !rewardValueCents
  ) {
    return {
      ok: false,
      error:
        "Offer reward_value must include a positive monetary amount (for example: 5.00)",
    };
  }

  const expiresAtRaw = raw.expires_at ? new Date(String(raw.expires_at)) : null;
  if (expiresAtRaw && Number.isNaN(expiresAtRaw.getTime())) {
    return { ok: false, error: "Offer expires_at must be a valid ISO timestamp" };
  }

  const maxRedemptions =
    Number.isFinite(raw.max_redemptions_per_contact) && Number(raw.max_redemptions_per_contact) > 0
      ? Math.floor(Number(raw.max_redemptions_per_contact))
      : 1;

  return {
    ok: true,
    offer: {
      title,
      reward_type: rewardType,
      reward_value: rewardValue,
      reward_value_cents: rewardValueCents,
      cta_keyword: normalizeCtaKeyword(raw.cta_keyword),
      cta_token_prefix: normalizeCtaTokenPrefix(raw.cta_token_prefix),
      max_redemptions_per_contact: maxRedemptions,
      expires_at: expiresAtRaw ? expiresAtRaw.toISOString() : null,
    },
  };
}

export function buildCampaignOfferToken(prefix: string): string {
  const cleanPrefix = normalizeCtaTokenPrefix(prefix);
  const suffix = randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  return `${cleanPrefix}${suffix}`;
}

export function appendOfferCtaToMessage(
  message: string,
  offer: { cta_keyword: string; cta_token_prefix: string } | null,
  token?: string
): string {
  if (!offer) return message;

  const campaignToken = token || buildCampaignOfferToken(offer.cta_token_prefix);
  const ctaLine = `\n\nReply ${offer.cta_keyword} ${campaignToken} to redeem this offer.`;
  if (message.includes(campaignToken)) {
    return message;
  }

  return `${message}${ctaLine}`;
}

export function getSegmentDescription(segment: string): string {
  const descriptions: Record<string, string> = {
    all_customers: "All customers who have placed at least one completed order",
    repeat_customers: "Customers with 3 or more completed orders",
    inactive_customers: "Customers with no completed orders in the last 60 days",
    high_value: "Customers who have spent $200 or more",
    new_customers: "Customers who placed a first order in the last 30 days",
  };
  return descriptions[segment] || descriptions.all_customers;
}
