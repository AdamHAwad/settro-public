import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  normalizeOnboardingActivationImageUrl,
  startOnboardingActivationProject,
} from "@/lib/onboarding-activation-project.js";
import { isStudioEnabled, getStudioContext } from "../../../studio/_shared";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

export async function POST(request: NextRequest) {
  try {
    if (!isStudioEnabled()) {
      return NextResponse.json(
        { error: "Studio is disabled", code: "studio_disabled" },
        { status: 403 }
      );
    }

    const studioContext = await getStudioContext();
    if ("response" in studioContext) {
      return studioContext.response;
    }

    const body = await request.json().catch(() => ({}));
    const selectedImageUrl = normalizeOnboardingActivationImageUrl(
      body?.selected_image_url
    );

    if (!selectedImageUrl) {
      return NextResponse.json(
        { error: "Selected image URL is required.", code: "image_required" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: restaurant, error: restaurantError } = await admin
      .from("restaurants")
      .select("id,scraped_brand_data")
      .eq("id", studioContext.context.restaurantId)
      .single();

    if (restaurantError || !restaurant) {
      return NextResponse.json(
        { error: "Failed to load restaurant activation state." },
        { status: 500 }
      );
    }

    const bootstrapped = await startOnboardingActivationProject({
      admin,
      restaurantId: studioContext.context.restaurantId,
      userId: studioContext.context.userId,
      scrapedBrandData:
        (restaurant.scraped_brand_data || null) as Record<string, unknown> | null,
      selectedImageUrl,
      templateId: body?.template_id,
    });

    logMobileFlowEvent(
      "onboarding_activation_project_bootstrapped",
      buildMobileFlowLogContext(request, {
        userId: studioContext.context.userId,
        restaurantId: studioContext.context.restaurantId,
        projectId: bootstrapped.project.id,
      })
    );

    return NextResponse.json({
      projectId: bootstrapped.project.id,
      status: "queued",
    });
  } catch (error) {
    const status =
      typeof (error as { status?: unknown })?.status === "number"
        ? Number((error as { status: number }).status)
        : 500;
    const code =
      String((error as { code?: unknown })?.code || "").trim().toLowerCase() ||
      "activation_project_start_failed";

    Sentry.captureException(error);
    logMobileFlowEvent(
      "onboarding_activation_project_bootstrap_failed",
      buildMobileFlowLogContext(request, {
        error: summarizeErrorForLogs(error),
      }),
      "error"
    );
    console.error("Onboarding activation project bootstrap failed", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to bootstrap activation project.",
        code,
      },
      { status }
    );
  }
}
