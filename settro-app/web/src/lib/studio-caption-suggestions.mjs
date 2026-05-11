import { applyOpenRouterModelParameters } from "./openrouter-gpt54.js";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_STUDIO_CAPTION_MODEL = "openai/gpt-5.4-mini";

const PSYCHOLOGY_GUIDANCE = Object.freeze({
  jobs_to_be_done:
    "focus on the diner outcome, not generic praise or food adjectives alone",
  curse_of_knowledge:
    "use fifth-grade reading level words and short sentences a new customer can grasp fast",
  present_bias:
    "make the reward feel immediate with words like tonight, today, or right now when truthful",
  framing_effect:
    "phrase ideas in a simple positive way instead of abstract marketing language",
  paradox_of_choice:
    "give exactly four distinct options and keep each one short",
  scarcity_urgency:
    "use gentle urgency only when the goal is actually limited-time or seasonal",
  status_quo_bias:
    "reduce friction with easy next steps like dm us or order tonight when the goal is orders",
  liking_similarity:
    "sound warm and friendly, like a neighborhood spot talking to regular people",
});

function normalizeText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripJsonCodeFence(value) {
  let text = normalizeText(value);
  if (text.startsWith("```json")) {
    text = text.slice(7);
  } else if (text.startsWith("```")) {
    text = text.slice(3);
  }
  if (text.endsWith("```")) {
    text = text.slice(0, -3);
  }
  return text.trim();
}

function extractOpenRouterMessageContent(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === "string") {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part?.type === "text") return String(part.text || "");
        return "";
      })
      .join("\n")
      .trim();
  }
  return "";
}

function getOpenRouterHeaders(appTitle, apiKey) {
  return {
    Authorization: `Bearer ${String(apiKey || "").trim()}`,
    "Content-Type": "application/json",
    "HTTP-Referer":
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.BASE_URL ||
      "http://localhost:3001",
    "X-Title": appTitle,
  };
}

