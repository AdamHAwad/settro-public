import type { StudioProject, StudioPublication, StudioQuotaState } from "@/lib/studio-types";

/* ── Status badge class ── */

export function statusClass(status: StudioProject["status"]) {
  if (status === "ready" || status === "published") {
    return "badge badge-success";
  }
  if (status === "failed") {
    return "badge badge-error";
  }
  if (status === "generating" || status === "publishing") {
    return "badge badge-warning";
  }
  return "badge";
}

/* ── Generation status copy ── */

export function getGenerationStatusMessage(project: StudioProject | null): string | null {
  if (!project || project.status !== "generating") return null;

  const plan = project.last_generation?.storyboard_plan;
  const phase = String(plan?.current_phase || "").trim().toLowerCase();
  const currentShot = Number(plan?.current_shot_index || 0);
  const shotCount = Number(plan?.current_shot_count || 3);

  if (phase === "generating_shot" && currentShot > 0) {
    return `Creating clip ${Math.min(currentShot, shotCount)} of ${shotCount}`;
  }

  if (phase === "assembling") {
    return "Stitching clips together into your final reel";
  }

  if (phase === "generating_multishot") {
    return "Creating all 3 video clips (3 seconds each)";
  }

  if (phase === "retrying_text_artifacts") {
    return "Cleaning up video quality (almost done)";
  }

  return "Creating your 9-second reel";
}

/* ── Error code extraction ── */

export function extractErrorCode(payload: unknown): string | null {
  const value =
    typeof payload === "object" && payload
      ? (payload as { code?: unknown }).code
      : null;
  if (!value) return null;
  return String(value).trim().toLowerCase() || null;
}

/* ── View-model derivations (new) ── */

export type EditorPhase = "source" | "generate" | "publish";

/**
 * Derives the active editor phase from a guided state.
 * Returns the phase that the user should be working in right now.
 */
export function phaseFromGuidedState(guidedState: {
  activeStepId: string;
  steps: Array<{ id: string; status: string }>;
}): EditorPhase {
  const id = guidedState.activeStepId;
  if (id === "publish") return "publish";
  if (id === "generate") return "generate";
  return "source";
}

/**
 * Compact quota display string.
 */
export function formatQuotaLabel(quota: StudioQuotaState | null): string {
  if (!quota) return "";
  return `${quota.used}/${quota.weeklyCap} used`;
}

/**
 * Extracts platform permalink URLs from successful publications.
 */
export function publicationLinks(
  publications: StudioPublication[] | undefined | null
): Array<{ channel: string; url: string }> {
  if (!Array.isArray(publications)) return [];
  return publications
    .filter(
      (pub) =>
        pub.status === "succeeded" &&
        pub.platform_permalink &&
        typeof pub.platform_permalink === "string"
    )
    .map((pub) => ({
      channel: pub.channel,
      url: pub.platform_permalink as string,
    }));
}

/**
 * Derive a human-readable source badge label.
 */
export function sourceBadgeLabel(entryImageSource: string | null | undefined): string {
  if (entryImageSource === "website_import" || entryImageSource === "activation_candidate") {
    return "Website image";
  }
  return "Uploaded";
}
