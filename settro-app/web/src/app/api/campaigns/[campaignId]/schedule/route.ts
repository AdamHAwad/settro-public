import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkCampaignAccess } from "@/lib/plan-gate";
import { validateScheduledAt } from "@/lib/campaigns";

interface RouteContext {
  params: Promise<{ campaignId: string }>;
}

function buildModuleDisabledResponse() {
  return {
    error: "Campaigns are not available on the current plan",
    code: "campaigns_module_disabled",
  };
}

export async function POST(request: NextRequest, context: RouteContext) {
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

  const { campaignId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const validation = validateScheduledAt(body?.scheduled_at);

  if (!validation.ok || !validation.normalized) {
    return NextResponse.json(
      { error: validation.error || "scheduled_at is required" },
      { status: 400 }
    );
  }

  const { data: campaign, error } = await supabase
    .from("sms_campaigns")
    .update({
      status: "scheduled",
      scheduled_at: validation.normalized,
      completed_at: null,
      started_at: null,
    })
    .eq("id", campaignId)
    .eq("restaurant_id", access.restaurantId)
    .in("status", ["draft", "scheduled"])
    .select("*")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Failed to schedule campaign" }, { status: 500 });
  }

  if (!campaign) {
    return NextResponse.json(
      { error: "Only draft/scheduled campaigns can be scheduled" },
      { status: 409 }
    );
  }

  return NextResponse.json({ campaign });
}
