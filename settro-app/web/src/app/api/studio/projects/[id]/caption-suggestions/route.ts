import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import {
  generateStudioCaptionSuggestions,
  readCachedStudioCaptionSuggestions,
} from "@/lib/studio-caption-suggestions.mjs";
import {
  loadStudioAgentProjectBundle,
  updateStudioAgentProject,
} from "@/lib/studio-agent-server";
import { getStudioContext, isStudioEnabled } from "../../../_shared";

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

export async function GET(_request: Request, context: RouteContext) {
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

    const creativePackage = parseLooseJson(
      (bundle.project as { creative_package?: unknown }).creative_package
    );

    if (!creativePackage?.question_answers) {
      return NextResponse.json(
        {
          error: "Studio caption suggestions are not ready yet.",
          code: "studio_caption_suggestions_not_ready",
        },
        { status: 409 }
      );
    }

    const cachedSuggestions = readCachedStudioCaptionSuggestions(creativePackage);
    if (cachedSuggestions.length > 0) {
      return NextResponse.json({ suggestions: cachedSuggestions });
    }

    const suggestions = await generateStudioCaptionSuggestions({
      project: {
        ...bundle.project,
        creative_package: creativePackage,
      },
      restaurant: bundle.restaurant,
      agentMessages: bundle.agentMessages,
    });

    await updateStudioAgentProject({
      admin: bundle.admin,
      projectId: bundle.project.id,
      restaurantId: bundle.project.restaurant_id,
      updates: {
        creative_package: {
          ...creativePackage,
          caption_suggestions: suggestions,
        },
        updated_at: new Date().toISOString(),
      },
    });

    return NextResponse.json({ suggestions });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Studio caption suggestions failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate Studio caption suggestions",
        code: "studio_caption_suggestions_failed",
      },
      { status: 500 }
    );
  }
}
