import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  importProjectReferenceImage,
  type ProjectImageImportTarget,
} from "@/lib/project-image-import";
import {
  getStudioContext,
  getStudioProjectForRestaurant,
  isStudioEnabled,
} from "../../../_shared";

interface RouteContext {
  params: Promise<{ id: string }>;
}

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

function normalizeWebsiteUrl(value: unknown): string | null {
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

function normalizeImportTarget(value: unknown): ProjectImageImportTarget | null {
  const normalized = String(value || "primary").trim().toLowerCase();
  if (normalized === "primary") {
    return normalized;
  }
  return null;
}

export async function POST(request: NextRequest, context: RouteContext) {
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

    const { id } = await context.params;
    const existingProject = await getStudioProjectForRestaurant(
      id,
      studioContext.context.restaurantId
    );

    if (!existingProject) {
      return NextResponse.json(
        { error: "Project not found", code: "project_not_found" },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const imageUrl = normalizeImageUrl(body?.imageUrl);
    const websiteUrl = normalizeWebsiteUrl(body?.websiteUrl);
    const target = normalizeImportTarget(body?.target);

    if (!imageUrl) {
      return NextResponse.json(
        { error: "A website image URL is required.", code: "image_required" },
        { status: 400 }
      );
    }

    if (!target) {
      return NextResponse.json(
        { error: "A valid website import target is required.", code: "invalid_target" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const uploadCandidate = await importProjectReferenceImage({
      admin,
      restaurantId: studioContext.context.restaurantId,
      projectId: id,
      imageUrl,
      target,
      userAgent: "SettroStudio/1.0",
    });

    const projectUpdates: Record<string, unknown> = {
      input_image_path: uploadCandidate.path,
      status: "draft",
      agent_status: "idle",
      creative_package: null,
      source_context_snapshot: websiteUrl
        ? {
            website_url: websiteUrl,
            source_type: "website_import",
          }
        : null,
      entry_image_source: "website_import",
      last_generation_id: null,
      updated_at: new Date().toISOString(),
    };

    const { error: updateError } = await admin
      .from("social_video_projects")
      .update(projectUpdates)
      .eq("id", id)
      .eq("restaurant_id", studioContext.context.restaurantId);

    if (updateError) {
      console.error("Failed updating Studio website import project", updateError);
      return NextResponse.json(
        { error: "Failed to update project image.", code: "project_update_failed" },
        { status: 500 }
      );
    }

    const { error: resetMessagesError } = await admin
      .from("social_video_project_messages")
      .delete()
      .eq("project_id", id)
      .eq("restaurant_id", studioContext.context.restaurantId);

    if (resetMessagesError) {
      console.error("Failed clearing Studio agent transcript", resetMessagesError);
      return NextResponse.json(
        { error: "Failed to reset project transcript", code: "project_reset_failed" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      status: "ready",
      target,
      path: uploadCandidate.path,
      entry_image_source: "website_import",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio website import failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to import website image",
        code: "image_fetch_failed",
      },
      { status: 500 }
    );
  }
}
