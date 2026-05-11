import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkCampaignAccess } from "@/lib/plan-gate";
import { buildCampaignAudience } from "@/lib/campaign-audience";
import {
  ensureCampaignChannelsAllowed,
  normalizeCampaignChannelTargets,
  type CampaignChannel,
} from "@/lib/campaigns";
import { buildCampaignPreflight } from "@/lib/campaign-dispatch";

interface RouteContext {
  params: Promise<{ campaignId: string }>;
}

function buildModuleDisabledResponse() {
  return {
    error: "Campaigns are not available on the current plan",
    code: "campaigns_module_disabled",
  };
}

export async function POST(_request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const adminSupabase = createAdminClient();
    const { campaignId } = await context.params;

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const access = await checkCampaignAccess(supabase, user.id);
    if (!access.allowed || !access.restaurantId) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }
    if (!access.moduleAccess) {
      return NextResponse.json(buildModuleDisabledResponse(), { status: 403 });
    }

    const { data: campaign } = await supabase
      .from("sms_campaigns")
      .select("*")
      .eq("id", campaignId)
      .eq("restaurant_id", access.restaurantId)
      .single();

    if (!campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    const channels = normalizeCampaignChannelTargets(
      campaign.channel_targets,
      ["sms"] as CampaignChannel[]
    );

    const entitlementCheck = ensureCampaignChannelsAllowed(access.plan, channels);
    if (!entitlementCheck.allowed) {
      return NextResponse.json(
        {
          valid: false,
          hard_blocks: [
            {
              code: "channel_plan_forbidden",
              message: `Plan does not permit channels: ${entitlementCheck.forbidden.join(", ")}`,
            },
          ],
          channels,
        },
        { status: 403 }
      );
    }

    const { data: restaurant } = await supabase
      .from("restaurants")
      .select(
        "id, name, twilio_number, twilio_messaging_service_sid, twilio_number_status, a2p_status, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token"
      )
      .eq("id", access.restaurantId)
      .single();

    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const preflight = buildCampaignPreflight(restaurant, channels);
    const audience = await buildCampaignAudience(adminSupabase, {
      restaurantId: access.restaurantId,
      segment: campaign.audience_segment,
      channels,
      isPromotional: campaign.is_promotional !== false,
      targetCriteria: campaign.target_criteria,
    });

    const hardBlocks = [...preflight.hardBlocks];
    if (audience.totalRecipients === 0) {
      hardBlocks.push({
        code: "empty_audience",
        message: "No eligible recipients for selected channels and audience",
      });
    }

    let redemptionReadiness: {
      enabled: boolean;
      offer_id: string | null;
      checks: Array<{ code: string; ok: boolean; message: string }>;
    } | null = null;

    if (campaign.campaign_kind === "offer") {
      redemptionReadiness = {
        enabled: true,
        offer_id: campaign.offer_id || null,
        checks: [],
      };

      if (!campaign.offer_id) {
        redemptionReadiness.checks.push({
          code: "offer_missing",
          ok: false,
          message: "Offer campaign is missing an offer configuration",
        });
      } else {
        const { data: offer } = await supabase
          .from("campaign_offers")
          .select("id, reward_type, reward_value, reward_value_cents, expires_at")
          .eq("id", campaign.offer_id)
          .eq("restaurant_id", access.restaurantId)
          .maybeSingle();

        if (!offer) {
          redemptionReadiness.checks.push({
            code: "offer_not_found",
            ok: false,
            message: "Offer record is not available",
          });
        } else {
          if (offer.expires_at && new Date(offer.expires_at).getTime() <= Date.now()) {
            redemptionReadiness.checks.push({
              code: "offer_expired",
              ok: false,
              message: "Offer has expired",
            });
          }

          if (offer.reward_type === "percent_off") {
            const parsed = Number.parseFloat(String(offer.reward_value || "").replace("%", ""));
            if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
              redemptionReadiness.checks.push({
                code: "invalid_percent_off",
                ok: false,
                message: "Percent-off reward_value must be between 0 and 100",
              });
            } else {
              redemptionReadiness.checks.push({
                code: "percent_off_valid",
                ok: true,
                message: "Percent-off reward is valid",
              });
            }
          } else {
            const cents = Number(offer.reward_value_cents || 0);
            if (!Number.isFinite(cents) || cents <= 0) {
              redemptionReadiness.checks.push({
                code: "invalid_reward_cents",
                ok: false,
                message:
                  "Offer requires positive reward_value_cents for POS-backed redemption",
              });
            } else {
              redemptionReadiness.checks.push({
                code: "reward_cents_valid",
                ok: true,
                message: "POS monetary reward is valid",
              });
            }
          }
        }
      }

      const failingChecks = redemptionReadiness.checks.filter((check) => !check.ok);
      for (const check of failingChecks) {
        hardBlocks.push({
          code: check.code,
          message: check.message,
        });
      }
    }

    return NextResponse.json({
      valid: hardBlocks.length === 0,
      channels,
      channel_readiness: preflight.channelReadiness,
      hard_blocks: hardBlocks,
      recipients: {
        total: audience.totalRecipients,
        by_channel: audience.recipientsByChannel,
        excluded_reasons: audience.reasonCounts,
      },
      redemption_readiness: redemptionReadiness,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaign validate:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
