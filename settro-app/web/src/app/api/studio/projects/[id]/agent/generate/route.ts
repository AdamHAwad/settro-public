import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import { buildStudioAgentMessage } from "@/lib/studio-agent";
import { isStudioAgentStartupInProgressStatus } from "@/lib/studio-agent-start";
import { isCurrentSeedanceAgenticCanon } from "@/lib/studio-seedance-compiler";
import {
  appendStudioAgentMessages,
  enrichStudioAgentProjectResponse,
  loadStudioAgentProjectBundle,
  logStudioDirectorLifecycle,
  updateStudioAgentProject,
} from "@/lib/studio-agent-server";
import { getStudioContext, isStudioEnabled } from "../../../../_shared";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function parseLooseJson(value: unknown) {
  if (!value) return null;
  if (typeof value === "object") return value as Record<string, unknown>;
  if (typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function POST(_request: NextRequest, context: RouteContext) {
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

    if (studioContext.context.quota.used >= studioContext.context.quota.weeklyCap) {
      return NextResponse.json(
        {
          error: `Weekly studio quota reached (${studioContext.context.quota.used}/${studioContext.context.quota.weeklyCap}).`,
          code: "quota_exceeded",
          quota: studioContext.context.quota,
        },
        { status: 429 }
      );
    }

    const { id } = await context.params;
    const bundle = await loadStudioAgentProjectBundle({
      projectId: id,
      restaurantId: studioContext.context.restaurantId,
    });

    if (!bundle) {
      return NextResponse.json(
        { error: "Project not found", code: "project_not_found" },
        { status: 404 }
      );
    }

    if (bundle.project.status === "generating" || bundle.project.status === "publishing") {
      return NextResponse.json(
        { error: "Project is already processing. Please wait.", code: "project_busy" },
        { status: 409 }
      );
    }

    if (isStudioAgentStartupInProgressStatus(bundle.project.agent_status)) {
      return NextResponse.json(
        {
          error: "Studio Agent is still starting. Please wait for the first reply.",
          code: "studio_agent_start_in_progress",
        },
        { status: 409 }
      );
    }

    const creativePackage = parseLooseJson(
      (bundle.project as { creative_package?: unknown }).creative_package
    );
    const selectedConcept = parseLooseJson(creativePackage?.selected_concept);
    const capabilityFlags = parseLooseJson(creativePackage?.capability_flags);
    const planningCanon = parseLooseJson(creativePackage?.seedance_planning_canon);
    const generationPackage = parseLooseJson(creativePackage?.generation_package);
    const generationPrompt = String(generationPackage?.main_prompt || "").trim();
    const currentCanonVersion = isCurrentSeedanceAgenticCanon({
      canon: planningCanon,
      generationPackage,
    });

    if (
      !creativePackage?.ready_to_generate ||
      !planningCanon?.compiler_version ||
      !currentCanonVersion ||
      planningCanon?.needs_clarification === true ||
      !generationPrompt
    ) {
      logStudioDirectorLifecycle("agent_generate_rejected_stale_canon", {
        projectId: bundle.project.id,
        route: "agent/generate",
        creativePackage,
        assistantMetadata: {
          compiler_version: String(planningCanon?.compiler_version || "").trim() || null,
          planner_version: String(planningCanon?.planner_version || "").trim() || null,
          render_strategy: String(generationPackage?.render_strategy || "").trim() || null,
        },
      });
      return NextResponse.json(
        {
          error: "The Studio agent is not ready to generate yet.",
          code: "studio_agent_not_ready",
        },
        { status: 409 }
      );
    }

    const currentOverlayTemplateConfig =
      parseLooseJson(
        (bundle.project as { overlay_template_config?: unknown })
          .overlay_template_config
      ) || {};

    const persistedProject = await updateStudioAgentProject({
      admin: bundle.admin,
      projectId: bundle.project.id,
      restaurantId: bundle.project.restaurant_id,
      updates: {
        caption: String(bundle.project.caption || "").trim(),
        overlay_text: String(
          creativePackage.overlay_headline_draft ||
            bundle.project.overlay_text ||
            ""
        ).trim(),
        overlay_template_config: {
          ...currentOverlayTemplateConfig,
          headline_text: String(
            creativePackage.overlay_headline_draft ||
              currentOverlayTemplateConfig.headline_text ||
              bundle.project.overlay_text ||
              ""
          ).trim(),
          supporting_text: String(
            creativePackage.overlay_supporting_draft ||
              currentOverlayTemplateConfig.supporting_text ||
              ""
          ).trim(),
        },
        status: "generating",
        agent_status: "generating",
        updated_at: new Date().toISOString(),
      },
    });
    logStudioDirectorLifecycle("agent_generate_queued", {
      projectId: bundle.project.id,
      route: "agent/generate",
      creativePackage,
      assistantMetadata: {
        selected_concept_id: String(selectedConcept?.id || "").trim() || null,
        needs_clarification: false,
        history_used: Boolean(capabilityFlags?.performance_data_available),
        research_used: Boolean(capabilityFlags?.trend_research_available),
      },
    });

    const statusMessages = [
      buildStudioAgentMessage({
        projectId: bundle.project.id,
        restaurantId: bundle.project.restaurant_id,
        role: "system",
        messageType: "status",
        content: "Generating",
      } as any),
      buildStudioAgentMessage({
        projectId: bundle.project.id,
        restaurantId: bundle.project.restaurant_id,
        role: "system",
        messageType: "status",
        content: "Finalizing",
      } as any),
    ];

    await appendStudioAgentMessages({
      admin: bundle.admin,
      messages: statusMessages,
    });

    const backendResponse = await fetch(`${getBackendApiBaseUrl()}/studio/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.INTERNAL_API_KEY
          ? { "x-internal-api-key": process.env.INTERNAL_API_KEY }
          : {}),
      },
      body: JSON.stringify({
        projectId: id,
      }),
    });

    const payload = await backendResponse.json().catch(() => ({}));

    if (!backendResponse.ok) {
      return NextResponse.json(
        {
          error: payload?.error || "Failed to queue generation",
          code: String(payload?.code || "").trim().toLowerCase() || "project_busy",
        },
        { status: backendResponse.status }
      );
    }

    return NextResponse.json({
      status: "queued",
      jobId: payload.jobId,
      requestId: payload.requestId,
      project: await enrichStudioAgentProjectResponse({
        ...bundle,
        project: persistedProject,
        agentMessages: [...bundle.agentMessages, ...statusMessages],
      }),
      quota: {
        ...studioContext.context.quota,
        plan: studioContext.context.plan,
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio agent generate failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to queue Studio agent generation",
        code: "studio_agent_generate_failed",
      },
      { status: 500 }
    );
  }
}
