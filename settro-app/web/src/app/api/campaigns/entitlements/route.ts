import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkCampaignAccess } from "@/lib/plan-gate";

export async function GET() {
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

  return NextResponse.json({
    plan: access.plan,
    module_access: access.moduleAccess,
    allowed_channels: access.allowedChannels,
    locked_channels: access.lockedChannels,
    sms_allowed: access.smsAllowed,
  });
}
