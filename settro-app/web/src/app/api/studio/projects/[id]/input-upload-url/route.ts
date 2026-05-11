import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudioContext, getStudioProjectForRestaurant, isStudioEnabled } from "../../../_shared";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const MIME_EXTENSION_MAP: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function logStudioInputUploadLifecycle(
  eventName: string,
  payload: Record<string, unknown> = {}
) {
  console.info("Studio input upload lifecycle", {
    event: String(eventName || "").trim() || "unknown",
    ...payload,
  });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const requestId = randomUUID();
  const startedAtMs = Date.now();

  try {
    if (!isStudioEnabled()) {
      return NextResponse.json({ error: "Studio is disabled" }, { status: 403 });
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
    logStudioInputUploadLifecycle("received", {
      request_id: requestId,
      project_id: id,
      restaurant_id: studioContext.context.restaurantId,
    });

    if (!existingProject) {
      logStudioInputUploadLifecycle("project_not_found", {
        request_id: requestId,
        project_id: id,
        restaurant_id: studioContext.context.restaurantId,
        elapsed_ms: Date.now() - startedAtMs,
      });
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const mimeType = String(body?.mimeType || "image/jpeg").toLowerCase();

    if (!MIME_EXTENSION_MAP[mimeType]) {
      logStudioInputUploadLifecycle("unsupported_mime_type", {
        request_id: requestId,
        project_id: id,
        mime_type: mimeType,
        elapsed_ms: Date.now() - startedAtMs,
      });
      return NextResponse.json(
        { error: "Unsupported image type. Use JPG, PNG, or WEBP." },
        { status: 400 }
      );
    }

    const extension = MIME_EXTENSION_MAP[mimeType];
    const inputImagePath = `${studioContext.context.restaurantId}/${id}/input-${Date.now()}.${extension}`;

    const admin = createAdminClient();
    const { data: signedUpload, error: signedError } = await admin
      .storage
      .from("studio-inputs")
      .createSignedUploadUrl(inputImagePath);

    if (signedError || !signedUpload?.signedUrl || !signedUpload?.token) {
      logStudioInputUploadLifecycle("signed_upload_prepare_failed", {
        request_id: requestId,
        project_id: id,
        input_image_path: inputImagePath,
        mime_type: mimeType,
        elapsed_ms: Date.now() - startedAtMs,
      });
      console.error("Failed creating studio signed upload URL", signedError);
      return NextResponse.json(
        { error: "Failed to prepare upload" },
        { status: 500 }
      );
    }
    logStudioInputUploadLifecycle("signed_upload_prepared", {
      request_id: requestId,
      project_id: id,
      restaurant_id: studioContext.context.restaurantId,
      input_image_path: inputImagePath,
      mime_type: mimeType,
      elapsed_ms: Date.now() - startedAtMs,
    });

    const { error: updateError } = await admin
      .from("social_video_projects")
      .update({
        input_image_path: inputImagePath,
        status: "draft",
        agent_status: "idle",
        creative_package: null,
        source_context_snapshot: null,
        entry_image_source: "studio_upload",
        last_generation_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("restaurant_id", studioContext.context.restaurantId);

    if (updateError) {
      logStudioInputUploadLifecycle("project_update_failed", {
        request_id: requestId,
        project_id: id,
        restaurant_id: studioContext.context.restaurantId,
        input_image_path: inputImagePath,
        elapsed_ms: Date.now() - startedAtMs,
      });
      console.error("Failed updating project input path", updateError);
      return NextResponse.json(
        { error: "Failed to update project upload path" },
        { status: 500 }
      );
    }
    logStudioInputUploadLifecycle("project_reset", {
      request_id: requestId,
      project_id: id,
      restaurant_id: studioContext.context.restaurantId,
      input_image_path: inputImagePath,
      elapsed_ms: Date.now() - startedAtMs,
    });

    const { error: resetMessagesError } = await admin
      .from("social_video_project_messages")
      .delete()
      .eq("project_id", id)
      .eq("restaurant_id", studioContext.context.restaurantId);

    if (resetMessagesError) {
      logStudioInputUploadLifecycle("transcript_reset_failed", {
        request_id: requestId,
        project_id: id,
        restaurant_id: studioContext.context.restaurantId,
        elapsed_ms: Date.now() - startedAtMs,
      });
      console.error("Failed clearing Studio agent transcript", resetMessagesError);
      return NextResponse.json(
        { error: "Failed to reset project transcript" },
        { status: 500 }
      );
    }
    logStudioInputUploadLifecycle("completed", {
      request_id: requestId,
      project_id: id,
      restaurant_id: studioContext.context.restaurantId,
      input_image_path: inputImagePath,
      elapsed_ms: Date.now() - startedAtMs,
    });

    return NextResponse.json({
      path: inputImagePath,
      signedUrl: signedUpload.signedUrl,
      token: signedUpload.token,
    });
  } catch (error) {
    Sentry.captureException(error);
    logStudioInputUploadLifecycle("failed", {
      request_id: requestId,
      elapsed_ms: Date.now() - startedAtMs,
      error_message: error instanceof Error ? error.message : "unknown_error",
    });
    console.error("Studio input-upload-url failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
