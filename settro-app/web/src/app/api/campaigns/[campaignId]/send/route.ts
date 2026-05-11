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
import {
  buildCampaignPreflight,
  enqueueCampaignDispatchToBackend,
} from "@/lib/campaign-dispatch";

interface RouteContext {
  params: Promise<{ campaignId: string }>;
}

interface SendInput {
  idempotency_key?: string;
  allow_partial_channels?: boolean;
}

function toIdempotencyKey(value: unknown, campaignId: string): string {
  const fromBody = String(value || "").trim();
  if (fromBody) {
    return fromBody.slice(0, 120);
  }
  return `campaign_send_${campaignId}_${Date.now()}`;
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

// POST - Queue campaign send for async dispatch worker
export async function POST(request: NextRequest, context: RouteContext) {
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

    const body = (await request.json().catch(() => ({}))) as SendInput;
    const allowPartialChannels = body.allow_partial_channels === true;

    const { data: campaign } = await supabase
      .from("sms_campaigns")
      .select("*")
      .eq("id", campaignId)
      .eq("restaurant_id", access.restaurantId)
      .single();

    if (!campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    const idempotencyKey = toIdempotencyKey(body.idempotency_key, campaignId);

    if (
      ["sending", "completed", "completed_partial", "failed"].includes(campaign.status) &&
      campaign.send_idempotency_key === idempotencyKey
    ) {
      return NextResponse.json({
        success: true,
        already_processed: true,
        idempotency_key: idempotencyKey,
      });
    }

    if (!["draft", "scheduled"].includes(campaign.status)) {
      return NextResponse.json(
        { error: `Campaign cannot be sent - current status: ${campaign.status}` },
        { status: 409 }
      );
    }

    const channels = normalizeCampaignChannelTargets(
      campaign.channel_targets,
      ["sms"] as CampaignChannel[]
    );

    const entitlementCheck = ensureCampaignChannelsAllowed(access.plan, channels);
    if (!entitlementCheck.allowed) {
      return NextResponse.json(
        buildForbiddenChannelResponse(entitlementCheck.forbidden),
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
    const readyChannels = preflight.channelReadiness
      .filter((row) => row.ready)
      .map((row) => row.channel);

    if (!allowPartialChannels && preflight.hardBlocks.length > 0) {
      return NextResponse.json(
        {
          error: "Campaign preflight failed",
          code: "campaign_preflight_failed",
          hard_blocks: preflight.hardBlocks,
          channel_readiness: preflight.channelReadiness,
        },
        { status: 400 }
      );
    }

    if (allowPartialChannels && readyChannels.length === 0) {
      return NextResponse.json(
        {
          error: "No channels are ready for dispatch",
          code: "campaign_preflight_failed",
          hard_blocks: preflight.hardBlocks,
          channel_readiness: preflight.channelReadiness,
        },
        { status: 400 }
      );
    }

    const audience = await buildCampaignAudience(adminSupabase, {
      restaurantId: access.restaurantId,
      segment: campaign.audience_segment,
      channels,
      isPromotional: campaign.is_promotional !== false,
      targetCriteria: campaign.target_criteria,
    });

    const selectedRecipients = allowPartialChannels
      ? audience.recipients.filter((recipient) => readyChannels.includes(recipient.channel))
      : audience.recipients;

    if (selectedRecipients.length === 0) {
      return NextResponse.json(
        {
          error: "No eligible recipients found for this campaign",
          code: "empty_audience",
          excluded_reasons: audience.reasonCounts,
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const { data: claimedCampaign, error: claimError } = await supabase
      .from("sms_campaigns")
      .update({
        status: "sending",
        started_at: nowIso,
        total_recipients: selectedRecipients.length,
        send_idempotency_key: idempotencyKey,
      })
      .eq("id", campaignId)
      .eq("restaurant_id", access.restaurantId)
      .in("status", ["draft", "scheduled"])
      .select("id")
      .maybeSingle();

    if (claimError) {
      console.error("Error claiming campaign send:", claimError);
      return NextResponse.json(
        { error: "Failed to claim campaign send" },
        { status: 500 }
      );
    }

    if (!claimedCampaign) {
      const { data: current } = await supabase
        .from("sms_campaigns")
        .select("status, send_idempotency_key")
        .eq("id", campaignId)
        .maybeSingle();

      if (current?.send_idempotency_key === idempotencyKey) {
        return NextResponse.json({
          success: true,
          already_queued: true,
          idempotency_key: idempotencyKey,
        });
      }

      return NextResponse.json(
        {
          error: `Campaign send already in progress or unavailable (status: ${current?.status || "unknown"})`,
        },
        { status: 409 }
      );
    }

    await supabase.from("campaign_deliveries").delete().eq("campaign_id", campaignId);

    const inserts = selectedRecipients.map((recipient) => ({
      campaign_id: campaignId,
      restaurant_id: access.restaurantId,
      contact_id: recipient.contactId,
      channel: recipient.channel,
      destination: recipient.destination,
      status: "pending",
    }));

    const { error: insertError } = await supabase.from("campaign_deliveries").insert(inserts);
    if (insertError) {
      await supabase
        .from("sms_campaigns")
        .update({ status: "failed", completed_at: new Date().toISOString() })
        .eq("id", campaignId);
      return NextResponse.json(
        { error: "Failed to prepare campaign deliveries" },
        { status: 500 }
      );
    }

    try {
      const queueResult = await enqueueCampaignDispatchToBackend({
        campaignId,
        idempotencyKey,
        requestedBy: user.id,
        source: "api_send",
      });

      return NextResponse.json({
        success: true,
        queued: true,
        idempotency_key: idempotencyKey,
        job_id: queueResult.jobId || queueResult.job_id || null,
        results: {
          total: selectedRecipients.length,
          by_channel: selectedRecipients.reduce(
            (acc, recipient) => {
              acc[recipient.channel] = (acc[recipient.channel] || 0) + 1;
              return acc;
            },
            {} as Record<string, number>
          ),
        },
        preflight: {
          allow_partial_channels: allowPartialChannels,
          hard_blocks: preflight.hardBlocks,
          channel_readiness: preflight.channelReadiness,
        },
      });
    } catch (enqueueError) {
      Sentry.captureException(enqueueError);
      await supabase
        .from("sms_campaigns")
        .update({ status: "failed", completed_at: new Date().toISOString() })
        .eq("id", campaignId);

      return NextResponse.json(
        {
          error:
            enqueueError instanceof Error
              ? enqueueError.message
              : "Failed to queue campaign send",
        },
        { status: 500 }
      );
    }
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaign send:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
