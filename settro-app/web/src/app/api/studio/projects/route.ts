import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import type { StudioProject } from "@/lib/studio-types";
import {
  buildStoredPromptEnvelope,
  DEFAULT_STUDIO_TEMPLATE_ID,
  normalizeStudioTemplateId,
} from "@/lib/studio-templates";
import {
  buildStudioProjectResponse,
  ensureStudioProjectWebsiteDefaults,
  getStudioChannelConnections,
  getStudioContext,
  getStudioWebsiteImportState,
  isStudioEnabled,
  loadGenerationProgressByGenerationId,
  loadProjectAgentMessages,
  loadProjectRelations,
} from "../_shared";
import { resolveStudioResponseGeneration } from "@/lib/studio-preview.mjs";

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

function normalizeCaption(value: unknown): string {
  return String(value || "").trim();
}

export async function GET() {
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

    const { context } = studioContext;
    const admin = createAdminClient();

    const { data: projects, error } = await admin
      .from("social_video_projects")
      .select("*")
      .eq("restaurant_id", context.restaurantId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      console.error("Failed fetching studio projects", error);
      return NextResponse.json(
        { error: "Failed to fetch studio projects" },
        { status: 500 }
      );
    }

    const projectRows = (projects || []) as unknown as StudioProject[];
    const projectIds = projectRows.map((project) => project.id);
    const [
      { generationsByProject, publicationsByProject },
      agentMessagesByProject,
      channelConnections,
      websiteImport,
    ] = await Promise.all([
      loadProjectRelations(projectIds),
      loadProjectAgentMessages(projectIds),
      getStudioChannelConnections(context.restaurantId),
      getStudioWebsiteImportState(context.restaurantId),
    ]);
    const hydratedProjects = await Promise.all(
      projectRows.map((project) =>
        ensureStudioProjectWebsiteDefaults(project, websiteImport)
      )
    );
    const lastGenerationByProject = new Map(
      hydratedProjects.map((project) => [
        project.id,
        resolveStudioResponseGeneration(
          project,
          generationsByProject.get(project.id) || []
        ),
      ])
    );
    const generationProgressByGenerationId = await loadGenerationProgressByGenerationId(
      [...lastGenerationByProject.values()]
    );

    const enriched = await Promise.all(
      hydratedProjects.map((project) =>
        buildStudioProjectResponse({
          project,
          lastGeneration: lastGenerationByProject.get(project.id) || null,
          generationProgress:
            generationProgressByGenerationId.get(
              lastGenerationByProject.get(project.id)?.id || ""
            ) ?? null,
          publications: publicationsByProject.get(project.id) || [],
          agentMessages: agentMessagesByProject.get(project.id) || [],
          channelConnections,
          websiteImport,
        })
      )
    );

    return NextResponse.json({
      projects: enriched,
      quota: {
        ...context.quota,
        plan: context.plan,
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio projects GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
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

    const { context } = studioContext;
    const admin = createAdminClient();
    const body = await request.json().catch(() => ({}));
    const templateId = normalizeStudioTemplateId(body?.template_id);
    const caption = normalizeCaption(body?.caption);
    const projectId = randomUUID();

    const { data: project, error } = await admin
      .from("social_video_projects")
      .insert({
        id: projectId,
        restaurant_id: context.restaurantId,
        created_by: context.userId,
        input_image_path: `${context.restaurantId}/${projectId}/input-pending.jpg`,
        prompt: buildStoredPromptEnvelope(templateId || DEFAULT_STUDIO_TEMPLATE_ID),
        caption,
        overlay_text: "",
        overlay_style: DEFAULT_OVERLAY_STYLE,
        selected_channels: ["instagram", "facebook"],
        status: "draft",
        agent_status: "idle",
        creative_package: null,
        source_context_snapshot: null,
        entry_image_source: null,
      })
      .select("*")
      .single();

    if (error || !project) {
      console.error("Failed creating studio project", error);
      return NextResponse.json(
        { error: "Failed to create studio project" },
        { status: 500 }
      );
    }

    const [channelConnections, websiteImport] = await Promise.all([
      getStudioChannelConnections(context.restaurantId),
      getStudioWebsiteImportState(context.restaurantId),
    ]);
    const hydratedProject = await ensureStudioProjectWebsiteDefaults(
      project as unknown as StudioProject,
      websiteImport
    );

    return NextResponse.json({
      project: await buildStudioProjectResponse({
        project: hydratedProject,
        lastGeneration: null,
        publications: [],
        agentMessages: [],
        channelConnections,
        websiteImport,
      }),
      quota: {
        ...context.quota,
        plan: context.plan,
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio projects POST failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
