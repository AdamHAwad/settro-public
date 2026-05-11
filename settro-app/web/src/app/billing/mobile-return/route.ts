import { NextRequest, NextResponse } from "next/server";
import { buildMobileBillingReturnUrl } from "@/lib/mobile-billing-return.mjs";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeCallbackTarget,
} from "@/lib/mobile-flow-logging";

export async function GET(request: NextRequest) {
  const callbackTarget = request.nextUrl.searchParams.get("callbackTarget");
  const billing = request.nextUrl.searchParams.get("billing");
  const redirectUrl = buildMobileBillingReturnUrl(callbackTarget, billing);

  logMobileFlowEvent(
    "mobile_billing_return_received",
    buildMobileFlowLogContext(request, {
      callbackTarget: summarizeCallbackTarget(callbackTarget),
      billing: billing ?? null,
      redirectUrl,
    })
  );

  if (!redirectUrl) {
    return new NextResponse("Missing a valid mobile callback target.", {
      status: 400,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  }

  return NextResponse.redirect(redirectUrl, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
