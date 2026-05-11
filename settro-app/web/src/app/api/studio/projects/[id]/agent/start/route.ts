import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import { buildStudioAgentMessage } from "@/lib/studio-agent";
import type { StudioAgentMessage, StudioProject } from "@/lib/studio-types";
import {
  buildSeededBriefSummary,
  buildSeededQuestionAnswers,
  buildStudioAgentStartupTranscript,
  hasStudioAgentSuccessfulStartupSnapshot,
  isStudioAgentStartupInProgressStatus,
  toOptionalString,
} from "@/lib/studio-agent-start";
import {
  enrichStudioAgentProjectResponse,
  loadStudioAgentResponseBundle,
  replaceStudioAgentMessages,
  updateStudioAgentProject,
} from "@/lib/studio-agent-server";
import {
  buildStudioAgentOwnerFacingError,
  getStudioContext,
  isStudioEnabled,
} from "../../../../_shared";

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface RollbackState {
  admin: unknown;
  project: StudioProject;
  messages: StudioAgentMessage[];
}

interface BuildStudioAgentMessageInput {
  projectId: string;
  restaurantId: string;
  role: StudioAgentMessage["role"];
  content: string;
  messageType?: StudioAgentMessage["message_type"];
  chips?: string[];
  questionId?: string | null;
  actionId?: string | null;
  actionLabel?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: string | null;
}

const buildTypedStudioAgentMessage =
  buildStudioAgentMessage as unknown as (
    input: BuildStudioAgentMessageInput
  ) => StudioAgentMessage;

const STUDIO_AGENT_TRACE_MARKER = "🧭";

function logStudioAgentStartLifecycle(
  eventName: string,
  payload: Record<string, unknown> = {}
) {
  console.info(`${STUDIO_AGENT_TRACE_MARKER} Studio agent start lifecycle`, {
    event: String(eventName || "").trim() || "unknown",
    ...payload,
  });
}

function buildProjectRollbackUpdates(project: StudioProject) {
  return {
    agent_status: toOptionalString(project.agent_status) || "idle",
    agent_error_code: toOptionalString(project.agent_error_code),
    agent_error_message: toOptionalString(project.agent_error_message),
    agent_error_retryable:
      project.agent_error_retryable == null
        ? null
        : Boolean(project.agent_error_retryable),
    agent_status_updated_at: toOptionalString(project.agent_status_updated_at),
    creative_package:
      project.creative_package && typeof project.creative_package === "object"
        ? project.creative_package
        : null,
    source_context_snapshot:
      project.source_context_snapshot &&
      typeof project.source_context_snapshot === "object"
        ? project.source_context_snapshot
        : null,
    entry_image_source: toOptionalString(project.entry_image_source),
    updated_at: toOptionalString(project.updated_at) || new Date().toISOString(),
  };
}

