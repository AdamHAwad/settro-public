import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import {
  buildCreativePackage,
  buildStudioAgentMessage,
  planConversation,
  rankCreativePlaybookStrategies,
} from "@/lib/studio-agent";
import { isStudioAgentStartupInProgressStatus } from "@/lib/studio-agent-start";
import {
  appendStudioAgentMessages,
  enrichStudioAgentProjectResponse,
  loadStudioAgentProjectBundle,
  logStudioDirectorLifecycle,
  updateStudioAgentProject,
} from "@/lib/studio-agent-server";
import type { StudioAgentMessage } from "@/lib/studio-types";
import {
  buildStudioAgentOwnerFacingError,
  getStudioContext,
  isStudioEnabled,
} from "../../../../_shared";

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

function findLastQuestionId(messages: StudioAgentMessage[]) {
  const reversed = [...messages].reverse();
  for (const message of reversed) {
    const questionId = String(message?.question_id || "").trim();
    if (questionId) return questionId;
  }
  return null;
}

function mergeQuestionAnswers(currentAnswers: Record<string, unknown>, questionId: string, reply: string) {
  const nextAnswers = { ...currentAnswers };
  nextAnswers[questionId] = reply;
  return nextAnswers;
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
    const body = await request.json().catch(() => ({}));
    const reply = String(body?.text || body?.message || "").trim();
    const explicitQuestionId = String(body?.questionId || "").trim() || null;

    if (!reply) {
      return NextResponse.json(
        { error: "Message is required", code: "message_required" },
        { status: 400 }
      );
    }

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
    const restaurantContextSnapshot = parseLooseJson(
      (bundle.project as { source_context_snapshot?: unknown }).source_context_snapshot
    );

    if (!creativePackage || !restaurantContextSnapshot) {
      return NextResponse.json(
        {
          error: "Start the Studio agent before sending messages.",
          code: "studio_agent_not_started",
        },
        { status: 409 }
      );
    }

    const questionId =
      explicitQuestionId ||
      findLastQuestionId(bundle.agentMessages) ||
      "creative_refinement";
    const questionAnswers = mergeQuestionAnswers(
      (creativePackage.question_answers || {}) as Record<string, unknown>,
      questionId,
      reply
    );
    const selectedCreativeMode =
      typeof questionAnswers.creative_mode === "string"
        ? questionAnswers.creative_mode
        : null;

    const imageAnalysis = creativePackage.image_analysis || null;
    const trendSignals = creativePackage.trend_signals || null;
    const rankedStrategies = rankCreativePlaybookStrategies({
      imageAnalysis,
      trendSignals,
      selectedCreativeMode,
    } as any);
    const nextCreativePackage = await buildCreativePackage({
      existingCreativePackage: {
        ...creativePackage,
        question_answers: questionAnswers,
      },
      restaurantContextSnapshot,
      imageAnalysis,
      trendSignals,
      rankedStrategies,
      projectHistory: bundle.projectHistory,
      performancePriors: bundle.performancePriors,
      capabilityNotes: bundle.capabilityNotes,
      metaInsightsAvailable: bundle.metaInsightsAvailable,
      recentMessages: [
        ...bundle.agentMessages,
        {
          role: "user",
          content: reply,
        },
      ],
    } as any);
    const conversation = await planConversation({
      creativePackage: nextCreativePackage,
      imageAnalysis,
      restaurantContextSnapshot,
      rankedStrategies,
    } as any);
    logStudioDirectorLifecycle("agent_message_planned", {
      projectId: bundle.project.id,
      route: "agent/message",
      creativePackage: nextCreativePackage,
      assistantMetadata: conversation.assistant_message.metadata,
    });

    const persistedProject = await updateStudioAgentProject({
      admin: bundle.admin,
      projectId: bundle.project.id,
      restaurantId: bundle.project.restaurant_id,
      updates: {
        agent_status: conversation.ready_to_generate
          ? "ready_to_generate"
          : "collecting",
        agent_error_code: null,
        agent_error_message: null,
        agent_error_retryable: null,
        agent_status_updated_at: new Date().toISOString(),
        creative_package: {
          ...nextCreativePackage,
          ready_to_generate: conversation.ready_to_generate,
        },
        updated_at: new Date().toISOString(),
      },
    });

    const appendedMessages = [
      buildStudioAgentMessage({
        projectId: bundle.project.id,
        restaurantId: bundle.project.restaurant_id,
        role: "user",
        messageType: "message",
        content: reply,
        questionId,
      } as any),
      buildStudioAgentMessage({
        projectId: bundle.project.id,
        restaurantId: bundle.project.restaurant_id,
        role: "assistant",
        messageType: conversation.ready_to_generate ? "action" : "message",
        content: conversation.assistant_message.content,
        chips: conversation.assistant_message.chips,
        questionId: conversation.assistant_message.question_id,
        actionId: conversation.assistant_message.action_id,
        actionLabel: conversation.assistant_message.action_label,
        metadata: conversation.assistant_message.metadata,
      } as any),
      ...(conversation.ready_to_generate
        ? [
            buildStudioAgentMessage({
              projectId: bundle.project.id,
              restaurantId: bundle.project.restaurant_id,
              role: "system",
              messageType: "status",
              content: "Ready to generate",
            } as any),
          ]
        : []),
    ];

    await appendStudioAgentMessages({
      admin: bundle.admin,
      messages: appendedMessages,
    });

    return NextResponse.json({
      project: await enrichStudioAgentProjectResponse({
        ...bundle,
        project: persistedProject,
        agentMessages: [...bundle.agentMessages, ...appendedMessages],
      }),
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio agent message failed", error);
    return NextResponse.json(
      {
        error: buildStudioAgentOwnerFacingError(
          error,
          "Failed to update Studio agent conversation"
        ),
        code: "studio_agent_message_failed",
      },
      { status: 500 }
    );
  }
}
