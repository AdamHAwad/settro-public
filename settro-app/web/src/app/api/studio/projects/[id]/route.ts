import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import type { StudioProject } from "@/lib/studio-types";
import { updateStoredPromptEnvelopeProjectTitle } from "@/lib/studio-templates";
import {
  buildStudioProjectResponse,
  ensureStudioProjectWebsiteDefaults,
  getStudioChannelConnections,
  getStudioContext,
  loadGenerationProgressByGenerationId,
  getStudioProjectForRestaurant,
  getStudioWebsiteImportState,
  isStudioEnabled,
  loadProjectAgentMessages,
  loadProjectRelations,
} from "../../_shared";
import { resolveStudioResponseGeneration } from "@/lib/studio-preview.mjs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const ALLOWED_CHANNELS = new Set(["instagram", "facebook"]);

function normalizeChannels(input: unknown): Array<"instagram" | "facebook"> {
  if (!Array.isArray(input)) return [];
  return [
    ...new Set(
      input
        .map((channel) => String(channel || "").trim().toLowerCase())
        .filter(
          (channel): channel is "instagram" | "facebook" =>
            ALLOWED_CHANNELS.has(channel)
        )
    ),
  ];
}

async function loadProjectResponseExtras(
  project: StudioProject,
  restaurantId: string,
  preloadedWebsiteImport: Awaited<ReturnType<typeof getStudioWebsiteImportState>> | null = null
) {
  const [
    { generationsByProject, publicationsByProject },
    agentMessagesByProject,
    channelConnections,
    loadedWebsiteImport,
  ] =
    await Promise.all([
      loadProjectRelations([project.id]),
      loadProjectAgentMessages([project.id]),
      getStudioChannelConnections(restaurantId),
      preloadedWebsiteImport
        ? Promise.resolve(preloadedWebsiteImport)
        : getStudioWebsiteImportState(restaurantId),
    ]);
  const websiteImport = loadedWebsiteImport;
  const lastGeneration = resolveStudioResponseGeneration(
    project,
    generationsByProject.get(project.id) || []
  );
  const generationProgressByGenerationId = await loadGenerationProgressByGenerationId([
    lastGeneration,
  ]);

  return {
    lastGeneration,
    generationProgress:
      generationProgressByGenerationId.get(lastGeneration?.id || "") ?? null,
    publications: publicationsByProject.get(project.id) || [],
    agentMessages: agentMessagesByProject.get(project.id) || [],
    channelConnections,
    websiteImport,
  };
}

export async function GET(_request: NextRequest, context: RouteContext) {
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

    const websiteImport = await getStudioWebsiteImportState(
      studioContext.context.restaurantId
    );
    const hydratedProject = await ensureStudioProjectWebsiteDefaults(
      project,
      websiteImport
    );

    return NextResponse.json({
      project: await buildStudioProjectResponse({
        project: hydratedProject,
        ...(await loadProjectResponseExtras(
          hydratedProject,
          studioContext.context.restaurantId,
          websiteImport
        )),
      }),
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio project GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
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
    const updates: Record<string, unknown> = {};

    if (body.prompt !== undefined) {
      return NextResponse.json(
        {
          error: "Prompt editing is disabled in Studio.",
          code: "unauthorized",
        },
        { status: 400 }
      );
    }

    if (body.caption !== undefined) {
      updates.caption = String(body.caption || "").trim();
    }

    if (body.title !== undefined) {
      const title = String(body.title || "").trim();
      if (!title) {
        return NextResponse.json(
          {
            error: "Project name cannot be empty.",
            code: "invalid_project_title",
          },
          { status: 400 }
        );
      }
      if (title.length > 60) {
        return NextResponse.json(
          {
            error: "Project name must be 60 characters or less.",
            code: "invalid_project_title",
          },
          { status: 400 }
        );
      }
      try {
        updates.prompt = updateStoredPromptEnvelopeProjectTitle(
          existingProject.prompt,
          title
        );
      } catch (error) {
        console.error("Failed updating Studio project title", error);
        return NextResponse.json(
          {
            error: "Project name could not be saved.",
            code: "invalid_project_state",
          },
          { status: 500 }
        );
      }
    }

    if (body.selected_channels !== undefined) {
      const rawChannels = Array.isArray(body.selected_channels)
        ? body.selected_channels
        : [];
      const channels = normalizeChannels(rawChannels);
      if (rawChannels.length > 0 && channels.length === 0) {
        return NextResponse.json(
          {
            error: "Select at least one valid channel.",
            code: "invalid_channel_selection",
          },
          { status: 400 }
        );
      }
      updates.selected_channels = channels;
    }

    if (Object.keys(updates).length === 0) {
      const websiteImport = await getStudioWebsiteImportState(
        studioContext.context.restaurantId
      );
      const hydratedProject = await ensureStudioProjectWebsiteDefaults(
        existingProject,
        websiteImport
      );
      return NextResponse.json({
        project: await buildStudioProjectResponse({
          project: hydratedProject,
          ...(await loadProjectResponseExtras(
            hydratedProject,
            studioContext.context.restaurantId,
            websiteImport
          )),
        }),
      });
    }

    updates.updated_at = new Date().toISOString();

    const admin = createAdminClient();
    const { data: project, error } = await admin
      .from("social_video_projects")
      .update(updates)
      .eq("id", id)
      .eq("restaurant_id", studioContext.context.restaurantId)
      .select("*")
      .single();

    if (error || !project) {
      console.error("Failed updating studio project", error);
      return NextResponse.json(
        { error: "Failed to update project" },
        { status: 500 }
      );
    }

    const websiteImport = await getStudioWebsiteImportState(
      studioContext.context.restaurantId
    );
    const hydratedProject = await ensureStudioProjectWebsiteDefaults(
      project as unknown as StudioProject,
      websiteImport
    );

    return NextResponse.json({
      project: await buildStudioProjectResponse({
        project: hydratedProject,
        ...(await loadProjectResponseExtras(
          hydratedProject,
          studioContext.context.restaurantId,
          websiteImport
        )),
      }),
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio project PATCH failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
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

    const admin = createAdminClient();
    const { error } = await admin
      .from("social_video_projects")
      .delete()
      .eq("id", id)
      .eq("restaurant_id", studioContext.context.restaurantId);

    if (error) {
      console.error("Failed deleting studio project", error);
      return NextResponse.json(
        { error: "Failed to delete project" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, projectId: id });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio project DELETE failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
