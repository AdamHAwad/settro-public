import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkCampaignAccess } from "@/lib/plan-gate";
import { buildCampaignAudience } from "@/lib/campaign-audience";
import {
  ensureCampaignChannelsAllowed,
  getSegmentDescription,
  normalizeCampaignChannelTargets,
  normalizeCampaignKind,
  normalizeCampaignOffer,
  normalizeCampaignSegment,
  validateScheduledAt,
  type CampaignChannel,
} from "@/lib/campaigns";

interface CampaignInput {
  name: string;
  description?: string | null;
  message_template: string;
  audience_segment?: string;
  target_criteria?: Record<string, unknown> | null;
  scheduled_at?: string | null;
  channel_targets?: CampaignChannel[];
  campaign_kind?: "broadcast" | "offer";
  is_promotional?: boolean;
  studio_project_id?: string | null;
  offer?: Record<string, unknown> | null;
}

function buildSmsUpgradeResponse(forbiddenChannels: string[]) {
  const smsLocked = forbiddenChannels.includes("sms");
  if (!smsLocked) {
    return {
      error: "Selected channels are not available on this plan",
      forbidden_channels: forbiddenChannels,
    };
  }

  return {
    error: "SMS campaigns require the Settro Scale plan. Upgrade to unlock SMS sending.",
    code: "sms_plan_upgrade_required",
    forbidden_channels: forbiddenChannels,
    upgrade: {
      required_plan: "scale",
      locked_channels: ["sms"],
    },
  };
}

function buildModuleDisabledResponse() {
  return {
    error: "Campaigns are not available on the current plan",
    code: "campaigns_module_disabled",
  };
}

