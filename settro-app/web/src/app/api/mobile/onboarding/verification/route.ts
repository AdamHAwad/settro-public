import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import {
  MobileOnboardingValidationError,
  sanitizeVerificationPatch,
} from "@/lib/mobile-onboarding-validation.mjs";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const body = await request.json().catch(() => ({}));
    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      body?.restaurantId
    );
    if (!membership?.restaurantId) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const updates = sanitizeVerificationPatch(body?.updates);
    logMobileFlowEvent(
      "mobile_onboarding_verification_patch",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: membership.restaurantId,
        updateKeys: Object.keys(updates).sort(),
      })
    );
    const admin = createAdminClient();
    const { error: updateError } = await admin
      .from("restaurants")
      .update(updates)
      .eq("id", membership.restaurantId);

    if (updateError) {
      return errorResponse(
        "Failed to update onboarding verification",
        500,
        "verification_update_failed"
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof MobileOnboardingValidationError) {
      logMobileFlowEvent(
        "mobile_onboarding_verification_validation_failed",
        buildMobileFlowLogContext(request, {
          code: error.code,
          message: error.message,
        }),
        "warn"
      );
      return errorResponse(error.message, 400, error.code);
    }

    Sentry.captureException(error);
    logMobileFlowEvent(
      "mobile_onboarding_verification_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return errorResponse(
      "Failed to update onboarding verification",
      500,
      "verification_update_failed"
    );
  }
}
