import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildStoredPromptEnvelope,
  DEFAULT_STUDIO_TEMPLATE_ID,
  normalizeStudioTemplateId,
} from "@/lib/studio-templates";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import {
  mergeActivationState,
} from "@/lib/onboarding-flow";
import { getStudioContext, isStudioEnabled } from "../../../studio/_shared";
import {
  importProjectReferenceImage,
} from "@/lib/project-image-import";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

const DEFAULT_OVERLAY_STYLE = {
  position: "bottom-center",
  fontSize: 18,
  textColor: "#111111",
  backgroundColor: "#ffffff",
  backgroundOpacity: 0.96,
  maxWidthPercent: 46,
  paddingX: 22,
  paddingY: 14,
  bottomOffset: 128,
};

function normalizeImageUrl(value: unknown): string | null {
  const trimmed = String(value || "").trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function updateRestaurantActivationState(input: {
  admin: ReturnType<typeof createAdminClient>;
  restaurantId: string;
  updates: Record<string, unknown>;
}) {
  const { data: restaurant, error } = await input.admin
    .from("restaurants")
    .select("scraped_brand_data")
    .eq("id", input.restaurantId)
    .single();

  if (error) {
    throw error;
  }

  const nextBrandData = mergeActivationState(
    (restaurant?.scraped_brand_data || null) as Record<string, unknown> | null,
    input.updates
  );

  const { error: updateError } = await input.admin
    .from("restaurants")
    .update({
      scraped_brand_data: nextBrandData,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.restaurantId);

  if (updateError) {
    throw updateError;
  }
}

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
    const imageUrl = normalizeImageUrl(body?.selectedImageUrl);
    const templateId = normalizeStudioTemplateId(body?.templateId);

    if (!imageUrl) {
      return NextResponse.json(
        { error: "Selected image URL is required.", code: "image_required" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const {
      data: restaurant,
      error: restaurantError,
    } = await admin
      .from("restaurants")
      .select("scraped_brand_data")
      .eq("id", studioContext.context.restaurantId)
      .single();

    if (restaurantError) {
      return NextResponse.json(
        { error: "Failed to load restaurant activation state." },
        { status: 500 }
      );
    }

    const projectId = randomUUID();

    const { data: project, error: projectError } = await admin
      .from("social_video_projects")
      .insert({
        id: projectId,
        restaurant_id: studioContext.context.restaurantId,
        created_by: studioContext.context.userId,
        input_image_path: `${studioContext.context.restaurantId}/${projectId}/input-pending.jpg`,
        prompt: buildStoredPromptEnvelope(templateId || DEFAULT_STUDIO_TEMPLATE_ID),
        caption: "",
        overlay_text: "",
        overlay_style: DEFAULT_OVERLAY_STYLE,
        selected_channels: ["instagram", "facebook"],
        status: "draft",
        entry_image_source: "website_import",
      })
      .select("*")
      .single();

    if (projectError || !project) {
      console.error("Failed creating activation studio project", projectError);
      return NextResponse.json(
        { error: "Failed to create activation video project." },
        { status: 500 }
      );
    }

    const importedPrimary = await importProjectReferenceImage({
      admin,
      restaurantId: studioContext.context.restaurantId,
      projectId,
      imageUrl,
      target: "primary",
      userAgent: "SettroActivation/1.0",
    });

    const { error: projectPathUpdateError } = await admin
      .from("social_video_projects")
      .update({
        input_image_path: importedPrimary.path,
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId)
      .eq("restaurant_id", studioContext.context.restaurantId);

    if (projectPathUpdateError) {
      return NextResponse.json(
        { error: "Failed to freeze activation video references." },
        { status: 500 }
      );
    }

    const backendResponse = await fetch(`${getBackendApiBaseUrl()}/studio/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.INTERNAL_API_KEY
          ? { "x-internal-api-key": process.env.INTERNAL_API_KEY }
          : {}),
      },
      body: JSON.stringify({
        projectId,
      }),
    });

    const payload = await backendResponse.json().catch(() => ({}));
    if (!backendResponse.ok) {
      return NextResponse.json(
        {
          error: payload?.error || "Failed to queue activation video generation.",
          code: String(payload?.code || "").trim().toLowerCase() || "project_busy",
          quota: payload?.quota || studioContext.context.quota,
        },
        { status: backendResponse.status }
      );
    }

    await admin
      .from("social_video_projects")
      .update({
        status: "generating",
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId)
      .eq("restaurant_id", studioContext.context.restaurantId);

    await updateRestaurantActivationState({
      admin,
      restaurantId: studioContext.context.restaurantId,
      updates: {
        selected_image_url: imageUrl,
        activation_studio_project_id: projectId,
        video_status: "queued",
        video_skip_reason: null,
      },
    });

    logMobileFlowEvent(
      "onboarding_activation_video_queued",
      buildMobileFlowLogContext(request, {
        userId: studioContext.context.userId,
        restaurantId: studioContext.context.restaurantId,
        projectId,
        templateId,
        requestId: payload?.requestId || null,
        jobId: payload?.jobId || null,
      })
    );

    return NextResponse.json({
      projectId,
      status: "queued",
      templateId,
      quota: studioContext.context.quota,
      requestId: payload?.requestId || null,
      jobId: payload?.jobId || null,
    });
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "onboarding_activation_video_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
