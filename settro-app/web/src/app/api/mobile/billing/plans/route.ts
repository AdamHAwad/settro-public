import { NextRequest, NextResponse } from "next/server";
import { PLAN_CONFIGS } from "@/lib/stripe";
import { buildMobileFlowLogContext, logMobileFlowEvent } from "@/lib/mobile-flow-logging";

export async function GET(request: NextRequest) {
  const plans = Object.values(PLAN_CONFIGS).map((plan) => ({
    id: plan.id,
    name: plan.name,
    priceMonthly: plan.priceMonthly,
    features: plan.features,
    hasCampaigns: plan.hasCampaigns,
    hasPhone: plan.hasPhone,
  }));

  logMobileFlowEvent(
    "mobile_billing_plans_loaded",
    buildMobileFlowLogContext(request, {
      planCount: plans.length,
    })
  );

  return NextResponse.json(
    { plans },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
