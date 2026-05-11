import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkCampaignAccess } from "@/lib/plan-gate";
import { buildCampaignAudience } from "@/lib/campaign-audience";
import {
  ensureCampaignChannelsAllowed,
  normalizeCampaignChannelTargets,
  normalizeCampaignKind,
  normalizeCampaignOffer,
  normalizeCampaignSegment,
  validateScheduledAt,
  type CampaignChannel,
} from "@/lib/campaigns";

interface RouteContext {
  params: Promise<{ campaignId: string }>;
}

function buildForbiddenChannelResponse(forbidden: string[]) {
  return {
    error: "Selected channels are not available on this plan",
    code: forbidden.includes("sms")
      ? "sms_plan_upgrade_required"
      : "channel_plan_upgrade_required",
    forbidden_channels: forbidden,
    upgrade: forbidden.includes("sms")
      ? { required_plan: "scale", locked_channels: ["sms"] }
      : null,
  };
}

function buildModuleDisabledResponse() {
  return {
    error: "Campaigns are not available on the current plan",
    code: "campaigns_module_disabled",
  };
}

// GET - Get a single campaign with deliveries
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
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

    const { data: campaign, error: campaignError } = await supabase
      .from("sms_campaigns")
      .select("*")
      .eq("id", campaignId)
      .eq("restaurant_id", access.restaurantId)
      .single();

    if (campaignError || !campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    const { data: deliveries } = await supabase
      .from("campaign_deliveries")
      .select(
        `
        id,
        channel,
        status,
        provider_message_id,
        sent_at,
        delivered_at,
        failed_at,
        error_message,
        contact:contacts!campaign_deliveries_contact_id_fkey(id, name, phone_e164, facebook_user_id, instagram_user_id)
      `
      )
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false })
      .limit(250);

    const channelStats = (deliveries || []).reduce(
      (acc, delivery) => {
        const channel = String(delivery.channel || "unknown");
        if (!acc[channel]) {
          acc[channel] = { total: 0, sent: 0, delivered: 0, failed: 0, pending: 0 };
        }

        acc[channel].total += 1;
        if (["sent", "delivered"].includes(String(delivery.status || ""))) {
          acc[channel].sent += 1;
        }
        if (delivery.status === "delivered") acc[channel].delivered += 1;
        if (["failed", "blocked"].includes(String(delivery.status || ""))) {
          acc[channel].failed += 1;
        }
        if (delivery.status === "pending") acc[channel].pending += 1;
        return acc;
      },
      {} as Record<
        string,
        { total: number; sent: number; delivered: number; failed: number; pending: number }
      >
    );

    const { data: offer } = campaign.offer_id
      ? await supabase
          .from("campaign_offers")
          .select("*")
          .eq("id", campaign.offer_id)
          .maybeSingle()
      : { data: null };

    return NextResponse.json({
      campaign: {
        ...campaign,
        channel_stats: channelStats,
      },
      offer: offer || null,
      recipients: deliveries || [],
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaign GET:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH - Update a campaign (draft/scheduled only)
export async function PATCH(request: NextRequest, context: RouteContext) {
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

    const { data: existingCampaign } = await supabase
      .from("sms_campaigns")
      .select("*")
      .eq("id", campaignId)
      .eq("restaurant_id", access.restaurantId)
      .single();

    if (!existingCampaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    if (!["draft", "scheduled"].includes(existingCampaign.status)) {
      return NextResponse.json(
        { error: "Only draft or scheduled campaigns can be edited" },
        { status: 400 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const updates: Record<string, unknown> = {};

    if (body.name !== undefined) {
      const name = String(body.name || "").trim();
      if (!name) {
        return NextResponse.json({ error: "Campaign name is required" }, { status: 400 });
      }
      updates.name = name;
    }

    if (body.description !== undefined) {
      updates.description = String(body.description || "").trim() || null;
    }

    if (body.message_template !== undefined) {
      const messageTemplate = String(body.message_template || "").trim();
      if (!messageTemplate) {
        return NextResponse.json({ error: "Message template is required" }, { status: 400 });
      }
      if (messageTemplate.length > 1600) {
        return NextResponse.json(
          { error: "Message is too long (max 1600 characters)" },
          { status: 400 }
        );
      }
      updates.message_template = messageTemplate;
    }

    const nextSegment =
      body.audience_segment !== undefined
        ? normalizeCampaignSegment(body.audience_segment)
        : normalizeCampaignSegment(existingCampaign.audience_segment);
    if (body.audience_segment !== undefined) {
      updates.audience_segment = nextSegment;
    }

    if (body.target_criteria !== undefined) {
      updates.target_criteria = body.target_criteria || null;
    }

    const nextChannels =
      body.channel_targets !== undefined
        ? normalizeCampaignChannelTargets(
            body.channel_targets,
            (existingCampaign.channel_targets || ["sms"]) as CampaignChannel[]
          )
        : ((existingCampaign.channel_targets || ["sms"]) as CampaignChannel[]);

    const entitlementCheck = ensureCampaignChannelsAllowed(access.plan, nextChannels);
    if (!entitlementCheck.allowed) {
      return NextResponse.json(
        buildForbiddenChannelResponse(entitlementCheck.forbidden),
        { status: 403 }
      );
    }

    if (body.channel_targets !== undefined) {
      updates.channel_targets = nextChannels;
    }

    const nextKind =
      body.campaign_kind !== undefined
        ? normalizeCampaignKind(body.campaign_kind)
        : normalizeCampaignKind(existingCampaign.campaign_kind);
    if (body.campaign_kind !== undefined) {
      updates.campaign_kind = nextKind;
    }

    const nextPromotional =
      body.is_promotional !== undefined
        ? body.is_promotional !== false
        : existingCampaign.is_promotional !== false;
    if (body.is_promotional !== undefined) {
      updates.is_promotional = nextPromotional;
    }

    if (body.studio_project_id !== undefined) {
      updates.studio_project_id = body.studio_project_id || null;
    }

    if (body.scheduled_at !== undefined) {
      const scheduleValidation = validateScheduledAt(body.scheduled_at);
      if (!scheduleValidation.ok) {
        return NextResponse.json(
          { error: scheduleValidation.error || "Invalid scheduled_at" },
          { status: 400 }
        );
      }
      updates.scheduled_at = scheduleValidation.normalized;
      if (scheduleValidation.normalized) {
        updates.status = "scheduled";
      } else if (existingCampaign.status === "scheduled") {
        updates.status = "draft";
      }
    }

    let offer = null;
    if (body.offer !== undefined || body.campaign_kind !== undefined) {
      if (nextKind === "offer") {
        const normalizedOffer = normalizeCampaignOffer(body.offer);
        if (!normalizedOffer.ok) {
          return NextResponse.json({ error: normalizedOffer.error }, { status: 400 });
        }

        if (existingCampaign.offer_id) {
          const { data: updatedOffer, error: offerUpdateError } = await supabase
            .from("campaign_offers")
            .update({
              ...normalizedOffer.offer,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingCampaign.offer_id)
            .select("*")
            .single();

          if (offerUpdateError || !updatedOffer) {
            return NextResponse.json(
              { error: "Failed to update campaign offer" },
              { status: 500 }
            );
          }
          offer = updatedOffer;
        } else {
          const { data: createdOffer, error: offerCreateError } = await supabase
            .from("campaign_offers")
            .insert({
              campaign_id: existingCampaign.id,
              restaurant_id: access.restaurantId,
              ...normalizedOffer.offer,
            })
            .select("*")
            .single();

          if (offerCreateError || !createdOffer) {
            return NextResponse.json(
              { error: "Failed to create campaign offer" },
              { status: 500 }
            );
          }

          updates.offer_id = createdOffer.id;
          offer = createdOffer;
        }
      } else if (existingCampaign.offer_id) {
        await supabase.from("campaign_offers").delete().eq("id", existingCampaign.offer_id);
        updates.offer_id = null;
      }
    }

    const shouldRecalculateAudience =
      body.audience_segment !== undefined ||
      body.target_criteria !== undefined ||
      body.channel_targets !== undefined ||
      body.is_promotional !== undefined;

    if (shouldRecalculateAudience) {
      const audience = await buildCampaignAudience(adminSupabase, {
        restaurantId: access.restaurantId,
        segment: nextSegment,
        channels: nextChannels,
        isPromotional: nextPromotional,
        targetCriteria:
          (body.target_criteria as Record<string, unknown> | null | undefined) ??
          existingCampaign.target_criteria,
      });

      updates.total_recipients = audience.totalRecipients;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    const { data: campaign, error: updateError } = await supabase
      .from("sms_campaigns")
      .update(updates)
      .eq("id", campaignId)
      .select("*")
      .single();

    if (updateError || !campaign) {
      console.error("Error updating campaign:", updateError);
      return NextResponse.json({ error: "Failed to update campaign" }, { status: 500 });
    }

    if (!offer && campaign.offer_id) {
      const { data: fallbackOffer } = await supabase
        .from("campaign_offers")
        .select("*")
        .eq("id", campaign.offer_id)
        .maybeSingle();
      offer = fallbackOffer || null;
    }

    return NextResponse.json({ campaign, offer });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaign PATCH:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE - Delete a campaign
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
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

    const { data: existingCampaign } = await supabase
      .from("sms_campaigns")
      .select("status")
      .eq("id", campaignId)
      .eq("restaurant_id", access.restaurantId)
      .single();

    if (!existingCampaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    if (existingCampaign.status === "sending") {
      return NextResponse.json(
        { error: "Cannot delete a campaign that is currently sending" },
        { status: 400 }
      );
    }

    const { error: deleteError } = await supabase
      .from("sms_campaigns")
      .delete()
      .eq("id", campaignId)
      .eq("restaurant_id", access.restaurantId);

    if (deleteError) {
      console.error("Error deleting campaign:", deleteError);
      return NextResponse.json({ error: "Failed to delete campaign" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaign DELETE:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