function buildDishReference(creativePackage) {
  const imageAnalysis = creativePackage?.image_analysis || null;
  const raw = normalizeText(
    imageAnalysis?.dish_type || imageAnalysis?.subject_name
  )
    .toLowerCase()
    .replace(/\bat\s+.+$/i, "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .trim();

  if (!raw) return "";

  return raw.split(" ").filter(Boolean).slice(0, 5).join(" ");
}

function detectGoalType(creativePackage) {
  const answers = creativePackage?.question_answers || {};
  const intentSummary = normalizeText(
    creativePackage?.user_intent_contract?.intent_summary
  );
  const haystack = [
    intentSummary,
    answers.business_objective,
    answers.creative_refinement,
    creativePackage?.concept_summary,
  ]
    .map((value) => normalizeText(value).toLowerCase())
    .filter(Boolean)
    .join(" ");

  if (
    /\blimited\b|\bshort time\b|\bfor a bit\b|\bseasonal\b|\bspecial\b|\bnew item\b|\bnew menu\b|\blaunch\b|\bdrop\b|\blto\b/.test(
      haystack
    )
  ) {
    return "limited_time";
  }

  if (
    /\border\b|\bdm\b|\bpickup\b|\bdelivery\b|\bonline\b|\bapp\b|\bcall\b/.test(
      haystack
    )
  ) {
    return "orders";
  }

  if (
    /\bdine\b|\bguests\b|\bcome in\b|\bcome by\b|\bvisit\b|\bfoot traffic\b|\bin store\b/.test(
      haystack
    )
  ) {
    return "dine_in";
  }

  return "cravings";
}

function selectApplicablePsychology(goalType) {
  const core = [
    "jobs_to_be_done",
    "curse_of_knowledge",
    "present_bias",
    "framing_effect",
    "paradox_of_choice",
  ];

  if (goalType === "limited_time") {
    return [...core, "scarcity_urgency"];
  }

  if (goalType === "orders") {
    return [...core, "status_quo_bias"];
  }

  if (goalType === "dine_in") {
    return [...core, "liking_similarity"];
  }

  return core;
}

function normalizeRecentChat(agentMessages) {
  return (Array.isArray(agentMessages) ? agentMessages : [])
    .filter((message) => message?.role !== "system")
    .slice(-6)
    .map((message) => ({
      role: normalizeText(message?.role),
      content: normalizeText(message?.content),
    }))
    .filter((message) => message.role && message.content);
}

/**
 * @param {{
 *   project: any,
 *   restaurant?: any,
 *   agentMessages?: Array<any>,
 * }} input
 */
export function buildStudioCaptionSuggestionContext({
  project,
  restaurant,
  agentMessages = [],
}) {
  const creativePackage = project?.creative_package || null;
  const goalType = detectGoalType(creativePackage);
  const psychologyModels = selectApplicablePsychology(goalType);

  return {
    goalType,
    psychologyModels,
    dishReference: buildDishReference(creativePackage),
    restaurantName: normalizeText(restaurant?.name),
    businessObjective: normalizeText(
      creativePackage?.question_answers?.business_objective
    ),
    creativeRefinement: normalizeText(
      creativePackage?.user_intent_contract?.intent_summary ||
      creativePackage?.question_answers?.creative_refinement
    ),
    conceptSummary: normalizeText(creativePackage?.concept_summary),
    imageSummary: normalizeText(creativePackage?.image_analysis?.summary),
    recentChat: normalizeRecentChat(agentMessages),
  };
}

const SALESY_PATTERN =
  /\b(?:exclusive|premium|conversion|leverage|maximize|optimized|roi|limited offer|act now|hurry now)\b/i;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

export function normalizeStudioCaptionSuggestions(values) {
  const seen = new Set();
  const output = [];

  for (const value of Array.isArray(values) ? values : []) {
    const normalized = normalizeText(value)
      .toLowerCase()
      .replace(/[.!?]+$/g, "")
      .trim();

    if (
      !normalized ||
      normalized.length > 40 ||
      normalized.includes("#") ||
      SALESY_PATTERN.test(normalized) ||
      seen.has(normalized)
    ) {
      continue;
    }

    seen.add(normalized);
    output.push(normalized);

    if (output.length >= 4) {
      break;
    }
  }

  return output;
}

export function readCachedStudioCaptionSuggestions(creativePackage) {
  const suggestions = normalizeStudioCaptionSuggestions(
    creativePackage?.caption_suggestions || []
  );
  const emojiCount = suggestions.filter((suggestion) => EMOJI_PATTERN.test(suggestion)).length;

  if (suggestions.length !== 4) {
    return [];
  }

  if (emojiCount !== 2) {
    return [];
  }

  return suggestions;
}

async function completeStudioCaptionSuggestionsJson({
  context,
  fetchImpl = fetch,
  model = String(
    process.env.STUDIO_CAPTION_SUGGESTION_MODEL ||
      process.env.STUDIO_AGENT_MODEL ||
      DEFAULT_STUDIO_CAPTION_MODEL
  ).trim(),
}) {
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured for Studio caption suggestions");
  }

  const psychologyRules = context.psychologyModels.map((key) => ({
    key,
    guidance: PSYCHOLOGY_GUIDANCE[key],
  }));

  const systemPrompt = [
    "You write tiny caption suggestion chips for restaurant reel publishing.",
    "Return strict JSON only.",
    "Write exactly 4 suggestions.",
    "Every suggestion must be lowercase.",
    "Use a fifth-grade reading level.",
    "Keep each suggestion short and sweet.",
    "No professional, corporate, or sales-y language.",
    "No hashtags.",
    "Exactly 2 of the 4 suggestions should include one relevant emoji at the end if it fits the goal. The other 2 should have no emoji.",
    "Use only the applicable marketing psychology rules provided by the user context.",
    JSON.stringify({
      suggestions: ["string", "string", "string", "string"],
    }),
  ].join("\n");

  const userPrompt = [
    `goal type: ${context.goalType}`,
    `restaurant: ${context.restaurantName || "restaurant unavailable"}`,
    `dish: ${context.dishReference || "dish unavailable"}`,
    `business objective: ${context.businessObjective || "not provided"}`,
    `creative refinement: ${context.creativeRefinement || "none"}`,
    `concept summary: ${context.conceptSummary || "none"}`,
    `image summary: ${context.imageSummary || "none"}`,
    `recent chat: ${JSON.stringify(context.recentChat)}`,
    `applicable psychology: ${JSON.stringify(psychologyRules)}`,
    "Additional output rules:",
    "- make the suggestions easy for everyday diners to understand fast",
    "- prefer specific dish or action wording over vague hype",
    "- if the goal is limited_time, use gentle urgency only because the item is actually limited-time",
    "- if the goal is orders, reduce friction with easy next-step wording",
    "- if the goal is dine_in, keep the tone warm and neighborly",
    "- do not mention marketing concepts, campaigns, conversions, funnels, or strategy",
  ].join("\n");

  const response = await fetchImpl(OPENROUTER_API_URL, {
    method: "POST",
    headers: getOpenRouterHeaders("Settro Studio Caption Suggestions", apiKey),
    body: JSON.stringify(applyOpenRouterModelParameters({
      model,
      temperature: 0.5,
      max_tokens: 300,
      messages: [
        {
          role: "system",
          content: [{ type: "text", text: systemPrompt }],
        },
        {
          role: "user",
          content: [{ type: "text", text: userPrompt }],
        },
      ],
    })),
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`OpenRouter caption suggestion error ${response.status}: ${details}`);
  }

  const payload = await response.json();
  const content = extractOpenRouterMessageContent(payload);
  if (!content) {
    throw new Error("Studio caption suggestion planner returned an empty response");
  }

  const parsed = JSON.parse(stripJsonCodeFence(content));
  const suggestions = normalizeStudioCaptionSuggestions(parsed?.suggestions || []);
  const emojiCount = suggestions.filter((suggestion) => EMOJI_PATTERN.test(suggestion)).length;

  if (suggestions.length !== 4) {
    throw new Error("Studio caption suggestion planner returned the wrong number of usable suggestions");
  }

  if (emojiCount !== 2) {
    throw new Error("Studio caption suggestion planner returned the wrong emoji mix");
  }

  return suggestions;
}

/**
 * @param {{
 *   project: any,
 *   restaurant?: any,
 *   agentMessages?: Array<any>,
 *   completionFn?: (input: { context: any }) => Promise<string[]>,
 * }} input
 */
export async function generateStudioCaptionSuggestions({
  project,
  restaurant,
  agentMessages = [],
  completionFn = completeStudioCaptionSuggestionsJson,
}) {
  const context = buildStudioCaptionSuggestionContext({
    project,
    restaurant,
    agentMessages,
  });

  return completionFn({
    context,
  });
}
