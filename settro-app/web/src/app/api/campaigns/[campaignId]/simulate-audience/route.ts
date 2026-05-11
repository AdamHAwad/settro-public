import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkCampaignAccess } from "@/lib/plan-gate";
import { buildCampaignAudience } from "@/lib/campaign-audience";
import {
  normalizeCampaignChannelTargets,
  type CampaignChannel,
} from "@/lib/campaigns";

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
  const supabase = await createClient();
  const adminSupabase = createAdminClient();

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

  const { campaignId } = await context.params;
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

  const audience = await buildCampaignAudience(adminSupabase, {
    restaurantId: access.restaurantId,
    segment: campaign.audience_segment,
    channels,
    isPromotional: campaign.is_promotional !== false,
    targetCriteria: campaign.target_criteria,
  });

  return NextResponse.json({
    campaign_id: campaign.id,
    channels,
    recipients: {
      total: audience.totalRecipients,
      by_channel: audience.recipientsByChannel,
      excluded_reasons: audience.reasonCounts,
      preview: audience.preview,
    },
  });
}