// GET - List all campaigns for the restaurant
export async function GET() {
  try {
    const supabase = await createClient();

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

    const { data: campaigns, error } = await supabase
      .from("sms_campaigns")
      .select("*")
      .eq("restaurant_id", access.restaurantId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching campaigns:", error);
      return NextResponse.json({ error: "Failed to fetch campaigns" }, { status: 500 });
    }

    const rows = campaigns || [];
    const campaignIds = rows.map((row) => row.id);
    let channelRows:
      | Array<{ campaign_id: string; channel: string; status: string }>
      | null = null;

    if (campaignIds.length > 0) {
      const { data: deliveryStatsRows } = await supabase
        .from("campaign_deliveries")
        .select("campaign_id, channel, status")
        .in("campaign_id", campaignIds);
      channelRows = (deliveryStatsRows || []) as Array<{
        campaign_id: string;
        channel: string;
        status: string;
      }>;
    }

    const channelStatsByCampaign = new Map<
      string,
      Record<string, { total: number; sent: number; delivered: number; failed: number; pending: number }>
    >();

    for (const row of channelRows || []) {
      const campaignStats =
        channelStatsByCampaign.get(row.campaign_id) ||
        ({} as Record<
          string,
          { total: number; sent: number; delivered: number; failed: number; pending: number }
        >);
      const channelStats =
        campaignStats[row.channel] ||
        { total: 0, sent: 0, delivered: 0, failed: 0, pending: 0 };

      channelStats.total += 1;
      if (row.status === "delivered") channelStats.delivered += 1;
      if (row.status === "sent") channelStats.sent += 1;
      if (["failed", "blocked"].includes(row.status)) channelStats.failed += 1;
      if (row.status === "pending") channelStats.pending += 1;

      campaignStats[row.channel] = channelStats;
      channelStatsByCampaign.set(row.campaign_id, campaignStats);
    }
    const completed = rows.filter((c) => c.status === "completed").length;
    const completedPartial = rows.filter((c) => c.status === "completed_partial").length;
    const failed = rows.filter((c) => c.status === "failed").length;

    const stats = {
      total: rows.length,
      draft: rows.filter((c) => c.status === "draft").length,
      scheduled: rows.filter((c) => c.status === "scheduled").length,
      sending: rows.filter((c) => c.status === "sending").length,
      completed,
      completed_partial: completedPartial,
      failed,
      totalSent: rows.reduce((sum, c) => sum + Number(c.sent_count || 0), 0),
      totalDelivered: rows.reduce((sum, c) => sum + Number(c.delivered_count || 0), 0),
    };

    return NextResponse.json({
      campaigns: rows.map((row) => ({
        ...row,
        channel_stats: channelStatsByCampaign.get(row.id) || {},
      })),
      stats,
      entitlements: {
        module_access: access.moduleAccess,
        allowed_channels: access.allowedChannels,
        locked_channels: access.lockedChannels,
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaigns GET:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST - Create a new campaign
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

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

    const body = (await request.json()) as CampaignInput;

    const name = String(body.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "Campaign name is required" }, { status: 400 });
    }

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

    const kind = normalizeCampaignKind(body.campaign_kind);
    const segment = normalizeCampaignSegment(body.audience_segment);
    const fallbackChannels = access.smsAllowed
      ? (["sms"] as CampaignChannel[])
      : (["facebook", "instagram"] as CampaignChannel[]);
    const channelTargets = normalizeCampaignChannelTargets(body.channel_targets, fallbackChannels);
    const entitlementCheck = ensureCampaignChannelsAllowed(access.plan, channelTargets);

    if (!entitlementCheck.allowed) {
      return NextResponse.json(
        buildSmsUpgradeResponse(entitlementCheck.forbidden),
        { status: 403 }
      );
    }

    const scheduleValidation = validateScheduledAt(body.scheduled_at);
    if (!scheduleValidation.ok) {
      return NextResponse.json(
        { error: scheduleValidation.error || "Invalid scheduled_at" },
        { status: 400 }
      );
    }

    let normalizedOffer: ReturnType<typeof normalizeCampaignOffer> | null = null;
    if (kind === "offer") {
      normalizedOffer = normalizeCampaignOffer(body.offer);
      if (!normalizedOffer.ok) {
        return NextResponse.json({ error: normalizedOffer.error }, { status: 400 });
      }
    }

    const isPromotional = body.is_promotional !== false;
    const adminSupabase = createAdminClient();
    const audience = await buildCampaignAudience(adminSupabase, {
      restaurantId: access.restaurantId,
      segment,
      channels: channelTargets,
      isPromotional,
      targetCriteria: body.target_criteria || null,
    });

    const { data: createdCampaign, error: createError } = await supabase
      .from("sms_campaigns")
      .insert({
        restaurant_id: access.restaurantId,
        name,
        description: String(body.description || "").trim() || null,
        message_template: messageTemplate,
        audience_segment: segment,
        target_criteria: body.target_criteria || null,
        scheduled_at: scheduleValidation.normalized,
        status: scheduleValidation.normalized ? "scheduled" : "draft",
        total_recipients: audience.totalRecipients,
        channel_targets: channelTargets,
        campaign_kind: kind,
        is_promotional: isPromotional,
        studio_project_id: body.studio_project_id || null,
        created_by: user.id,
      })
      .select("*")
      .single();

    if (createError || !createdCampaign) {
      console.error("Error creating campaign:", createError);
      return NextResponse.json({ error: "Failed to create campaign" }, { status: 500 });
    }

    let offer = null;
    if (normalizedOffer?.ok) {
      const { data: createdOffer, error: offerError } = await supabase
        .from("campaign_offers")
        .insert({
          campaign_id: createdCampaign.id,
          restaurant_id: access.restaurantId,
          ...normalizedOffer.offer,
        })
        .select("*")
        .single();

      if (offerError || !createdOffer) {
        await supabase.from("sms_campaigns").delete().eq("id", createdCampaign.id);
        console.error("Error creating campaign offer:", offerError);
        return NextResponse.json(
          { error: "Failed to create campaign offer" },
          { status: 500 }
        );
      }

      offer = createdOffer;
      await supabase
        .from("sms_campaigns")
        .update({ offer_id: createdOffer.id })
        .eq("id", createdCampaign.id);
    }

    return NextResponse.json(
      {
        campaign: {
          ...createdCampaign,
          offer_id: offer?.id || createdCampaign.offer_id,
        },
        offer,
        audience: {
          count: audience.totalRecipients,
          by_channel: audience.recipientsByChannel,
          segment_description: getSegmentDescription(segment),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaigns POST:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
