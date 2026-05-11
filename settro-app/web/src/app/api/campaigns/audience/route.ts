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
  normalizeCampaignSegment,
  type CampaignChannel,
} from "@/lib/campaigns";

interface AudienceInput {
  audience_segment?: string;
  channel_targets?: CampaignChannel[];
  is_promotional?: boolean;
  target_criteria?: Record<string, unknown> | null;
}

function buildSmsUpgradeResponse(forbiddenChannels: string[]) {
  return {
    error: "Selected channels are not available on this plan",
    code: forbiddenChannels.includes("sms")
      ? "sms_plan_upgrade_required"
      : "channel_plan_upgrade_required",
    forbidden_channels: forbiddenChannels,
    upgrade: forbiddenChannels.includes("sms")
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

// POST - Get deterministic audience preview for a segment + channels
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

    const body = (await request.json().catch(() => ({}))) as AudienceInput;
    const segment = normalizeCampaignSegment(body.audience_segment);
    const fallbackChannels = access.smsAllowed
      ? (["sms"] as CampaignChannel[])
      : (["facebook", "instagram"] as CampaignChannel[]);
    const channels = normalizeCampaignChannelTargets(body.channel_targets, fallbackChannels);
    const entitlementCheck = ensureCampaignChannelsAllowed(access.plan, channels);

    if (!entitlementCheck.allowed) {
      return NextResponse.json(
        buildSmsUpgradeResponse(entitlementCheck.forbidden),
        { status: 403 }
      );
    }

    const adminSupabase = createAdminClient();
    const audience = await buildCampaignAudience(adminSupabase, {
      restaurantId: access.restaurantId,
      segment,
      channels,
      isPromotional: body.is_promotional !== false,
      targetCriteria: body.target_criteria || null,
    });

    const requestId = request.headers.get("x-request-id") || crypto.randomUUID();

    return NextResponse.json({
      request_id: requestId,
      count: audience.totalRecipients,
      by_channel: audience.recipientsByChannel,
      matched_contacts: audience.matchedContacts,
      preview: audience.preview,
      excluded_reasons: audience.reasonCounts,
      segment_description: getSegmentDescription(segment),
      channels,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in campaign audience preview:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
