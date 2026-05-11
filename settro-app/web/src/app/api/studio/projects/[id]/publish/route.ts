import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import {
  getStudioContext,
  getStudioProjectForRestaurant,
  isStudioEnabled,
} from "../../../_shared";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const ALLOWED_CHANNELS = new Set(["instagram", "facebook"]);

function normalizeChannels(channels: unknown): Array<"instagram" | "facebook"> {
  if (!Array.isArray(channels)) {
    return ["instagram", "facebook"];
  }

  const cleaned = channels
    .map((channel) => String(channel || "").trim().toLowerCase())
    .filter(
      (channel): channel is "instagram" | "facebook" =>
        ALLOWED_CHANNELS.has(channel)
    );

  return cleaned.length ? [...new Set(cleaned)] : ["instagram", "facebook"];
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
    const project = await getStudioProjectForRestaurant(
      id,
      studioContext.context.restaurantId
    );

    if (!project) {
      return NextResponse.json(
        { error: "Project not found", code: "project_not_found" },
        { status: 404 }
      );
    }

    if (project.status === "generating") {
      return NextResponse.json(
        {
          error: "Generation is still in progress. Please wait and try again.",
          code: "project_busy",
        },
        { status: 409 }
      );
    }

    if (project.status === "publishing") {
      return NextResponse.json(
        { error: "This project is already publishing.", code: "project_busy" },
        { status: 409 }
      );
    }

    const admin = createAdminClient();
    const { data: successfulGeneration, error: generationError } = await admin
      .from("social_video_generations")
      .select("id")
      .eq("project_id", id)
      .eq("restaurant_id", studioContext.context.restaurantId)
      .eq("status", "succeeded")
      .not("source_video_path", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (generationError) {
      throw generationError;
    }

    if (!successfulGeneration) {
      return NextResponse.json(
        {
          error: "Generate a video successfully before publishing.",
          code: "generation_missing",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const channels = normalizeChannels(body?.channels || project.selected_channels);

    const { data: restaurantConnection } = await admin
      .from("restaurants")
      .select(
        "facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token"
      )
      .eq("id", studioContext.context.restaurantId)
      .maybeSingle();

    const channelConnections = {
      instagram: Boolean(
        restaurantConnection?.instagram_account_id &&
          restaurantConnection?.instagram_access_token
      ),
      facebook: Boolean(
        restaurantConnection?.facebook_page_id &&
          restaurantConnection?.facebook_page_access_token
      ),
    };

    const disconnectedRequestedChannels = channels.filter(
      (channel) => !channelConnections[channel]
    );

    if (disconnectedRequestedChannels.length > 0) {
      return NextResponse.json(
        {
          error:
            disconnectedRequestedChannels.length === 1
              ? `${disconnectedRequestedChannels[0]} is not connected. Reconnect in Settings before publishing.`
              : "One or more selected channels are not connected. Reconnect in Settings before publishing.",
          code: "channel_not_connected",
          channel_connections: channelConnections,
        },
        { status: 400 }
      );
    }

    const backendResponse = await fetch(`${getBackendApiBaseUrl()}/studio/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.INTERNAL_API_KEY
          ? { "x-internal-api-key": process.env.INTERNAL_API_KEY }
          : {}),
      },
      body: JSON.stringify({
        projectId: id,
        channels,
      }),
    });

    const payload = await backendResponse.json().catch(() => ({}));

    if (!backendResponse.ok) {
      return NextResponse.json(
        {
          error: payload?.error || "Failed to queue publish",
          code: String(payload?.code || "").trim().toLowerCase() || "studio_publish_failed",
        },
        { status: backendResponse.status }
      );
    }

    await admin
      .from("social_video_projects")
      .update({
        status: "publishing",
        selected_channels: channels,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("restaurant_id", studioContext.context.restaurantId);

    return NextResponse.json({
      status: "queued",
      channels,
      jobId: payload.jobId,
      requestId: payload.requestId,
      code: "publish_queued",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio publish failed", error);
    return NextResponse.json(
      { error: "Internal server error", code: "studio_publish_failed" },
      { status: 500 }
    );
  }
}
