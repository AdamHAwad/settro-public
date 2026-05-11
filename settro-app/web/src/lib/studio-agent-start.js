const STUDIO_AGENT_RETRYABLE_ERROR_MESSAGE =
  "Studio Agent hit a temporary planning issue. Please try again.";
const DEFAULT_STARTUP_STALE_MS = 90_000;
const STUDIO_AGENT_STARTUP_STATUS_SET = new Set(["analyzing", "collecting"]);

function readPositiveInteger(value, fallback) {
  const parsed = Number.parseInt(String(value || ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const STUDIO_AGENT_STARTUP_STALE_MS = readPositiveInteger(
  process.env.STUDIO_AGENT_STARTUP_STALE_MS,
  DEFAULT_STARTUP_STALE_MS
);

export function toOptionalString(value) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

export function normalizeStudioAgentStartupStatus(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isStudioAgentStartupInProgressStatus(value) {
  return STUDIO_AGENT_STARTUP_STATUS_SET.has(
    normalizeStudioAgentStartupStatus(value)
  );
}

export function buildSeededQuestionAnswers(body = {}) {
  const businessObjective = toOptionalString(body?.businessObjective);
  const creativeMode =
    toOptionalString(body?.creativeMode) || toOptionalString(body?.tone);
  const tone = toOptionalString(body?.tone);
  const audience = toOptionalString(body?.audience);
  const platformFocus = toOptionalString(body?.platformFocus);
  const additionalNotes = toOptionalString(body?.additionalNotes);
  const refinementParts = [
    tone ? `Tone: ${tone}` : null,
    audience ? `Audience: ${audience}` : null,
    platformFocus ? `Platform focus: ${platformFocus}` : null,
    additionalNotes ? `Notes: ${additionalNotes}` : null,
  ].filter(Boolean);

  const questionAnswers = {};
  if (creativeMode) questionAnswers.creative_mode = creativeMode;
  if (businessObjective) questionAnswers.business_objective = businessObjective;
  if (tone) questionAnswers.tone = tone;
  if (audience) questionAnswers.audience = audience;
  if (platformFocus) questionAnswers.platform_focus = platformFocus;
  if (additionalNotes) questionAnswers.additional_notes = additionalNotes;
  if (refinementParts.length > 0) {
    questionAnswers.creative_refinement = refinementParts.join(" | ");
  }

  return questionAnswers;
}

export function buildSeededBriefSummary(questionAnswers = {}) {
  const lines = [
    questionAnswers.business_objective
      ? `Objective: ${questionAnswers.business_objective}`
      : null,
    questionAnswers.tone ? `Tone: ${questionAnswers.tone}` : null,
    questionAnswers.audience ? `Audience: ${questionAnswers.audience}` : null,
    questionAnswers.platform_focus
      ? `Platform focus: ${questionAnswers.platform_focus}`
      : null,
    questionAnswers.additional_notes
      ? `Notes: ${questionAnswers.additional_notes}`
      : null,
  ].filter(Boolean);

  return lines.length > 0 ? lines.join("\n") : null;
}

export function buildStudioAgentOwnerFacingErrorMessage(
  error,
  fallbackMessage
) {
  const errorCode =
    error && typeof error === "object" && "code" in error
      ? String(error.code || "").trim().toLowerCase()
      : "";
  const errorMessage =
    error instanceof Error ? error.message.trim().toLowerCase() : "";
  const combined = `${errorCode} ${errorMessage}`.trim();

  if (
    combined.includes("studio_agent_creative_plan") ||
    combined.includes("studio agent creative planner") ||
    combined.includes("openrouter creative planner")
  ) {
    return STUDIO_AGENT_RETRYABLE_ERROR_MESSAGE;
  }

  return error instanceof Error ? error.message : fallbackMessage;
}

export function buildStudioAgentStartupTranscript({
  projectId,
  restaurantId,
  seededBriefSummary,
  buildMessage,
}) {
  if (typeof buildMessage !== "function") {
    throw new Error("buildMessage is required to build the startup transcript");
  }

  return [
    buildMessage({
      projectId,
      restaurantId,
      role: "system",
      messageType: "status",
      content: "Analyzing image",
    }),
    buildMessage({
      projectId,
      restaurantId,
      role: "system",
      messageType: "status",
      content: "Planning concept",
    }),
    seededBriefSummary
      ? buildMessage({
          projectId,
          restaurantId,
          role: "user",
          messageType: "message",
          content: seededBriefSummary,
        })
      : null,
  ].filter(Boolean);
}

export function hasStudioAgentInteractiveMessage(messages) {
  return (Array.isArray(messages) ? messages : []).some((message) => {
    const role = String(message?.role || "").trim().toLowerCase();
    const type = String(message?.message_type || message?.messageType || "")
      .trim()
      .toLowerCase();

    if (role === "assistant") {
      return type === "message" || type === "action";
    }

    return role === "user" && type === "message";
  });
}

export function hasStudioAgentSuccessfulStartupSnapshot(project, messages) {
  return Boolean(
    project &&
      project.creative_package &&
      project.source_context_snapshot &&
      hasStudioAgentInteractiveMessage(messages)
  );
}

export function parseStudioAgentStatusUpdatedAt(value) {
  const iso = toOptionalString(value);
  if (!iso) return null;

  const timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function isStudioAgentStartupStale(
  value,
  now = Date.now(),
  staleMs = STUDIO_AGENT_STARTUP_STALE_MS
) {
  const timestamp = parseStudioAgentStatusUpdatedAt(value);
  if (!timestamp) return true;
  return now - timestamp >= staleMs;
}