async function enqueueStudioAgentStartup(params: {
  projectId: string;
  locale: string;
  startupToken: string;
  restoreAgentStatus: string;
  seededQuestionAnswers: Record<string, string>;
  seededBriefSummary: string | null;
  selectedCreativeMode: string | null;
}) {
  const response = await fetch(`${getBackendApiBaseUrl()}/studio/agent/start`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.INTERNAL_API_KEY
        ? { "x-internal-api-key": process.env.INTERNAL_API_KEY }
        : {}),
    },
    body: JSON.stringify(params),
    cache: "no-store",
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload?.error || "Failed to queue startup job");
  }

  return payload;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const requestId = randomUUID();
  const startedAtMs = Date.now();
  let rollbackState: RollbackState | null = null;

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
    const body = await request.json().catch(() => ({}));
    const restart = Boolean(body?.restart);
    const locale = String(body?.locale || "en-US").trim() || "en-US";
    const seededQuestionAnswers: Record<string, string> = {
      ...buildSeededQuestionAnswers(body),
    };
    const selectedCreativeMode =
      typeof seededQuestionAnswers.creative_mode === "string"
        ? seededQuestionAnswers.creative_mode
        : null;
    const seededBriefSummary = buildSeededBriefSummary(seededQuestionAnswers);

    logStudioAgentStartLifecycle("received", {
      request_id: requestId,
      project_id: id,
      restaurant_id: studioContext.context.restaurantId,
      restart,
      locale,
      seeded_answer_keys: Object.keys(seededQuestionAnswers),
    });

    const bundle = await loadStudioAgentResponseBundle({
      projectId: id,
      restaurantId: studioContext.context.restaurantId,
    });

    if (!bundle) {
      return NextResponse.json(
        { error: "Project not found", code: "project_not_found" },
        { status: 404 }
      );
    }

    const currentProject = bundle.project;
    const currentMessages = Array.isArray(bundle.agentMessages)
      ? bundle.agentMessages
      : [];
    const hasSuccessfulSnapshot = hasStudioAgentSuccessfulStartupSnapshot(
      currentProject,
      currentMessages
    );
    const preserveExistingResult = restart && hasSuccessfulSnapshot;

    if (isStudioAgentStartupInProgressStatus(currentProject.agent_status)) {
      logStudioAgentStartLifecycle("startup_already_in_progress", {
        request_id: requestId,
        project_id: id,
        restaurant_id: studioContext.context.restaurantId,
        elapsed_ms: Date.now() - startedAtMs,
      });
      return NextResponse.json({
        project: await enrichStudioAgentProjectResponse(bundle),
      });
    }

    if (!toOptionalString(currentProject.input_image_path)) {
      return NextResponse.json(
        {
          error: "Upload a food image before starting the Studio agent.",
          code: "input_image_missing",
        },
        { status: 400 }
      );
    }

    if (!restart && hasSuccessfulSnapshot) {
      logStudioAgentStartLifecycle("returned_existing_transcript", {
        request_id: requestId,
        project_id: id,
        restaurant_id: studioContext.context.restaurantId,
        existing_message_count: currentMessages.length,
        elapsed_ms: Date.now() - startedAtMs,
      });
      return NextResponse.json({
        project: await enrichStudioAgentProjectResponse(bundle),
      });
    }

    rollbackState = {
      admin: bundle.admin,
      project: { ...currentProject },
      messages: currentMessages.map((message) => ({ ...message })),
    };

    const startupToken = new Date().toISOString();
    const restoreAgentStatus = preserveExistingResult
      ? toOptionalString(currentProject.agent_status) || "ready_to_generate"
      : "idle";

    const persistedProject = await updateStudioAgentProject({
      admin: bundle.admin,
      projectId: String(currentProject.id),
      restaurantId: String(currentProject.restaurant_id),
      expectedUpdatedAt: toOptionalString(currentProject.updated_at),
      updates: {
        agent_status: "analyzing",
        agent_error_code: null,
        agent_error_message: null,
        agent_error_retryable: null,
        agent_status_updated_at: startupToken,
        updated_at: startupToken,
        ...(preserveExistingResult
          ? {}
          : {
              creative_package: null,
              source_context_snapshot: null,
            }),
      },
    });

    if (!persistedProject) {
      const latestBundle = await loadStudioAgentResponseBundle({
        projectId: id,
        restaurantId: studioContext.context.restaurantId,
      });

      if (!latestBundle) {
        return NextResponse.json(
          { error: "Project not found", code: "project_not_found" },
          { status: 404 }
        );
      }

      logStudioAgentStartLifecycle("startup_claim_lost", {
        request_id: requestId,
        project_id: currentProject.id,
        restaurant_id: currentProject.restaurant_id,
        expected_updated_at: toOptionalString(currentProject.updated_at),
        latest_agent_status: toOptionalString(latestBundle.project.agent_status),
        latest_startup_token: toOptionalString(
          latestBundle.project.agent_status_updated_at
        ),
        latest_updated_at: toOptionalString(latestBundle.project.updated_at),
        elapsed_ms: Date.now() - startedAtMs,
      });

      return NextResponse.json({
        project: await enrichStudioAgentProjectResponse(latestBundle),
      });
    }

    const seededTranscript = preserveExistingResult
      ? currentMessages
      : buildStudioAgentStartupTranscript({
          projectId: String(currentProject.id),
          restaurantId: String(currentProject.restaurant_id),
          seededBriefSummary,
          buildMessage: (input: BuildStudioAgentMessageInput) =>
            buildTypedStudioAgentMessage(input),
        });

    if (!preserveExistingResult) {
      await replaceStudioAgentMessages({
        admin: bundle.admin,
        projectId: String(currentProject.id),
        messages: seededTranscript,
      });
    }

    await enqueueStudioAgentStartup({
      projectId: String(currentProject.id),
      locale,
      startupToken,
      restoreAgentStatus,
      seededQuestionAnswers,
      seededBriefSummary,
      selectedCreativeMode,
    });

    logStudioAgentStartLifecycle("queued", {
      request_id: requestId,
      project_id: currentProject.id,
      restaurant_id: currentProject.restaurant_id,
      preserve_existing_result: preserveExistingResult,
      transcript_count: seededTranscript.length,
      elapsed_ms: Date.now() - startedAtMs,
    });

    return NextResponse.json({
      project: await enrichStudioAgentProjectResponse({
        ...bundle,
        project: persistedProject,
        agentMessages: seededTranscript,
      }),
    });
  } catch (error) {
    if (rollbackState) {
      try {
        await updateStudioAgentProject({
          admin: rollbackState.admin as any,
          projectId: String(rollbackState.project.id),
          restaurantId: String(rollbackState.project.restaurant_id),
          updates: buildProjectRollbackUpdates(rollbackState.project),
        });
      } catch (rollbackError) {
        Sentry.captureException(rollbackError);
        logStudioAgentStartLifecycle("rollback_failed", {
          request_id: requestId,
          project_id: rollbackState.project.id,
          restaurant_id: rollbackState.project.restaurant_id,
          rollback_error:
            rollbackError instanceof Error
              ? rollbackError.message
              : "unknown_error",
          elapsed_ms: Date.now() - startedAtMs,
        });
      }
    }

    if (rollbackState) {
      try {
        await replaceStudioAgentMessages({
          admin: rollbackState.admin as any,
          projectId: String(rollbackState.project.id),
          messages: rollbackState.messages,
        });
      } catch (rollbackTranscriptError) {
        Sentry.captureException(rollbackTranscriptError);
      }
    }

    Sentry.captureException(error);
    logStudioAgentStartLifecycle("failed", {
      request_id: requestId,
      elapsed_ms: Date.now() - startedAtMs,
      error_message: error instanceof Error ? error.message : "unknown_error",
    });
    return NextResponse.json(
      {
        error: buildStudioAgentOwnerFacingError(
          error,
          "Failed to start Studio agent"
        ),
        code: "studio_agent_start_failed",
      },
      { status: 500 }
    );
  }
}
