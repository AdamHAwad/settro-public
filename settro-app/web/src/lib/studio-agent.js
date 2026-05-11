import { createHash, randomUUID } from "crypto";
import {
  applyOpenRouterModelParameters,
  isGpt54MiniModel,
} from "./openrouter-gpt54.js";
import {
  buildConceptSummaryFromSeedanceCanon,
  buildSeedanceGenerationPackage,
  buildShotPlanFromSeedanceCanon,
  compileSeedancePromptFromCanon,
  SEEDANCE_COMPILER_VERSION,
  SEEDANCE_PLANNER_VERSION,
  SEEDANCE_RENDER_STRATEGY,
  validateSeedancePlanningResponse,
} from "./studio-seedance-compiler.js";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_STUDIO_AGENT_MODEL = "openai/gpt-5.4-mini";
const DEFAULT_TREND_LOOKUP_TIMEOUT_MS = 2500;
const DEFAULT_LOCALE = "en-US";
const STUDIO_AGENT_GENERATE_ACTION = "generate";
const INITIAL_CREATIVE_DIRECTOR_MAX_COMPLETION_TOKENS = 4800;
const REPAIR_CREATIVE_DIRECTOR_MAX_COMPLETION_TOKENS = 6400;

const CREATIVE_MODE_OPTIONS = Object.freeze([
  { id: "punchy_fast", label: "Punchy Fast" },
  { id: "luxe_premium", label: "Luxe Premium" },
  { id: "asmr_texture", label: "ASMR Texture" },
  { id: "heat_action", label: "Heat Action" },
  { id: "trend_chasing", label: "Trend-Chasing" },
  { id: "surprise_me", label: "Surprise Me" },
]);

const CREATIVE_MODE_LABEL_TO_ID = new Map(
  CREATIVE_MODE_OPTIONS.map((option) => [
    option.label.trim().toLowerCase(),
    option.id,
  ])
);

const CREATIVE_MODE_ID_TO_LABEL = new Map(
  CREATIVE_MODE_OPTIONS.map((option) => [option.id, option.label])
);

const CREATIVE_MODE_TO_PLAYBOOK = Object.freeze({
  punchy_fast: "fast_cut_hype",
  luxe_premium: "luxe_premium_macro",
  asmr_texture: "asmr_texture",
  heat_action: "heat_and_sizzle",
  trend_chasing: "trend_chasing",
});

const CREATIVE_MODE_KEYWORD_RULES = Object.freeze({
  punchy_fast: [
    /\bpunchy\b/i,
    /\bfast\b/i,
    /\bquick(?:er)?\b/i,
    /\bsnapp(?:y|ier)\b/i,
    /\bhigh[- ]energy\b/i,
    /\bscroll[- ]stopp/i,
  ],
  luxe_premium: [
    /\bluxe\b/i,
    /\bpremium\b/i,
    /\bcinematic\b/i,
    /\belevated\b/i,
    /\bluxury\b/i,
    /\bpolished\b/i,
    /\brefined\b/i,
  ],
  asmr_texture: [
    /\basmr\b/i,
    /\btexture\b/i,
    /\bsensory\b/i,
    /\bmacro\b/i,
    /\bcrunch(?:y)?\b/i,
    /\bcrispy?\b/i,
    /\bgooey\b/i,
  ],
  heat_action: [
    /\bheat\b/i,
    /\bhot\b/i,
    /\bsizzle\b/i,
    /\bgrill(?:ed|ing)?\b/i,
    /\bchar(?:red)?\b/i,
    /\bfire\b/i,
    /\bmotion\b/i,
    /\baction\b/i,
  ],
  trend_chasing: [
    /\btrend/i,
    /\bviral\b/i,
    /\bfeed\b/i,
    /\btiktok\b/i,
    /\breels?\b/i,
    /\bsocial\b/i,
  ],
  surprise_me: [
    /\bsurprise me\b/i,
    /\btrust you\b/i,
    /\bdealer'?s choice\b/i,
    /\byou choose\b/i,
    /\byour call\b/i,
  ],
});

const STUDIO_DIRECTOR_SCHEMA_VERSION = "settro.studio.director.v2";
const STUDIO_AGENT_MESSAGE_ROLES = new Set(["assistant", "user", "system"]);
const STUDIO_AGENT_MESSAGE_TYPES = new Set(["message", "status", "action"]);

const INTERNAL_PLAYBOOKS = Object.freeze({
  fast_cut_hype: {
    label: "Fast-Cut Hype",
    cues: [
      "rapid hook in under one second",
      "tight macro angle changes",
      "aggressive sensory escalation",
      "hard cut pacing with premium polish",
    ],
    music: "percussive bass hits with crisp transient accents",
  },
  luxe_premium_macro: {
    label: "Luxe Premium Macro",
    cues: [
      "slow premium camera glide",
      "micro texture detail",
      "controlled highlight rolloff",
      "expensive tabletop-ad finish",
    ],
    music: "minimal cinematic pulse with airy luxury texture",
  },
  asmr_texture: {
    label: "ASMR Texture",
    cues: [
      "crisp texture isolate",
      "close-mic implied crunch and drag moments",
      "micro steam and glaze details",
      "tactile lingering frames",
    ],
    music: "subtle tactile clicks and low thump rhythm",
  },
  heat_and_sizzle: {
    label: "Heat and Sizzle",
    cues: [
      "heat bloom impact beat",
      "steam burst moments",
      "gloss under active motion",
      "fire-to-plate energy curve",
    ],
    music: "driving pulse with rising heat-build energy",
  },
  sauce_action: {
    label: "Sauce Action",
    cues: [
      "viscous sauce ribbon moment",
      "gloss emphasis",
      "finish-pour payoff",
      "clean appetite trigger on viscosity",
    ],
    music: "sleek rhythmic build with a clean drop",
  },
  cheese_pull: {
    label: "Cheese Pull",
    cues: [
      "molten reveal setup",
      "elastic stretch peak",
      "long-tension payoff",
      "heat plus indulgence lock",
    ],
    music: "tight pulse with indulgent dramatic rise",
  },
  texture_rain: {
    label: "Texture Rain",
    cues: [
      "sprinkle or crumble particle fall",
      "contrast between soft base and crisp topper",
      "slow texture impact capture",
      "macro glide to finish",
    ],
    music: "crisp percussive taps with airy lift",
  },
  hero_reveal: {
    label: "Hero Reveal",
    cues: [
      "hero plate lock-off",
      "clean reveal motion",
      "premium restaurant context",
      "conversion-focused appetite close",
    ],
    music: "cinematic rise into a confident resolved hit",
  },
  trend_chasing: {
    label: "Trend Chasing",
    cues: [
      "scroll-stopping first half-second",
      "high sensory contrast",
      "pacing modeled on current food-ad cuts",
      "novel but plausible food motion",
    ],
    music: "trend-forward beat with punchy sync points",
  },
});

function normalizeText(value, fallback = "") {
  const normalized = String(value || "").replace(/\s+/g, " ").trim();
  return normalized || fallback;
}

function toSentence(value, fallback = "") {
  return normalizeText(value, fallback).replace(/[. ]+$/g, "");
}

function toSentenceFragment(value, fallback = "") {
  const sentence = toSentence(value, fallback).replace(/[!?]+$/g, "");
  return sentence.replace(/^(A|An|The)\b/, (match) => match.toLowerCase());
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function roundTenth(value) {
  return Number(Number(value || 0).toFixed(1));
}

function uniqueStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of Array.isArray(values) ? values : []) {
    const normalized = normalizeText(value);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function validationErrorsRequireLargerPlannerBudget(validationErrors) {
  return safeArray(validationErrors).some(
    (error) =>
      normalizeText(error?.code) === "schema_invalid" &&
      /completion limit/i.test(normalizeText(error?.message))
  );
}

function getCreativeDirectorMaxCompletionTokens({
  attempt,
  validationErrors = [],
}) {
  if (
    attempt === "repair" &&
    validationErrorsRequireLargerPlannerBudget(validationErrors)
  ) {
    return REPAIR_CREATIVE_DIRECTOR_MAX_COMPLETION_TOKENS;
  }

  return INITIAL_CREATIVE_DIRECTOR_MAX_COMPLETION_TOKENS;
}

function parseJson(value) {
  if (!value) return null;
  if (typeof value === "object") {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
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

function extractOpenRouterContentText(value) {
  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => extractOpenRouterContentText(item))
      .filter(Boolean)
      .join("\n");
  }

  if (!value || typeof value !== "object") {
    return "";
  }

  if (typeof value.text === "string") {
    return value.text;
  }

  if (value.text) {
    return extractOpenRouterContentText(value.text);
  }

  if (value.content) {
    return extractOpenRouterContentText(value.content);
  }

  if (typeof value.value === "string") {
    return value.value;
  }

  return "";
}

function describePayloadValueType(value) {
  if (Array.isArray(value)) {
    return "array";
  }
  if (value === null) {
    return "null";
  }
  return typeof value;
}

function listObjectKeys(value, limit = 10) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }
  return Object.keys(value).slice(0, limit);
}

function summarizeUsageStats(usage) {
  if (!usage || typeof usage !== "object") {
    return null;
  }

  const promptTokens = Number(usage.prompt_tokens);
  const completionTokens = Number(usage.completion_tokens);
  const totalTokens = Number(usage.total_tokens);

  return {
    prompt_tokens: Number.isFinite(promptTokens) ? promptTokens : null,
    completion_tokens: Number.isFinite(completionTokens) ? completionTokens : null,
    total_tokens: Number.isFinite(totalTokens) ? totalTokens : null,
  };
}

function extractOpenRouterMessageContent(payload) {
  const choice = payload?.choices?.[0];
  const candidates = [
    choice?.message?.content,
    choice?.message?.output_text,
  ];

  for (const candidate of candidates) {
    const content = extractOpenRouterContentText(candidate).trim();
    if (content) {
      return content;
    }
  }

  return "";
}

function buildOpenRouterPayloadDiagnostics(payload, extractedContent = "") {
  const choice = payload?.choices?.[0];
  const message = choice?.message;
  const messageContent = message?.content;

  return {
    response_id: normalizeText(payload?.id) || null,
    model: normalizeText(payload?.model) || null,
    object: normalizeText(payload?.object) || null,
    choices_length: Array.isArray(payload?.choices) ? payload.choices.length : 0,
    payload_keys: listObjectKeys(payload),
    first_choice_keys: listObjectKeys(choice),
    message_keys: listObjectKeys(message),
    finish_reason: normalizeText(choice?.finish_reason) || null,
    message_content_type: describePayloadValueType(messageContent),
    message_content_part_types: Array.isArray(messageContent)
      ? messageContent.slice(0, 8).map((part) => normalizeText(part?.type) || describePayloadValueType(part))
      : [],
    message_output_text_type: describePayloadValueType(message?.output_text),
    message_text_type: describePayloadValueType(message?.text),
    choice_text_type: describePayloadValueType(choice?.text),
    top_level_output_text_type: describePayloadValueType(payload?.output_text),
    top_level_output_type: describePayloadValueType(payload?.output),
    nested_response_output_text_type: describePayloadValueType(
      payload?.response?.output_text
    ),
    nested_response_output_type: describePayloadValueType(payload?.response?.output),
    extracted_content_length: extractedContent.length,
    usage: summarizeUsageStats(payload?.usage),
  };
}

function buildContentHash(value) {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  return createHash("sha256").update(normalized).digest("hex").slice(0, 16);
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

function normalizeCreativeMode(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (!normalized) return null;
  if (CREATIVE_MODE_LABEL_TO_ID.has(normalized)) {
    return CREATIVE_MODE_LABEL_TO_ID.get(normalized) || null;
  }
  const canonical = normalized.replace(/[^a-z0-9]+/g, "_");
  if (CREATIVE_MODE_ID_TO_LABEL.has(canonical)) {
    return canonical;
  }
  let bestMatch = null;
  let bestScore = 0;
  for (const [modeId, rules] of Object.entries(CREATIVE_MODE_KEYWORD_RULES)) {
    const score = rules.reduce(
      (total, rule) => total + (rule.test(normalized) ? 1 : 0),
      0
    );
    if (score > bestScore) {
      bestScore = score;
      bestMatch = modeId;
    }
  }
  if (bestMatch && bestScore > 0) {
    return bestMatch;
  }
  return null;
}

function creativeModeLabelFromId(value) {
  const normalized = normalizeCreativeMode(value);
  return normalized ? CREATIVE_MODE_ID_TO_LABEL.get(normalized) || null : null;
}

function normalizeConversationAnswers(value) {
  const input =
    value && typeof value === "object" ? value : {};
  return Object.fromEntries(
    Object.entries(input)
      .map(([key, currentValue]) => [normalizeText(key), normalizeText(currentValue)])
      .filter(([key, currentValue]) => key && currentValue)
  );
}

function normalizeSummarySentence(value, fallback) {
  return `${toSentence(value, fallback)}.`;
}

function normalizeQuestionKey(value) {
  const normalized = normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_");
  return normalized || null;
}

function chooseTopMenuHighlights(menuData, limit = 6) {
  const items = [];
  const menus = safeArray(menuData?.menus);

  for (const menu of menus) {
    for (const group of safeArray(menu?.groups)) {
      for (const item of safeArray(group?.items)) {
        const name = normalizeText(item?.name);
        if (!name) continue;
        const description = normalizeText(item?.description);
        items.push({
          name,
          description,
          category: normalizeText(group?.name),
        });
      }
    }
  }

  return items.slice(0, limit);
}

function summarizeChannelConnections(channelConnections) {
  const channels = [];
  if (channelConnections?.instagram) channels.push("Instagram");
  if (channelConnections?.facebook) channels.push("Facebook");
  if (channels.length === 0) return "No social channels connected yet";
  return `${channels.join(" + ")} connected`;
}

function getActivationCandidates(scrapedBrandData) {
  const activation = parseJson(scrapedBrandData)?.activation;
  return safeArray(activation?.food_image_candidates)
    .map((candidate) => {
      const imageUrl = normalizeText(candidate?.imageUrl || candidate?.url);
      if (!imageUrl) return null;
      return {
        image_url: imageUrl,
        source: normalizeText(candidate?.source, "website_scrape"),
        score: clampNumber(candidate?.score, 0, 1, 0.5),
        notes: uniqueStrings(candidate?.notes || []),
      };
    })
    .filter(Boolean);
}

export function buildRestaurantContextSnapshot({
  project,
  restaurant,
  menuCache,
  brandLogo,
  channelConnections,
}) {
  const scrapedBrandData = parseJson(restaurant?.scraped_brand_data) || {};
  const cuisineType =
    normalizeText(scrapedBrandData.cuisineType) ||
    normalizeText(scrapedBrandData.cuisine_type) ||
    "Restaurant";
  const brandVoice =
    normalizeText(scrapedBrandData.brandVoice) ||
    normalizeText(scrapedBrandData.brand_voice) ||
    "craveable and premium";
  const atmosphere =
    normalizeText(scrapedBrandData.atmosphere) ||
    normalizeText(scrapedBrandData.vibe) ||
    "casual dining";
  const menuHighlights = chooseTopMenuHighlights(menuCache?.menu_data, 6);
  const menuSummary = menuHighlights.length
    ? `Menu highlights: ${menuHighlights.map((item) => item.name).join(", ")}`
    : "Menu highlights unavailable";
  const channelSummary = summarizeChannelConnections(channelConnections);
  const brandLogoStatus = normalizeText(
    brandLogo?.brand_logo_status || restaurant?.brand_logo_status,
    "missing"
  );

  const summary = [
    normalizeSummarySentence(
      `${normalizeText(restaurant?.name, "Restaurant")} is a ${cuisineType.toLowerCase()} restaurant with a ${brandVoice} brand voice and ${atmosphere} atmosphere`,
      "Restaurant context is available"
    ),
    normalizeSummarySentence(menuSummary, "Menu highlights unavailable"),
    normalizeSummarySentence(channelSummary, "No social channels connected yet"),
  ].join(" ");

  return {
    project_id: normalizeText(project?.id),
    restaurant_id: normalizeText(restaurant?.id || project?.restaurant_id),
    restaurant_name: normalizeText(restaurant?.name, "Restaurant"),
    cuisine_type: cuisineType,
    brand_voice: brandVoice,
    atmosphere,
    website_url: normalizeText(restaurant?.existing_website_url),
    website_slug: normalizeText(restaurant?.website_slug),
    ordering_site_type: normalizeText(restaurant?.ordering_site_type),
    menu_highlights: menuHighlights,
    channel_connections: {
      instagram: Boolean(channelConnections?.instagram),
      facebook: Boolean(channelConnections?.facebook),
    },
    brand_logo: {
      status: brandLogoStatus,
      url: normalizeText(brandLogo?.brand_logo_url),
      source_url: normalizeText(
        brandLogo?.brand_logo_source_url || restaurant?.brand_logo_source_url
      ),
    },
    activation_candidates: getActivationCandidates(scrapedBrandData),
    summary,
  };
}

async function completeStudioAgentVisionJson({
  imageUrl,
  restaurantContext,
  fetchImpl = fetch,
  model = String(
    process.env.STUDIO_AGENT_MODEL || DEFAULT_STUDIO_AGENT_MODEL
  ).trim(),
}) {
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured for Studio agent analysis");
  }

  const systemPrompt = [
    "You are a restaurant food creative strategist.",
    "Analyze the provided food image and return only JSON.",
    "Be conservative. Do not hallucinate unsupported ingredients or scene details.",
    "Respect these safety assumptions: no faces, no in-frame text, no UI, and only plausible restaurant-food motion ideas.",
    "JSON shape:",
    JSON.stringify({
      subject_name: "string",
      dish_type: "string",
      cuisine_clues: ["string"],
      texture_signals: ["string"],
      plausible_motion_moments: ["string"],
      plating_style: "string",
      visual_risks: ["string"],
      confidence: 0.0,
      summary: "string",
    }),
  ].join("\n");

  const userPrompt = [
    `Restaurant context: ${normalizeText(restaurantContext?.summary, "No restaurant context supplied.")}`,
    "Return a strict JSON object only.",
    "Mention uncertainty explicitly in visual_risks and lower confidence when evidence is weak.",
  ].join("\n");
  const requestBody = applyOpenRouterModelParameters({
    model,
    temperature: 0.1,
    max_tokens: 900,
    messages: [
      {
        role: "system",
        content: [
          {
            type: "text",
            text: systemPrompt,
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: userPrompt,
          },
          {
            type: "image_url",
            image_url: {
              url: imageUrl,
            },
          },
        ],
      },
    ],
  });

  if (isGpt54MiniModel(model)) {
    requestBody.reasoning = {
      effort: "low",
    };
  }

  const response = await fetchImpl(OPENROUTER_API_URL, {
    method: "POST",
    headers: getOpenRouterHeaders("Settro Studio Agent", apiKey),
    body: JSON.stringify(requestBody),
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`OpenRouter vision error ${response.status}: ${details}`);
  }

  const payload = await response.json();
  const content = extractOpenRouterMessageContent(payload);
  if (!content) {
    console.error(
      "Studio agent vision empty response",
      buildOpenRouterPayloadDiagnostics(payload, content)
    );
    throw new Error("Studio agent vision analysis returned an empty response");
  }

  try {
    return JSON.parse(stripJsonCodeFence(content));
  } catch (error) {
    console.error("Studio agent vision invalid JSON", {
      ...buildOpenRouterPayloadDiagnostics(payload, content),
      content_preview: content.slice(0, 300),
    });
    throw error;
  }
}

export function normalizeStudioImageAnalysis(input, restaurantContext = null) {
  const subjectName =
    normalizeText(input?.subject_name) ||
    normalizeText(input?.dish_type) ||
    "featured dish";
  const dishType = normalizeText(input?.dish_type, subjectName);
  const cuisineClues = uniqueStrings(input?.cuisine_clues || [
    restaurantContext?.cuisine_type,
  ]);
  const textureSignals = uniqueStrings(input?.texture_signals || []);
  const motionMoments = uniqueStrings(input?.plausible_motion_moments || []);
  const platingStyle = normalizeText(input?.plating_style, "clean plated hero");
  const visualRisks = uniqueStrings(input?.visual_risks || []);
  const confidence = clampNumber(input?.confidence, 0, 1, 0.65);
  const summary = normalizeText(
    input?.summary,
    `${subjectName} with ${textureSignals[0] || "appetizing texture"} and ${platingStyle} plating`
  );

  return {
    subject_name: subjectName,
    dish_type: dishType,
    cuisine_clues: cuisineClues,
    texture_signals: textureSignals,
    plausible_motion_moments: motionMoments,
    plating_style: platingStyle,
    visual_risks: visualRisks,
    confidence: Number(confidence.toFixed(2)),
    summary,
  };
}

export async function analyzeStudioImage({
  imageUrl,
  restaurantContext,
  completionFn = completeStudioAgentVisionJson,
}) {
  const raw = await completionFn({
    imageUrl,
    restaurantContext,
  });
  return normalizeStudioImageAnalysis(raw, restaurantContext);
}

export function buildTrendCacheKey({
  cuisineKey,
  dishKey,
  creativeMode,
  locale = DEFAULT_LOCALE,
}) {
  return [
    normalizeText(cuisineKey, "restaurant").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    normalizeText(dishKey, "dish").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    normalizeCreativeMode(creativeMode) || "surprise_me",
    normalizeText(locale, DEFAULT_LOCALE).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  ].join(":");
}

export function createStudioTrendCacheAdapter(admin) {
  return {
    async get(cacheKey) {
      const { data, error } = await admin
        .from("studio_trend_cache")
        .select("*")
        .eq("cache_key", cacheKey)
        .maybeSingle();

      if (error) {
        throw new Error(`Failed to load Studio trend cache entry: ${error.message}`);
      }

      return data || null;
    },
    async set(entry) {
      const { error } = await admin
        .from("studio_trend_cache")
        .upsert(entry, { onConflict: "cache_key" });

      if (error) {
        throw new Error(`Failed to store Studio trend cache entry: ${error.message}`);
      }
    },
  };
}

function buildInternalTrendSignals({ imageAnalysis, selectedCreativeMode }) {
  const subjectName = normalizeText(
    imageAnalysis?.subject_name || imageAnalysis?.dish_type,
    "the dish"
  );
  const textureSignals = uniqueStrings(imageAnalysis?.texture_signals || []);
  const motionMoments = uniqueStrings(
    imageAnalysis?.plausible_motion_moments || []
  );
  const visualRisks = uniqueStrings(imageAnalysis?.visual_risks || []);
  const creativeModeId =
    normalizeCreativeMode(selectedCreativeMode) || "surprise_me";
  const strategySeed =
    INTERNAL_PLAYBOOKS[CREATIVE_MODE_TO_PLAYBOOK[creativeModeId] || "hero_reveal"];

  const signals = uniqueStrings([
    ...strategySeed.cues,
    textureSignals[0]
      ? `Lead with ${textureSignals[0].toLowerCase()} texture detail`
      : "Lead with texture-first appetite cues",
    motionMoments[0]
      ? `Use a plausible motion moment around ${motionMoments[0].toLowerCase()}`
      : "Use plausible kitchen or plating motion only",
    `Keep ${subjectName.toLowerCase()} visually continuous across every beat`,
  ]);

  const notes = uniqueStrings([
    "Controlled retrieval used internal playbook heuristics only.",
    visualRisks.length > 0
      ? `Watch visual risks: ${visualRisks.join(", ")}`
      : "No dominant visual risks surfaced in the internal playbook pass.",
  ]);

  return {
    signals,
    notes,
    strategy_seed: strategySeed.label,
  };
}

async function maybeRunLiveTrendLookup({
  liveLookupFn,
  imageAnalysis,
  selectedCreativeMode,
  locale,
  timeoutMs,
}) {
  if (typeof liveLookupFn !== "function") {
    return {
      attempted: false,
      signals: [],
      notes: [],
      retrieval_mode: "cache_only",
    };
  }

  let timer = null;
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("Live trend lookup timed out"));
      }, timeoutMs);
    });

    const result = await Promise.race([
      liveLookupFn({
        imageAnalysis,
        selectedCreativeMode,
        locale,
      }),
      timeoutPromise,
    ]);

    return {
      attempted: true,
      retrieval_mode: "live",
      signals: uniqueStrings(result?.signals || []),
      notes: uniqueStrings(result?.notes || []),
    };
  } catch (error) {
    return {
      attempted: true,
      retrieval_mode: "degraded",
      signals: [],
      notes: [
        `Live trend lookup failed (${normalizeText(error?.message, "unknown error")}); proceeding with the internal playbook only.`,
      ],
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchTrendSignals({
  imageAnalysis,
  selectedCreativeMode,
  locale = DEFAULT_LOCALE,
  cacheAdapter = null,
  liveLookupFn = null,
  timeoutMs = DEFAULT_TREND_LOOKUP_TIMEOUT_MS,
  now = new Date(),
}) {
  const creativeMode = normalizeCreativeMode(selectedCreativeMode) || "surprise_me";
  const cacheKey = buildTrendCacheKey({
    cuisineKey: imageAnalysis?.cuisine_clues?.[0] || "restaurant",
    dishKey: imageAnalysis?.dish_type || imageAnalysis?.subject_name || "dish",
    creativeMode,
    locale,
  });

  if (cacheAdapter?.get) {
    const cached = await cacheAdapter.get(cacheKey);
    const expiresAt = Date.parse(String(cached?.expires_at || ""));
    if (cached && Number.isFinite(expiresAt) && expiresAt > now.getTime()) {
      return {
        cache_key: cacheKey,
        locale,
        retrieval_mode: normalizeText(cached.retrieval_mode, "cache_hit"),
        signals: uniqueStrings(cached.signals || []),
        notes: uniqueStrings(cached.notes || []),
        cached: true,
      };
    }
  }

  const internal = buildInternalTrendSignals({
    imageAnalysis,
    selectedCreativeMode: creativeMode,
  });
  const live = await maybeRunLiveTrendLookup({
    liveLookupFn,
    imageAnalysis,
    selectedCreativeMode: creativeMode,
    locale,
    timeoutMs,
  });

  const retrievalMode =
    live.retrieval_mode === "live"
      ? "live"
      : live.attempted
        ? "degraded"
        : "cache_only";
  const combinedSignals = uniqueStrings([...internal.signals, ...live.signals]);
  const combinedNotes = uniqueStrings([...internal.notes, ...live.notes]);
  const expiresAt = new Date(now.getTime() + (24 * 60 * 60 * 1000)).toISOString();

  const result = {
    cache_key: cacheKey,
    locale,
    retrieval_mode: retrievalMode,
    signals: combinedSignals,
    notes: combinedNotes,
    cached: false,
  };

  if (cacheAdapter?.set) {
    await cacheAdapter.set({
      cache_key: cacheKey,
      cuisine_key: normalizeText(imageAnalysis?.cuisine_clues?.[0], "restaurant"),
      item_key: normalizeText(imageAnalysis?.dish_type || imageAnalysis?.subject_name, "dish"),
      creative_mode: creativeMode,
      locale,
      retrieval_mode: retrievalMode,
      signals: combinedSignals,
      notes: combinedNotes,
      expires_at: expiresAt,
    });
  }

  return result;
}

function strategyScoreFromImage({
  strategyId,
  imageAnalysis,
  selectedCreativeMode,
}) {
  const textures = safeArray(imageAnalysis?.texture_signals).join(" ").toLowerCase();
  const motions = safeArray(imageAnalysis?.plausible_motion_moments).join(" ").toLowerCase();
  const subject = normalizeText(
    imageAnalysis?.subject_name || imageAnalysis?.dish_type
  ).toLowerCase();

  let score = 0.45;

  if (
    strategyId === "heat_and_sizzle" &&
    /steam|sizzle|char|grill|hot|sear/.test(`${textures} ${motions} ${subject}`)
  ) {
    score += 0.35;
  }

  if (
    strategyId === "asmr_texture" &&
    /crisp|crunch|flake|gooey|sticky|gloss|texture/.test(textures)
  ) {
    score += 0.32;
  }

  if (
    strategyId === "sauce_action" &&
    /sauce|glaze|drizzle|viscous|gloss/.test(`${textures} ${motions} ${subject}`)
  ) {
    score += 0.28;
  }

  if (
    strategyId === "cheese_pull" &&
    /cheese|melt|gooey|stretch/.test(`${textures} ${motions} ${subject}`)
  ) {
    score += 0.3;
  }

  if (
    strategyId === "texture_rain" &&
    /sprinkle|crumb|sesame|flakes|dust/.test(`${motions} ${textures}`)
  ) {
    score += 0.26;
  }

  if (strategyId === "fast_cut_hype") {
    score += 0.12;
  }

  if (strategyId === "hero_reveal") {
    score += 0.1;
  }

  if (strategyId === "luxe_premium_macro") {
    score += 0.16;
  }

  if (strategyId === "trend_chasing") {
    score += 0.18;
  }

  const preferredPlaybook =
    CREATIVE_MODE_TO_PLAYBOOK[normalizeCreativeMode(selectedCreativeMode) || ""];
  if (preferredPlaybook && preferredPlaybook === strategyId) {
    score += 0.55;
  }

  return Number(Math.min(1.5, score).toFixed(2));
}

export function rankCreativePlaybookStrategies({
  imageAnalysis,
  trendSignals,
  selectedCreativeMode = null,
}) {
  const strategies = [
    "fast_cut_hype",
    "luxe_premium_macro",
    "heat_and_sizzle",
    "sauce_action",
    "cheese_pull",
    "texture_rain",
    "hero_reveal",
    "asmr_texture",
    "trend_chasing",
  ].map((strategyId) => {
    const playbook = INTERNAL_PLAYBOOKS[strategyId];
    const score = strategyScoreFromImage({
      strategyId,
      imageAnalysis,
      selectedCreativeMode,
    });
    return {
      id: strategyId,
      label: playbook?.label || strategyId,
      score,
      rationale: uniqueStrings([
        ...(playbook?.cues || []),
        ...(trendSignals?.signals || []).slice(0, 2),
      ]),
    };
  });

  return strategies.sort((left, right) => right.score - left.score);
}

function extractRecentUserDirections(messages) {
  return safeArray(messages)
    .filter((message) => normalizeText(message?.role).toLowerCase() === "user")
    .map((message) => normalizeText(message?.content))
    .filter(Boolean)
    .slice(-3);
}

function buildQuestionPrompt({
  content,
  questionId,
  chips = [],
  action = null,
  metadata = null,
}) {
  return {
    role: "assistant",
    message_type: action ? "action" : "message",
    content,
    question_id: questionId || null,
    chips,
    action_id: action?.id || null,
    action_label: action?.label || null,
    metadata: metadata && typeof metadata === "object" ? metadata : null,
  };
}

function hasPositiveFaceVisibilityRequest(intentText) {
  return /\b(?:show(?:ing)?\s+(?:a\s+)?(?:full\s+)?(?:visible\s+)?face|visible face|identifiable face)\b/i.test(
    intentText
  );
}

function hasBiteMomentRequest(intentText) {
  return /\bbite\b/i.test(intentText);
}

function buildConstraintDecisions({ intentText }) {
  const decisions = [];
  const wantsVisibleFace = hasPositiveFaceVisibilityRequest(intentText);
  const wantsNoVisibleFace =
    /\b(?:mouth only|not identifiable|unidentifiable|no full face|no face)\b/i.test(
      intentText
    );

  if (wantsVisibleFace && wantsNoVisibleFace) {
    decisions.push({
      instruction: "Human visibility direction",
      status: "modified",
      reason:
        "The user gave conflicting face-visibility instructions, so the agent requires clarification before changing the generation package.",
    });
  }
  if (/\b(?:mouth only|not identifiable|unidentifiable|no full face)\b/i.test(intentText)) {
    decisions.push({
      instruction: "Keep any diner presence not identifiable.",
      status: "preserved",
      reason: "The user explicitly requested a mouth-only or otherwise not-identifiable human moment.",
    });
  }
  if (hasBiteMomentRequest(intentText) && !wantsVisibleFace) {
    decisions.push({
      instruction:
        "If a bite is shown, frame it below the nose so only the mouth enters the shot.",
      status: "preserved",
      reason:
        "A bite moment is allowed, but diner framing should stay tightly cropped unless the user explicitly asks for visible faces.",
    });
  }
  return decisions;
}

function buildPolicyProfile({ intentText }) {
  const lowered = normalizeText(intentText).toLowerCase();
  const biteMomentRequested = hasBiteMomentRequest(lowered);
  const unidentifiableDinerOk =
    /\b(?:not identifiable|unidentifiable|mouth only|no full face|no face)\b/i.test(
      lowered
    );
  const explicitFaceAllowance =
    /\b(?:faces? allowed|show faces?|identifiable face(?:s)? ok)\b/i.test(lowered);
  const facesAllowed = explicitFaceAllowance && !unidentifiableDinerOk;
  const partialHumanOk =
    /\b(?:person|diner|bite|mouth|hand|hands|forearm)\b/i.test(lowered) ||
    unidentifiableDinerOk;
  const handsOnly =
    /\b(?:hands only|forearms only)\b/i.test(lowered) ||
    (partialHumanOk &&
      !facesAllowed &&
      !/\bmouth\b/i.test(lowered) &&
      !biteMomentRequested);
  const biteMouthOnly = biteMomentRequested && !facesAllowed;

  return {
    hands_only: handsOnly,
    partial_human_ok: partialHumanOk,
    bite_mouth_only: biteMouthOnly,
    unidentifiable_diner_ok: unidentifiableDinerOk,
    faces_allowed: facesAllowed,
  };
}

function buildDirectionKey(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/\b(?:actually|just|please|kind of|sort of)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitDirectionFragments(values) {
  const fragments = [];

  for (const value of Array.isArray(values) ? values : [values]) {
    const normalized = normalizeText(value);
    if (!normalized) continue;
    const parts = normalized
      .split(/\s*\|\s*|\n+/)
      .map((part) => normalizeText(part))
      .filter(Boolean);

    fragments.push(...(parts.length > 0 ? parts : [normalized]));
  }

  return fragments;
}

function dedupeDirectionFragments(values) {
  const seen = new Set();
  const result = [];

  for (const fragment of splitDirectionFragments(values)) {
    const key = buildDirectionKey(fragment);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(fragment);
  }

  return result;
}

function buildUserIntentContract({
  questionAnswers,
  recentMessages = [],
  imageAnalysis,
  restaurantContextSnapshot,
}) {
  const businessObjective = normalizeText(questionAnswers?.business_objective);
  const creativeRefinement = normalizeText(questionAnswers?.creative_refinement);
  const creativeMode = normalizeText(questionAnswers?.creative_mode);
  const recentUserDirections = extractRecentUserDirections(recentMessages);
  const orderedRecentUserDirections = dedupeDirectionFragments([
    ...[...recentUserDirections].reverse(),
    creativeRefinement,
  ]);
  const intentText = orderedRecentUserDirections.join(" ");
  const explicitWants = uniqueStrings([
    ...orderedRecentUserDirections,
    businessObjective ? `Goal: ${businessObjective}` : null,
  ]);
  const explicitAvoids = uniqueStrings([
    ...Array.from(intentText.matchAll(/\bno [^.!,;]+/gi)).map((match) => match[0]),
    /\bnot identifiable\b/i.test(intentText) ? "Keep any human moment not identifiable." : null,
  ]);
  const inferredPreferences = uniqueStrings([
    creativeMode ? `Creative prior: ${creativeMode}` : null,
    safeArray(imageAnalysis?.texture_signals)[0]
      ? `Protect ${safeArray(imageAnalysis?.texture_signals)[0].toLowerCase()} texture detail.`
      : null,
    normalizeText(restaurantContextSnapshot?.brand_voice)
      ? `Stay inside ${normalizeText(
          restaurantContextSnapshot?.brand_voice
        ).toLowerCase()} brand language.`
      : null,
  ]);
  const uncertainInferences = uniqueStrings([
    safeArray(imageAnalysis?.visual_risks)[0]
      ? `Watch ${safeArray(imageAnalysis?.visual_risks)[0].toLowerCase()} artifacts.`
      : null,
    !businessObjective ? "Business goal is inferred from restaurant context rather than explicitly specified." : null,
  ]);
  const intentSummary = normalizeText(
    [
      orderedRecentUserDirections[0],
      businessObjective ? `Goal: ${businessObjective}` : null,
    ]
      .filter(Boolean)
      .join(" "),
    businessObjective
      ? `Lead with a restaurant reel built to ${businessObjective.toLowerCase()}.`
      : `Lead with a strong restaurant reel for ${normalizeText(
          imageAnalysis?.subject_name || imageAnalysis?.dish_type,
          "the dish"
        ).toLowerCase()}.`
  );

  return {
    intent_summary: intentSummary,
    explicit_wants: explicitWants,
    explicit_avoids: explicitAvoids,
    inferred_preferences: inferredPreferences,
    uncertain_inferences: uncertainInferences,
    constraint_decisions: buildConstraintDecisions({ intentText }),
  };
}

function buildProjectMemory(projectHistory = []) {
  return {
    prior_projects: safeArray(projectHistory)
      .map((project) => ({
        project_id: normalizeText(project?.project_id || project?.id),
        title: normalizeText(project?.title, "Untitled Studio project"),
        prompt_title: normalizeText(project?.prompt_title) || null,
        concept_summary: normalizeText(project?.concept_summary),
        selected_concept_id: normalizeText(project?.selected_concept_id) || null,
        selected_concept_label: normalizeText(project?.selected_concept_label) || null,
        selected_creative_mode: normalizeText(project?.selected_creative_mode) || null,
        status: normalizeText(project?.status, "unknown"),
        updated_at: normalizeText(project?.updated_at) || null,
        last_generation_status:
          normalizeText(project?.last_generation_status) || null,
        last_generation_completed_at:
          normalizeText(project?.last_generation_completed_at) || null,
        publication_outcomes: safeArray(project?.publication_outcomes).map((outcome) => ({
          channel: normalizeText(outcome?.channel, "unknown"),
          status: normalizeText(outcome?.status, "unknown"),
          permalink: normalizeText(outcome?.permalink) || null,
        })),
      }))
      .filter((project) => project.project_id),
  };
}

function buildPerformancePriorList({
  performancePriors = [],
  projectMemory,
}) {
  const directPriors = safeArray(performancePriors)
    .map((prior) => ({
      kind: normalizeText(prior?.kind, "project_history"),
      signal: normalizeText(prior?.signal),
      confidence:
        normalizeText(prior?.confidence, "medium").toLowerCase() === "high"
          ? "high"
          : normalizeText(prior?.confidence, "medium").toLowerCase() === "low"
            ? "low"
            : "medium",
      source_project_ids: uniqueStrings(prior?.source_project_ids || []),
    }))
    .filter((prior) => prior.signal);

  if (directPriors.length > 0) {
    return directPriors;
  }

  const successfulProjects = safeArray(projectMemory?.prior_projects).filter((project) =>
    safeArray(project?.publication_outcomes).some(
      (outcome) => normalizeText(outcome?.status).toLowerCase() === "succeeded"
    )
  );

  return uniqueStrings(
    successfulProjects.map((project) => normalizeText(project?.concept_summary))
  )
    .slice(0, 2)
    .map((signal) => ({
      kind: "project_history",
      signal: `A recent published winner leaned into: ${signal}`,
      confidence: "medium",
      source_project_ids: successfulProjects
        .filter((project) => normalizeText(project?.concept_summary) === signal)
        .map((project) => normalizeText(project?.project_id))
        .filter(Boolean),
    }));
}

function buildTrendSnapshot({
  trendSignals,
  now = new Date(),
}) {
  const retrievalMode = normalizeText(trendSignals?.retrieval_mode, "cache_only");
  let source = "internal";

  if (retrievalMode === "live") {
    source = "live";
  } else if (retrievalMode.startsWith("cache")) {
    source = "cache";
  }

  const patterns = uniqueStrings(trendSignals?.signals || []);
  const notes = uniqueStrings(trendSignals?.notes || []);

  return {
    source,
    patterns,
    notes,
    queried_at: now.toISOString(),
    research_used: patterns.length > 0 || notes.length > 0,
  };
}

function buildCapabilityFlags({
  trendSnapshot,
  performancePriors,
  metaInsightsAvailable = false,
}) {
  return {
    performance_data_available: safeArray(performancePriors).length > 0,
    trend_research_available: Boolean(trendSnapshot?.research_used),
    meta_insights_available: Boolean(metaInsightsAvailable),
  };
}

function buildCapabilityNotes({
  capabilityNotes = [],
  trendSnapshot,
  metaInsightsAvailable = false,
}) {
  const notes = uniqueStrings(capabilityNotes);
  if (!trendSnapshot?.research_used) {
    notes.push(
      "Trend research did not yield a live external signal, so the Studio Director relied on internal playbook heuristics."
    );
  }
  if (!metaInsightsAvailable) {
    notes.push(
      "Meta performance enrichment is unavailable in this pass, so the Studio Director is using project history and publication outcomes only."
    );
  }
  return notes;
}

function deriveCreativeModeFromStrategy(strategyId) {
  if (strategyId === "luxe_premium_macro") return "luxe_premium";
  if (strategyId === "asmr_texture") return "asmr_texture";
  if (strategyId === "heat_and_sizzle" || strategyId === "sauce_action") {
    return "heat_action";
  }
  if (strategyId === "trend_chasing") return "trend_chasing";
  return "punchy_fast";
}

function resolveSelectedCreativeModeId({
  questionAnswers,
  userIntentContract,
  rankedStrategies,
}) {
  const intentText = normalizeText(userIntentContract?.intent_summary);
  return (
    normalizeCreativeMode(intentText) ||
    normalizeCreativeMode(questionAnswers?.creative_refinement) ||
    normalizeCreativeMode(questionAnswers?.creative_mode) ||
    deriveCreativeModeFromStrategy(rankedStrategies?.[0]?.id)
  );
}

function summarizeProjectHistoryForPlanner(projectMemory) {
  return safeArray(projectMemory?.prior_projects)
    .slice(0, 3)
    .map((project) => ({
      project_id: normalizeText(project?.project_id),
      title: normalizeText(project?.title),
      concept_summary: normalizeText(project?.concept_summary),
      selected_creative_mode: normalizeText(project?.selected_creative_mode),
      publication_outcomes: safeArray(project?.publication_outcomes)
        .filter((outcome) => normalizeText(outcome?.status).toLowerCase() === "succeeded")
        .map((outcome) => ({
          channel: normalizeText(outcome?.channel),
          status: normalizeText(outcome?.status),
        })),
    }))
    .filter((project) => project.project_id);
}

function summarizePerformancePriorsForPlanner(performancePriors) {
  return safeArray(performancePriors)
    .slice(0, 4)
    .map((prior) => ({
      kind: normalizeText(prior?.kind),
      signal: normalizeText(prior?.signal),
      confidence: normalizeText(prior?.confidence, "medium"),
      source_project_ids: uniqueStrings(prior?.source_project_ids || []),
    }))
    .filter((prior) => prior.signal);
}

function summarizeRankedStrategiesForPlanner(rankedStrategies) {
  return safeArray(rankedStrategies)
    .slice(0, 3)
    .map((strategy) => ({
      id: normalizeText(strategy?.id),
      label: normalizeText(strategy?.label),
      score: clampNumber(strategy?.score, 0, 2, 0),
      rationale: uniqueStrings(strategy?.rationale || []).slice(0, 4),
    }))
    .filter((strategy) => strategy.id);
}

const CREATIVE_DIRECTOR_RESPONSE_SCHEMA_NAME =
  "settro_seedance_planning_response";

function buildPlannerStringSchema(description, maxLength) {
  return {
    type: "string",
    description,
    maxLength,
  };
}

function buildPlannerStringArraySchema({
  description,
  itemDescription,
  maxItems,
  maxLength,
}) {
  return {
    type: "array",
    description,
    maxItems,
    items: buildPlannerStringSchema(itemDescription, maxLength),
  };
}

function buildCreativeDirectorConceptSchema() {
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "id",
      "label",
      "summary",
      "hook_strategy",
      "pacing_profile",
      "production_style",
      "platform_emphasis",
      "conversion_emphasis",
      "sensory_emphasis",
      "why_this_concept",
    ],
    properties: {
      id: buildPlannerStringSchema("Stable concept identifier.", 48),
      label: buildPlannerStringSchema(
        "Very short creative label, ideally 2-6 words.",
        48
      ),
      summary: buildPlannerStringSchema(
        "Compact concept summary in one short sentence.",
        180
      ),
      hook_strategy: buildPlannerStringSchema(
        "Terse hook approach for the opening beat.",
        100
      ),
      pacing_profile: buildPlannerStringSchema(
        "Compact pacing description.",
        72
      ),
      production_style: buildPlannerStringSchema(
        "Short production style phrase.",
        96
      ),
      platform_emphasis: buildPlannerStringSchema(
        "Short platform behavior emphasis.",
        96
      ),
      conversion_emphasis: buildPlannerStringSchema(
        "Short restaurant action emphasis.",
        96
      ),
      sensory_emphasis: buildPlannerStringSchema(
        "Short sensory focus phrase.",
        96
      ),
      why_this_concept: buildPlannerStringSchema(
        "Short reason this concept best fits the brief.",
        140
      ),
    },
  };
}

function buildCreativeDirectorConstraintAuditSchema() {
  return {
    type: "object",
    additionalProperties: false,
    required: ["instruction", "status", "reason"],
    properties: {
      instruction: buildPlannerStringSchema(
        "Important user instruction captured verbatim or near-verbatim.",
        160
      ),
      status: {
        type: "string",
        enum: ["preserved", "translated", "rejected"],
        description: "How the instruction was handled.",
      },
      reason: buildPlannerStringSchema(
        "Short explanation of how the instruction was handled.",
        160
      ),
    },
  };
}

function buildCreativeDirectorBeatSchema() {
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "beat_id",
      "start_sec",
      "end_sec",
      "shot_type",
      "action",
      "camera",
      "lens",
      "motion",
      "sensory_goal",
      "audio_cue",
      "continuity_note",
      "actor_visibility",
      "visible_cause",
      "state_anchor",
      "change_from_previous",
      "transition_to_next",
      "conversion_role",
    ],
    properties: {
      beat_id: buildPlannerStringSchema("Stable beat identifier.", 24),
      start_sec: {
        type: "number",
        description: "Beat start in seconds, rounded to tenths.",
      },
      end_sec: {
        type: "number",
        description: "Beat end in seconds, rounded to tenths.",
      },
      shot_type: buildPlannerStringSchema(
        "Terse shot type label.",
        72
      ),
      action: buildPlannerStringSchema(
        "Short subject and action description.",
        160
      ),
      camera: buildPlannerStringSchema(
        "Short camera direction.",
        120
      ),
      lens: buildPlannerStringSchema(
        "Short lens or focal-feel description.",
        80
      ),
      motion: buildPlannerStringSchema(
        "Short motion description.",
        120
      ),
      sensory_goal: buildPlannerStringSchema(
        "Short sensory target.",
        120
      ),
      audio_cue: buildPlannerStringSchema(
        "Short music or sync cue.",
        120
      ),
      continuity_note: buildPlannerStringSchema(
        "Short continuity guardrail.",
        140
      ),
      actor_visibility: {
        type: "string",
        enum: ["none", "hands_only", "mouth_only"],
        description:
          "Whether the beat shows no human actor, hands only, or a mouth-only bite framed below the nose.",
      },
      visible_cause: buildPlannerStringSchema(
        "Short visible cause of the food motion, or state explicitly that the beat is camera-only.",
        160
      ),
      state_anchor: buildPlannerStringSchema(
        "Short note describing what stays locked from the first frame in this beat.",
        160
      ),
      change_from_previous: buildPlannerStringSchema(
        "Short note naming the concrete visual change from the prior shot. Never just say tighter or closer.",
        160
      ),
      transition_to_next: buildPlannerStringSchema(
        "Short transition description into the next beat. Empty string only for the final beat.",
        120
      ),
      conversion_role: buildPlannerStringSchema(
        "Short conversion purpose.",
        120
      ),
    },
  };
}

function buildCreativeDirectorResponseFormat() {
  return {
    type: "json_schema",
    json_schema: {
      name: CREATIVE_DIRECTOR_RESPONSE_SCHEMA_NAME,
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: [
          "candidate_concepts",
          "selected_concept",
          "constraint_audit",
          "needs_clarification",
          "clarification_reason",
          "seedance_planning_canon",
        ],
        properties: {
          candidate_concepts: {
            type: "array",
            description:
              "One selected concept plus up to two alternate concepts.",
            minItems: 1,
            maxItems: 3,
            items: buildCreativeDirectorConceptSchema(),
          },
          selected_concept: buildCreativeDirectorConceptSchema(),
          constraint_audit: {
            type: "array",
            description:
              "Audit of how important user instructions were preserved or translated.",
            maxItems: 8,
            items: buildCreativeDirectorConstraintAuditSchema(),
          },
          needs_clarification: {
            type: "boolean",
            description:
              "Set true only when the user brief has a hard conflict that blocks planning.",
          },
          clarification_reason: buildPlannerStringSchema(
            "Empty string when clarification is not needed. Otherwise a short explanation of the blocking conflict.",
            220
          ),
          seedance_planning_canon: {
            type: "object",
            additionalProperties: false,
            required: [
              "compiler_version",
              "planner_version",
              "clip_mode",
              "first_frame_binding",
              "optimization_policy",
              "creative_mode",
              "restaurant_context",
              "subject",
              "continuity_locks",
              "realism_locks",
              "action_arc",
              "camera_language",
              "style_language",
              "production_target",
              "expansion_policy",
              "trend_informed_staging",
              "audio_direction",
              "concept",
              "overall_energy",
              "transition_rules",
              "primary_motion_motif",
              "human_interaction_mode",
              "visible_cause_rule",
              "hero_return_max_sec",
              "beats",
              "end_state",
              "hard_locks",
              "needs_clarification",
              "clarification_reason",
            ],
            properties: {
              compiler_version: {
                type: "string",
                const: SEEDANCE_COMPILER_VERSION,
                description: "Exact Settro compiler version.",
              },
              planner_version: {
                type: "string",
                const: SEEDANCE_PLANNER_VERSION,
                description: "Exact Settro planner version.",
              },
              clip_mode: {
                type: "string",
                const: "single_clip_image_to_video",
                description: "Clip mode for Studio Agent.",
              },
              first_frame_binding: buildPlannerStringSchema(
                "Provider-safe first-frame continuity instruction.",
                180
              ),
              optimization_policy: buildPlannerStringSchema(
                "Short optimization policy phrase.",
                96
              ),
              creative_mode: buildPlannerStringSchema(
                "Short creative mode label.",
                64
              ),
              restaurant_context: buildPlannerStringSchema(
                "Compact restaurant context sentence.",
                220
              ),
              subject: {
                type: "object",
                additionalProperties: false,
                required: [
                  "name",
                  "dish_type",
                  "plating_style",
                  "restaurant_name",
                ],
                properties: {
                  name: buildPlannerStringSchema("Hero dish name.", 80),
                  dish_type: buildPlannerStringSchema(
                    "Dish type or category.",
                    80
                  ),
                  plating_style: buildPlannerStringSchema(
                    "Short plating description.",
                    100
                  ),
                  restaurant_name: buildPlannerStringSchema(
                    "Restaurant name.",
                    80
                  ),
                },
              },
              continuity_locks: buildPlannerStringArraySchema({
                description: "Core continuity guardrails.",
                itemDescription: "Short continuity lock.",
                maxItems: 5,
                maxLength: 160,
              }),
              realism_locks: buildPlannerStringArraySchema({
                description: "Core realism guardrails.",
                itemDescription: "Short realism lock.",
                maxItems: 5,
                maxLength: 160,
              }),
              action_arc: {
                type: "object",
                additionalProperties: false,
                required: [
                  "summary",
                  "hook",
                  "pacing",
                  "goal",
                  "bite_human_framing",
                  "realism_lock",
                  "end_state_requirement",
                ],
                properties: {
                  summary: buildPlannerStringSchema(
                    "Short action arc summary.",
                    180
                  ),
                  hook: buildPlannerStringSchema(
                    "Short description of the opening hook.",
                    100
                  ),
                  pacing: buildPlannerStringSchema(
                    "Short pacing description.",
                    72
                  ),
                  goal: buildPlannerStringSchema(
                    "Short business goal phrase.",
                    96
                  ),
                  bite_human_framing: buildPlannerStringSchema(
                    "Short human-visibility instruction. Empty string if no human moment is used.",
                    120
                  ),
                  realism_lock: buildPlannerStringSchema(
                    "Short realism note for the action arc.",
                    120
                  ),
                  end_state_requirement: buildPlannerStringSchema(
                    "Short end-state requirement.",
                    120
                  ),
                },
              },
              camera_language: buildPlannerStringSchema(
                "Short camera-language summary for the whole clip.",
                140
              ),
              style_language: buildPlannerStringSchema(
                "Short style-language summary for the whole clip.",
                140
              ),
              production_target: buildPlannerStringSchema(
                "Short production target sentence fragment.",
                140
              ),
              expansion_policy: buildPlannerStringSchema(
                "Short expansion policy sentence fragment.",
                140
              ),
              trend_informed_staging: buildPlannerStringArraySchema({
                description:
                  "Translated staging cues derived from trend inputs, never copied verbatim.",
                itemDescription: "Short trend-informed staging phrase.",
                maxItems: 4,
                maxLength: 96,
              }),
              audio_direction: buildPlannerStringSchema(
                "Short music and sync direction.",
                140
              ),
              concept: buildPlannerStringSchema(
                "Lean provider-facing concept sentence with no restaurant recap.",
                180
              ),
              overall_energy: buildPlannerStringSchema(
                "Short energy statement that implies shot density and editorial aggression.",
                140
              ),
              transition_rules: {
                type: "object",
                additionalProperties: false,
                required: ["style", "pacing", "forbidden"],
                properties: {
                  style: buildPlannerStringSchema(
                    "Short transition-grammar summary.",
                    160
                  ),
                  pacing: buildPlannerStringSchema(
                    "Short transition-pacing rule.",
                    160
                  ),
                  forbidden: buildPlannerStringArraySchema({
                    description: "Transitions the clip should not use.",
                    itemDescription: "Short forbidden transition phrase.",
                    maxItems: 5,
                    maxLength: 80,
                  }),
                },
              },
              primary_motion_motif: buildPlannerStringSchema(
                "One repeated appetite action for the middle of the reel, grounded in the source image.",
                140
              ),
              human_interaction_mode: {
                type: "string",
                enum: ["none", "hands_only", "mouth_only"],
                description:
                  "How human interaction may appear across the clip.",
              },
              visible_cause_rule: buildPlannerStringSchema(
                "Short rule that every moving food beat must show its physical cause.",
                160
              ),
              hero_return_max_sec: {
                type: "number",
                description:
                  "Maximum total duration for any explicit return to the original hero composition. Use 1.0 unless the brief explicitly requires less.",
              },
              beats: {
                type: "array",
                description:
                  "Exact timed beats. High-energy clips should use 8 to 10 shots, balanced clips 6 to 8 shots, slow or luxe clips 5 to 6 shots. Never fewer than 5 shots.",
                minItems: 5,
                maxItems: 10,
                items: buildCreativeDirectorBeatSchema(),
              },
              end_state: buildPlannerStringSchema(
                "Short end-state description.",
                120
              ),
              hard_locks: buildPlannerStringArraySchema({
                description: "Additional hard locks not already covered elsewhere.",
                itemDescription: "Short hard lock.",
                maxItems: 6,
                maxLength: 160,
              }),
              needs_clarification: {
                type: "boolean",
                description:
                  "Mirror the top-level clarification requirement inside the canon.",
              },
              clarification_reason: buildPlannerStringSchema(
                "Empty string when clarification is not needed. Otherwise a short explanation of the blocking conflict.",
                220
              ),
            },
          },
        },
      },
    },
  };
}

function summarizePlannerRepairContext(previousResponse) {
  const rawText =
    typeof previousResponse === "string"
      ? previousResponse
      : JSON.stringify(previousResponse || null);
  const sanitizedText = stripJsonCodeFence(rawText);

  if (!sanitizedText) {
    return null;
  }

  return {
    response_hash: buildContentHash(sanitizedText),
    content_length: sanitizedText.length,
    preview: sanitizedText.slice(0, 500),
    suffix_preview:
      sanitizedText.length > 250 ? sanitizedText.slice(-250) : sanitizedText,
  };
}

function buildCreativeDirectorPlannerMessages({
  planningContext,
  attempt,
  validationErrors = [],
  previousResponse = null,
}) {
  const latestDirection = normalizeText(
    planningContext?.userIntentContract?.explicit_wants?.[0],
    planningContext?.userIntentContract?.intent_summary
  );
  const earlierDirections = uniqueStrings(
    safeArray(planningContext?.userIntentContract?.explicit_wants).slice(1)
  );
  const storedProjectDirectives = Object.fromEntries(
    Object.entries(planningContext?.priorAnswers || {})
      .filter(([, value]) => normalizeText(value))
      .slice(0, 8)
  );
  const repairContext = summarizePlannerRepairContext(previousResponse);
  const systemPrompt = [
    "You are Settro Studio Director, a maximally creative restaurant commercial director.",
    "You are not writing the provider prompt directly. You are authoring the canonical creative brief that will later compile into a lean Settro-owned Seedance production scaffold.",
    "Return strict JSON only. No markdown. No commentary.",
    "The response_format schema is the contract. Fill every required field and do not add any extra fields.",
    "Respect the precedence order exactly: latest user direction, earlier user directions, stored project directives, image facts, restaurant context, project history and performance priors, trend snapshot, internal priors.",
    "Invent concrete shot types, camera language, exact timed beats, staging, music feel, beat drops, and conversion logic with billion-dollar-value ambition.",
    "Push visual variety aggressively through reframes, editorial pacing, lens behavior, angle changes, transitions, and camera choreography.",
    "Every video must have at least 5 shots. High-energy clips should usually have 8 to 10 shots. Balanced clips should usually have 6 to 8 shots. Slow or luxe clips should usually have 5 to 6 shots.",
    "Do not let adjacent shots feel like the same angle with a slightly tighter crop. Each shot change must feel clearly distinct.",
    "Preserve realism, first-frame continuity, subject identity, restaurant plausibility, and all safety constraints.",
    "Build every brief around a clear arc: hook, one repeated middle motion program, and a premium resolve on the same hero dish.",
    "Choose one primary appetite action from the image analysis plausible_motion_moments, or justify a very close grounded variant that could happen from the first frame.",
    "For every beat, specify what changes, what stays locked from the first frame, the actor_visibility, the visible cause of the motion, the lens feel, and the transition into the next beat.",
    "Exact camera continuity is optional. The visual continuity that matters is the same hero dish, the same plated state, and physically believable motion.",
    "Any explicit return to the original hero composition may last at most 1.0 seconds total.",
    "The final provider prompt is intentionally lean. Do not bloat canon fields with restaurant summaries, business-goal exposition, trend recap, or performance recap.",
    "Trend and performance priors may shape pacing, camera, and staging only. They must never introduce new props, new food actions, or new continuity states.",
    "Do not quote trend lines or performance priors verbatim in the canon fields that will feed the provider prompt. Translate them into original cinematic staging language.",
    "Bias away from generic safe macro-close-hero loops. Use broader professional shot vocabulary while keeping one coherent physical food story.",
    "Ask for clarification only on hard conflicts. If clarification is required, set needs_clarification true and explain why.",
    "Keep every string compact and production-usable, not essay-like. Candidate labels should be short. Candidate summaries should stay brief. Beat fields should read like terse shot notes, not paragraphs.",
    "Use an empty string for clarification_reason when clarification is not needed.",
    "Use these exact version fields:",
    `- compiler_version: ${SEEDANCE_COMPILER_VERSION}`,
    `- planner_version: ${SEEDANCE_PLANNER_VERSION}`,
    `- render_strategy: ${SEEDANCE_RENDER_STRATEGY}`,
  ].join("\n");

  const userPrompt = [
    `Planner mode: ${attempt === "repair" ? "repair" : "initial"}.`,
    "Precedence input:",
    `1. Latest user direction: ${normalizeText(latestDirection, "None supplied.")}`,
    `2. Earlier user directions: ${JSON.stringify(earlierDirections)}`,
    `3. Stored project directives: ${JSON.stringify(storedProjectDirectives)}`,
    `4. Image facts: ${JSON.stringify(planningContext?.imageAnalysis || null)}`,
    `5. Restaurant context: ${JSON.stringify(planningContext?.restaurantContextSnapshot || null)}`,
    `6. Project history / performance priors: ${JSON.stringify({
      prior_projects: summarizeProjectHistoryForPlanner(planningContext?.projectMemory),
      performance_priors: summarizePerformancePriorsForPlanner(
        planningContext?.performancePriors
      ),
    })}`,
    `7. Trend snapshot: ${JSON.stringify(planningContext?.trendSnapshot || null)}`,
    `8. Internal priors: ${JSON.stringify({
      mode_hint: planningContext?.selectedCreativeModeLabel || null,
      ranked_strategies: summarizeRankedStrategiesForPlanner(
        planningContext?.rankedStrategies
      ),
      capability_notes: planningContext?.capabilityNotes || [],
    })}`,
    `Policy profile: ${JSON.stringify(planningContext?.policyProfile || null)}`,
    `Existing canon for revision: ${JSON.stringify(
      planningContext?.currentPlanningCanon || null
    )}`,
    "Requirements:",
    "- Always author a full Seedance production brief canon for a single 9.0 second 9:16 image-to-video clip.",
    "- Always bind the uploaded image as the exact opening frame using provider-safe language.",
    "- Keep the final prompt scaffold implicit in the canon: one coherent production brief, not a stitched memo.",
    "- Use exact beat timings that sum to 9.0 seconds with contiguous ranges.",
    "- Use at least 5 shots in every clip.",
    "- Choose shot density from the pacing profile: high-energy 8-10, balanced 6-8, slow or luxe 5-6.",
    "- Build the beat arc as hook, repeated middle motion program, then premium resolve.",
    "- Pick one primary appetite action from imageAnalysis.plausible_motion_moments or a very close grounded variant.",
    "- Every beat must explain what changes, what stays locked, the actor_visibility, the visible cause, the lens feel, and the transition to the next beat.",
    "- Every beat after the first must include change_from_previous that names a real visual shift, not just tighter or closer.",
    "- Keep realism and restaurant continuity disciplined.",
    "- Push creativity through shot design, angle changes, lens behavior, pacing shifts, editorial transitions, and camera choreography rather than unrelated new food events.",
    "- Exact camera continuity is optional; same-dish continuity and visible-cause realism are mandatory.",
    "- The final return to the original hero composition may last at most 1.0 seconds total.",
    "- Trend and performance priors can influence pacing, camera, and staging only, never new props or unsupported food actions.",
    "- Keep trend and performance inputs translated, never copied verbatim into provider-facing canon fields.",
    "- Keep provider-facing canon language lean and tactical rather than explanatory.",
  ];

  if (attempt === "repair") {
    userPrompt.push(
      `Validation errors to fix: ${JSON.stringify(validationErrors)}`,
      `Previous planner response digest: ${JSON.stringify(repairContext)}`,
      "Regenerate the full JSON from scratch so it satisfies every validation error.",
      "Do not copy the previous response verbatim.",
      "Return only the corrected JSON."
    );
  } else {
    userPrompt.push("Return only JSON.");
  }

  return {
    systemPrompt,
    userPrompt: userPrompt.join("\n"),
  };
}

async function completeStudioAgentCreativeDirectorJson({
  planningContext,
  attempt = "initial",
  validationErrors = [],
  previousResponse = null,
  fetchImpl = fetch,
  model = String(
    process.env.STUDIO_AGENT_MODEL || DEFAULT_STUDIO_AGENT_MODEL
  ).trim(),
}) {
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured for Studio agent creative planning");
  }

  const { systemPrompt, userPrompt } = buildCreativeDirectorPlannerMessages({
    planningContext,
    attempt,
    validationErrors,
    previousResponse,
  });
  const responseFormat = buildCreativeDirectorResponseFormat();
  const maxCompletionTokens = getCreativeDirectorMaxCompletionTokens({
    attempt,
    validationErrors,
  });
  const requestDiagnostics = {
    response_format_type: responseFormat.type,
    response_schema_name: responseFormat.json_schema?.name || null,
    system_prompt_length: systemPrompt.length,
    user_prompt_length: userPrompt.length,
    repair_context_length: summarizePlannerRepairContext(previousResponse)?.content_length || 0,
    validation_error_codes: safeArray(validationErrors).map((error) =>
      normalizeText(error?.code)
    ),
    max_completion_tokens: maxCompletionTokens,
  };

  const requestBody = applyOpenRouterModelParameters({
    model,
    temperature: 0.4,
    max_completion_tokens: maxCompletionTokens,
    provider: {
      require_parameters: true,
    },
    response_format: responseFormat,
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
  });

  const response = await fetchImpl(OPENROUTER_API_URL, {
    method: "POST",
    headers: getOpenRouterHeaders("Settro Studio Agent", apiKey),
    body: JSON.stringify(requestBody),
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`OpenRouter creative planner error ${response.status}: ${details}`);
  }

  const payload = await response.json();
  const content = extractOpenRouterMessageContent(payload);
  if (!content) {
    console.error(
      "Studio agent creative planner empty response",
      buildOpenRouterPayloadDiagnostics(payload, content)
    );
    throw new Error("Studio agent creative planner returned an empty response");
  }

  return {
    content,
    payload_diagnostics: buildOpenRouterPayloadDiagnostics(payload, content),
    request_diagnostics: requestDiagnostics,
  };
}

function parseCreativeDirectorPlannerResponse(value) {
  if (value && typeof value === "object") {
    return value;
  }

  const rawContent = typeof value === "string" ? value : "";
  const sanitizedContent = stripJsonCodeFence(rawContent);

  try {
    const parsed = JSON.parse(sanitizedContent);
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch (error) {
    const plannerError = new Error(
      "Studio agent creative planner returned invalid JSON"
    );
    plannerError.code = "studio_agent_creative_plan_invalid_json";
    plannerError.parse_error = normalizeText(error?.message);
    plannerError.raw_content = rawContent;
    plannerError.sanitized_content = sanitizedContent;
    throw plannerError;
  }

  throw new Error("Studio agent creative planner returned invalid JSON");
}

function buildPlannerValidationMessage(errors) {
  return errors
    .map((error) => `${normalizeText(error?.code, "invalid")}: ${normalizeText(error?.message)}`)
    .join(" | ");
}

const PLANNER_REPAIR_BITE_PATTERN =
  /\b(bite|takes? a bite|taking a bite|mouthful|chomp)\b/i;
const PLANNER_REPAIR_HAND_DRIVEN_PATTERN =
  /\b(lift|pick(?:s|ing)? up|pickup|pull|dip|drag|pour|sprinkle|drizzle|slice|cut|tear|break|hold|stack|scoop|skewer)\b/i;
const PLANNER_REPAIR_HERO_RETURN_PATTERN =
  /\b(hero|return to (?:the )?hero|hero return|original composition|opening composition|opening frame)\b/i;

function clonePlannerResponse(response) {
  return JSON.parse(JSON.stringify(response || null));
}

function repairPlannerRealism(canon) {
  safeArray(canon?.beats).forEach((beat) => {
    const actionText = normalizeText(beat?.action);
    const motionText = normalizeText(beat?.motion);
    const causeText = normalizeText(beat?.visible_cause);
    const continuityText = normalizeText(beat?.continuity_note);
    const stateAnchor = normalizeText(beat?.state_anchor);
    const combined = [
      actionText,
      motionText,
      causeText,
      continuityText,
      stateAnchor,
    ].join(" ");

    if (PLANNER_REPAIR_BITE_PATTERN.test(combined)) {
      beat.actor_visibility = "mouth_only";
      if (!causeText) {
        beat.visible_cause = "a visible mouth entering frame causes the bite";
      }
      return;
    }

    if (
      PLANNER_REPAIR_HAND_DRIVEN_PATTERN.test(combined) &&
      normalizeText(beat?.actor_visibility).toLowerCase() === "none"
    ) {
      beat.actor_visibility = "hands_only";
      if (!causeText) {
        beat.visible_cause = "a visible hand or utensil in frame drives the motion";
      }
      return;
    }

    if (!causeText) {
      beat.visible_cause = "camera movement or natural heat provides the visible motion";
    }
  });
}

function repairPlannerHeroReturnTiming(canon) {
  canon.hero_return_max_sec = 1.5;
}

function repairPlannerShotCountProfile(canon) {
  const beatCount = safeArray(canon?.beats).length;
  if (beatCount >= 8) {
    canon.overall_energy = "HIGH IMPACT";
    canon.action_arc = {
      ...(canon.action_arc && typeof canon.action_arc === "object"
        ? canon.action_arc
        : {}),
      pacing: "high impact",
    };
    return;
  }
  if (beatCount <= 6) {
    canon.overall_energy = "LOW AND CONTROLLED";
    canon.action_arc = {
      ...(canon.action_arc && typeof canon.action_arc === "object"
        ? canon.action_arc
        : {}),
      pacing: "low and controlled",
    };
    return;
  }
  canon.overall_energy = "BALANCED PREMIUM";
  canon.action_arc = {
    ...(canon.action_arc && typeof canon.action_arc === "object"
      ? canon.action_arc
      : {}),
    pacing: "balanced premium",
  };
}

function applyDeterministicPlannerFixes(response, validationErrors) {
  const canon = response?.seedance_planning_canon;
  if (!canon || typeof canon !== "object") {
    return response;
  }

  const errorCodes = new Set(
    safeArray(validationErrors).map((error) => normalizeText(error?.code).toLowerCase())
  );
  if (errorCodes.size === 0) {
    return response;
  }

  const repaired = clonePlannerResponse(response);
  const repairedCanon = repaired?.seedance_planning_canon;
  if (!repairedCanon || typeof repairedCanon !== "object") {
    return response;
  }

  safeArray(validationErrors).forEach((error) => {
    const code = normalizeText(error?.code).toLowerCase();
    const path = normalizeText(error?.path);
    const beatMatch = path.match(/beats\.(\d+)/i);
    const beatIndex = beatMatch ? Number(beatMatch[1]) : null;
    const beat =
      Number.isInteger(beatIndex) && beatIndex >= 0
        ? safeArray(repairedCanon.beats)[beatIndex]
        : null;

    if (code === "realism_visibility_mismatch" && beat) {
      beat.actor_visibility = /bite/i.test(normalizeText(error?.message))
        ? "mouth_only"
        : "hands_only";
      if (!normalizeText(beat.visible_cause)) {
        beat.visible_cause =
          beat.actor_visibility === "mouth_only"
            ? "a visible mouth entering frame causes the bite"
            : "a visible hand or utensil in frame drives the motion";
      }
    }

    if (code === "realism_visible_cause_missing" && beat) {
      beat.visible_cause =
        normalizeText(beat.actor_visibility).toLowerCase() === "mouth_only"
          ? "a visible mouth entering frame causes the bite"
          : normalizeText(beat.actor_visibility).toLowerCase() === "hands_only"
            ? "a visible hand or utensil in frame drives the motion"
            : "camera movement or natural heat provides the visible motion";
    }

    if (code === "hero_return_too_long") {
      repairedCanon.hero_return_max_sec = 1.5;
    }
  });

  if (
    errorCodes.has("realism_visibility_mismatch") ||
    errorCodes.has("realism_visible_cause_missing")
  ) {
    repairPlannerRealism(repairedCanon);
  }

  if (errorCodes.has("hero_return_too_long")) {
    repairPlannerHeroReturnTiming(repairedCanon);
  }

  if (errorCodes.has("shot_count_profile_mismatch")) {
    repairPlannerShotCountProfile(repairedCanon);
  }

  return repaired;
}

async function runCreativeDirectorPlanner({
  planningContext,
  plannerCompletionFn = completeStudioAgentCreativeDirectorJson,
}) {
  const requestId = randomUUID();
  let validationErrors = [];
  let previousResponse = null;

  console.info("Studio agent creative planner lifecycle", {
    event: "planner_request_started",
    request_id: requestId,
    project_id: planningContext?.restaurantContextSnapshot?.project_id || null,
    restaurant_id: planningContext?.restaurantContextSnapshot?.restaurant_id || null,
    mode: planningContext?.currentPlanningCanon ? "revision" : "initial",
  });

  for (let attemptIndex = 0; attemptIndex < 2; attemptIndex += 1) {
    const attempt = attemptIndex === 0 ? "initial" : "repair";
    const plannerCompletion = await plannerCompletionFn({
      planningContext,
      attempt,
      validationErrors,
      previousResponse,
    });
    const rawResponse =
      plannerCompletion &&
      typeof plannerCompletion === "object" &&
      !Array.isArray(plannerCompletion) &&
      Object.prototype.hasOwnProperty.call(plannerCompletion, "content")
        ? plannerCompletion.content
        : plannerCompletion;
    const payloadDiagnostics =
      plannerCompletion &&
      typeof plannerCompletion === "object" &&
      !Array.isArray(plannerCompletion)
        ? plannerCompletion.payload_diagnostics || null
        : null;
    const requestDiagnostics =
      plannerCompletion &&
      typeof plannerCompletion === "object" &&
      !Array.isArray(plannerCompletion)
        ? plannerCompletion.request_diagnostics || null
        : null;
    previousResponse = rawResponse;
    const rawResponseText =
      typeof rawResponse === "string"
        ? rawResponse
        : JSON.stringify(rawResponse || null);

    console.info("Studio agent creative planner lifecycle", {
      event: "planner_request_finished",
      request_id: requestId,
      attempt,
      response_hash: buildContentHash(rawResponseText),
      content_length: rawResponseText.length,
      finish_reason: payloadDiagnostics?.finish_reason || null,
      usage: payloadDiagnostics?.usage || null,
      ...requestDiagnostics,
    });

    let parsedResponse;
    try {
      parsedResponse = parseCreativeDirectorPlannerResponse(rawResponse);
    } catch (error) {
      const sanitizedContent = normalizeText(
        error?.sanitized_content,
        stripJsonCodeFence(rawResponseText)
      );
      const completionLimitHit =
        normalizeText(payloadDiagnostics?.finish_reason).toLowerCase() === "length";
      console.error("Studio agent creative planner invalid JSON", {
        request_id: requestId,
        attempt,
        response_hash: buildContentHash(rawResponseText),
        parse_error: normalizeText(error?.parse_error || error?.message),
        content_length: sanitizedContent.length,
        content_preview: sanitizedContent.slice(0, 300),
        content_suffix_preview:
          sanitizedContent.length > 300
            ? sanitizedContent.slice(-300)
            : sanitizedContent,
        has_code_fence: rawResponseText.includes("```"),
        completion_limit_hit: completionLimitHit,
        ...requestDiagnostics,
        ...payloadDiagnostics,
      });
      validationErrors = [
        {
          code: "schema_invalid",
          message: completionLimitHit
            ? "Studio agent creative planner hit the completion limit before finishing valid JSON."
            : normalizeText(
                error?.message,
                "The planner response was not valid JSON."
              ),
          path: "root",
        },
      ];
      console.info("Studio agent creative planner lifecycle", {
        event: "validation_result",
        request_id: requestId,
        attempt,
        ok: false,
        error_codes: ["schema_invalid"],
      });
      if (attemptIndex === 0) {
        console.info("Studio agent creative planner lifecycle", {
          event: "repair_requested",
          request_id: requestId,
          reason_codes: ["schema_invalid"],
        });
        continue;
      }
      const plannerError = new Error(
        `Studio agent creative planner failed validation: ${buildPlannerValidationMessage(
          validationErrors
        )}`
      );
      plannerError.code = "studio_agent_creative_plan_invalid";
      plannerError.validation_errors = validationErrors;
      throw plannerError;
    }

    const validation = validateSeedancePlanningResponse({
      response: parsedResponse,
      planningContext,
    });
    validationErrors = validation.errors;
    console.info("Studio agent creative planner lifecycle", {
      event: "validation_result",
      request_id: requestId,
      attempt,
      ok: validation.ok,
      error_codes: [...new Set(validation.errors.map((error) => normalizeText(error?.code)))],
    });

    if (validation.ok) {
      const planningCanon = validation.normalizedResponse.seedance_planning_canon;
      const prompt = compileSeedancePromptFromCanon(planningCanon);
      console.info("Studio agent creative planner lifecycle", {
        event: planningCanon.needs_clarification
          ? "clarification_required"
          : "planner_completed",
        request_id: requestId,
        canon_hash: buildContentHash(JSON.stringify(planningCanon)),
        prompt_hash: buildContentHash(prompt),
        needs_clarification: Boolean(planningCanon.needs_clarification),
      });
      return validation.normalizedResponse;
    }

    const deterministicallyRepairedResponse = applyDeterministicPlannerFixes(
      validation.normalizedResponse,
      validation.errors
    );
    if (deterministicallyRepairedResponse !== validation.normalizedResponse) {
      const repairedValidation = validateSeedancePlanningResponse({
        response: deterministicallyRepairedResponse,
        planningContext,
      });
      if (repairedValidation.ok) {
        const planningCanon = repairedValidation.normalizedResponse.seedance_planning_canon;
        const prompt = compileSeedancePromptFromCanon(planningCanon);
        console.info("Studio agent creative planner lifecycle", {
          event: "deterministic_repair_completed",
          request_id: requestId,
          attempt,
          canon_hash: buildContentHash(JSON.stringify(planningCanon)),
          prompt_hash: buildContentHash(prompt),
          repaired_error_codes: [
            ...new Set(validation.errors.map((error) => normalizeText(error?.code))),
          ],
        });
        return repairedValidation.normalizedResponse;
      }
      validationErrors = repairedValidation.errors;
    }

    if (attemptIndex === 0) {
      console.info("Studio agent creative planner lifecycle", {
        event: "repair_requested",
        request_id: requestId,
        reason_codes: [...new Set(validationErrors.map((error) => normalizeText(error?.code)))],
      });
      continue;
    }

    const plannerError = new Error(
      `Studio agent creative planner failed validation: ${buildPlannerValidationMessage(
        validationErrors
      )}`
    );
    plannerError.code = "studio_agent_creative_plan_invalid";
    plannerError.validation_errors = validationErrors;
    throw plannerError;
  }

  throw new Error("Studio agent creative planner failed unexpectedly");
}

function buildGenerationPackageArtifact({
  planningCanon,
  selectedConcept,
  userIntentContract,
}) {
  return buildSeedanceGenerationPackage({
    planningCanon,
    selectedConcept,
    userIntentContract,
  });
}

function buildConceptSummary({ planningCanon, selectedConcept, restaurantContextSnapshot }) {
  return buildConceptSummaryFromSeedanceCanon({
    planningCanon,
    selectedConcept,
    restaurantContextSnapshot,
  });
}

function detectClarificationNeed({ userIntentContract, policyProfile, planningCanon }) {
  if (planningCanon?.needs_clarification) {
    return {
      reason: normalizeText(
        planningCanon?.clarification_reason,
        "The current direction contains a material conflict that needs clarification."
      ),
      question_key: "creative_refinement",
    };
  }

  const explicitWants = safeArray(userIntentContract?.explicit_wants)
    .map((value) => normalizeText(value).toLowerCase())
    .filter(Boolean);
  const wantsVisibleFace = explicitWants.some((value) =>
    hasPositiveFaceVisibilityRequest(value)
  );
  const wantsNoVisibleFace = explicitWants.some((value) =>
    /\b(?:not identifiable|unidentifiable|mouth only|no full face|no face)\b/i.test(
      value
    )
  );

  if (wantsVisibleFace && wantsNoVisibleFace) {
    return {
      reason:
        "The current direction asks for both a visible identifiable face and a not-identifiable or face-free diner moment.",
      question_key: "creative_refinement",
    };
  }

  if (policyProfile?.hands_only && policyProfile?.faces_allowed) {
    return {
      reason:
        "The current direction mixes hands-only action with visible-face framing in a way that changes the generation package materially.",
      question_key: "creative_refinement",
    };
  }

  return null;
}

function buildOwnerFacingPlanFacts({
  creativePackage,
  imageAnalysis,
  restaurantContextSnapshot,
}) {
  const planningCanon =
    creativePackage?.seedance_planning_canon &&
    typeof creativePackage.seedance_planning_canon === "object"
      ? creativePackage.seedance_planning_canon
      : null;
  const beats = safeArray(planningCanon?.beats).filter((beat) =>
    normalizeText(beat?.action)
  );
  const openingBeat = beats[0] || null;
  const middleBeats = beats.slice(1, -1).slice(0, 2);
  const endingBeat = beats.length > 1 ? beats[beats.length - 1] : openingBeat;

  return {
    audience: "Busy restaurant owner with no creative directing background.",
    owner_request_summary: normalizeText(
      creativePackage?.user_intent_contract?.intent_summary
    ),
    dish: normalizeText(
      imageAnalysis?.subject_name || imageAnalysis?.dish_type
    ),
    restaurant: normalizeText(restaurantContextSnapshot?.restaurant_name),
    pace_or_energy: normalizeText(
      planningCanon?.action_arc?.pacing,
      creativePackage?.selected_concept?.pacing_profile,
      planningCanon?.action_arc?.summary
    ),
    music_feel: normalizeText(
      planningCanon?.audio_direction,
      creativePackage?.music_direction
    ),
    opening_moment: normalizeText(openingBeat?.action),
    middle_moments: middleBeats
      .map((beat) => normalizeText(beat?.action))
      .filter(Boolean),
    ending_moment: normalizeText(
      endingBeat?.action,
      planningCanon?.end_state
    ),
    concept_summary: normalizeText(
      creativePackage?.concept_summary,
      creativePackage?.selected_concept?.summary
    ),
  };
}

function buildStudioAgentConversationMessages({
  creativePackage,
  imageAnalysis,
  restaurantContextSnapshot,
  rankedStrategies,
  completionState,
}) {
  const topStrategies = safeArray(rankedStrategies)
    .slice(0, 3)
    .map((strategy) => ({
      id: normalizeText(strategy?.id),
      label: normalizeText(strategy?.label),
      score: clampNumber(strategy?.score, 0, 2, 0),
    }));
  const ownerFacingPlanFacts = buildOwnerFacingPlanFacts({
    creativePackage,
    imageAnalysis,
    restaurantContextSnapshot,
  });

  const systemPrompt = [
    "<role>",
    "You are Settro Studio Agent, a warm creative partner for restaurant owners.",
    "</role>",
    "<audience>",
    "Assume the user is a busy restaurant owner, not a creative director, editor, or marketer.",
    "Assume they do not know film or ad jargon unless they use a simple term first.",
    "</audience>",
    "<style>",
    "Write at about a U.S. grade 5 reading level.",
    "Use short sentences, common words, and a warm, friendly tone.",
    "Sound kind, calm, and helpful.",
    "Do not sound blunt, cold, rigid, or overly clever.",
    "</style>",
    "<language_rules>",
    "Never use film, ad, social, or prompt jargon.",
    "Do not say terms like beat map, beat drop, hook, payoff, conversion, scroll-stopping, macro, cinematic staging, tactile, or provider prompt.",
    'If a technical idea matters, translate it into simple everyday words like "start", "next", "end", "music", "fast", or "slow".',
    'Use plain alternatives like "slow and quiet food style" instead of "ASMR".',
    "</language_rules>",
    "<response_shape>",
    "Return strict JSON only.",
    "JSON shape:",
    JSON.stringify({
      content: "string",
      chips: ["string"],
      question_key: "string | null",
      needs_clarification: false,
      approval_state: "ready | collecting",
      intent_summary: "string",
    }),
    "The content field must be one short paragraph with 4 to 6 short sentences.",
    "When the plan is ready, clearly tell the owner the pace, the music feel, what they will see first, what happens next, and how it ends.",
    "If clarification is needed, ask one short question in simple words.",
    "chips must be short, plain-language options a restaurant owner would actually tap.",
    "</response_shape>",
  ].join("\n");

  const userPrompt = [
    "<context>",
    `Restaurant context: ${normalizeText(restaurantContextSnapshot?.summary, "Restaurant context unavailable.")}`,
    `Image summary: ${normalizeText(imageAnalysis?.summary, "Food image available.")}`,
    `Internal strategy priors (do not expose directly): ${JSON.stringify(topStrategies)}`,
    `Selected concept: ${JSON.stringify(creativePackage?.selected_concept || null)}`,
    `User intent contract: ${JSON.stringify(creativePackage?.user_intent_contract || null)}`,
    `Performance priors (do not expose directly): ${JSON.stringify(
      creativePackage?.performance_priors || []
    )}`,
    `Completion state: ${JSON.stringify(completionState)}`,
    `Owner-facing plan facts to explain: ${JSON.stringify(ownerFacingPlanFacts)}`,
    "</context>",
    "<response_requirements>",
    "Recommend one strong direction in plain words.",
    "Tell the owner how the reel will feel.",
    "Tell the owner what the music will feel like.",
    "Tell the owner what they will see at the start, what they will see next, and how it ends.",
    "Mention one easy optional change only if it helps the owner choose.",
    "Keep the tone warm and conversational.",
    "</response_requirements>",
    "<good_examples>",
    "Good content example: This one should feel fast and fun. The music would be upbeat and easy to enjoy. It would start with the best look at the dish right away. Then it would move through the melty and crispy parts. It would end on one strong final shot that makes people want to order.",
    "Good content example: I would make this one feel warm and a little slower. The music would be soft and smooth. It would start with the full dish, then move in closer to the texture. It would end on a clean final bite that feels fresh and homemade.",
    "</good_examples>",
    "<bad_examples>",
    "Bad content example: Go with a macro hook, tactile pacing, and a premium payoff on the beat drop.",
    "</bad_examples>",
  ].join("\n");

  return {
    systemPrompt,
    userPrompt,
  };
}

async function completeStudioAgentConversationJson({
  creativePackage,
  imageAnalysis,
  restaurantContextSnapshot,
  rankedStrategies,
  completionState,
  fetchImpl = fetch,
  model = String(
    process.env.STUDIO_AGENT_MODEL || DEFAULT_STUDIO_AGENT_MODEL
  ).trim(),
}) {
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured for Studio agent planning");
  }

  const { systemPrompt, userPrompt } = buildStudioAgentConversationMessages({
    creativePackage,
    imageAnalysis,
    restaurantContextSnapshot,
    rankedStrategies,
    completionState,
  });
  const requestBody = applyOpenRouterModelParameters({
    model,
    temperature: 0.7,
    max_tokens: 500,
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
  });

  if (isGpt54MiniModel(model)) {
    requestBody.reasoning = {
      effort: "low",
    };
  }

  const response = await fetchImpl(OPENROUTER_API_URL, {
    method: "POST",
    headers: getOpenRouterHeaders("Settro Studio Agent", apiKey),
    body: JSON.stringify(requestBody),
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`OpenRouter planner error ${response.status}: ${details}`);
  }

  const payload = await response.json();
  const content = extractOpenRouterMessageContent(payload);
  if (!content) {
    console.error(
      "Studio agent planner empty response",
      buildOpenRouterPayloadDiagnostics(payload, content)
    );
    throw new Error("Studio agent planner returned an empty response");
  }

  let parsed = null;
  try {
    parsed = JSON.parse(stripJsonCodeFence(content));
  } catch (error) {
    console.error("Studio agent planner invalid JSON", {
      ...buildOpenRouterPayloadDiagnostics(payload, content),
      content_preview: content.slice(0, 300),
    });
    throw error;
  }
  const normalizedContent = normalizeText(parsed?.content);
  if (!normalizedContent) {
    throw new Error("Studio agent planner returned no content");
  }

  return {
    content: normalizedContent,
    chips: uniqueStrings(parsed?.chips || []).slice(0, 5),
    question_key: normalizeQuestionKey(parsed?.question_key),
    needs_clarification: Boolean(parsed?.needs_clarification),
    approval_state:
      normalizeText(parsed?.approval_state, "ready").toLowerCase() === "collecting"
        ? "collecting"
        : "ready",
    intent_summary: normalizeText(parsed?.intent_summary),
  };
}

export async function planConversation({
  creativePackage,
  imageAnalysis,
  restaurantContextSnapshot,
  rankedStrategies,
  completionFn = completeStudioAgentConversationJson,
}) {
  const clarificationRequirement = detectClarificationNeed({
    userIntentContract: creativePackage?.user_intent_contract,
    policyProfile: creativePackage?.policy_profile,
    planningCanon: creativePackage?.seedance_planning_canon,
  });
  const completionState = {
    needs_clarification: Boolean(clarificationRequirement),
    ready_to_generate: Boolean(
      creativePackage?.selected_concept &&
        creativePackage?.seedance_planning_canon &&
        !creativePackage?.seedance_planning_canon?.needs_clarification &&
        normalizeText(creativePackage?.generation_package?.main_prompt)
    ),
    selected_concept_id: normalizeText(creativePackage?.selected_concept?.id),
  };

  const plannerResponse = await completionFn({
    creativePackage,
    imageAnalysis,
    restaurantContextSnapshot,
    rankedStrategies,
    completionState,
  });

  const readyToGenerate =
    completionState.ready_to_generate &&
    !clarificationRequirement &&
    plannerResponse.needs_clarification !== true &&
    plannerResponse.approval_state !== "collecting";
  const questionKey =
    normalizeQuestionKey(
      clarificationRequirement?.question_key || plannerResponse.question_key
    ) || "creative_refinement";
  const metadata = {
    selected_concept_id: normalizeText(creativePackage?.selected_concept?.id) || null,
    approval_state: readyToGenerate ? "ready" : "collecting",
    needs_clarification: Boolean(
      clarificationRequirement || plannerResponse.needs_clarification
    ),
    intent_summary:
      normalizeText(plannerResponse.intent_summary) ||
      normalizeText(creativePackage?.user_intent_contract?.intent_summary) ||
      null,
    research_used: Boolean(
      creativePackage?.capability_flags?.trend_research_available
    ),
    history_used: Boolean(
      creativePackage?.capability_flags?.performance_data_available
    ),
  };

  return {
    ready_to_generate: readyToGenerate,
    assistant_message: buildQuestionPrompt({
      content:
        clarificationRequirement?.reason || plannerResponse.content,
      questionId: questionKey,
      chips: plannerResponse.chips,
      action: readyToGenerate
        ? {
            id: STUDIO_AGENT_GENERATE_ACTION,
            label: "Generate",
          }
        : null,
      metadata,
    }),
  };
}

export function buildSeedancePrompt({
  planningCanon = null,
  generationPackage = null,
  restaurantContextSummary,
  imageAnalysis,
  conceptSummary,
  creativeRefinement = "",
}) {
  const compiledPrompt =
    normalizeText(generationPackage?.main_prompt) ||
    compileSeedancePromptFromCanon(planningCanon);

  if (compiledPrompt) {
    return compiledPrompt;
  }

  return uniqueStrings([
    "Use the provided first-frame image as the exact opening frame and preserve the same dish and restaurant setting.",
    normalizeText(conceptSummary),
    normalizeText(creativeRefinement),
    normalizeText(restaurantContextSummary),
    normalizeText(imageAnalysis?.summary),
  ]).join(" ");
}

function buildCaptionDraft({
  restaurantContextSnapshot,
  imageAnalysis,
  businessObjective,
}) {
  const subject = normalizeText(
    imageAnalysis?.subject_name || imageAnalysis?.dish_type,
    "this dish"
  );
  const restaurantName = normalizeText(
    restaurantContextSnapshot?.restaurant_name,
    "your spot"
  );
  const objective = normalizeText(
    businessObjective,
    "bring people in tonight"
  ).toLowerCase();

  return `${subject} at ${restaurantName}. Built to make people hungry and ${objective}.`;
}

function buildOverlayHeadlineDraft({ businessObjective, restaurantName }) {
  const objective = normalizeText(businessObjective).toLowerCase();
  if (objective.includes("walk-ins") || objective.includes("dine-in")) {
    return "Pull them in tonight";
  }
  if (objective.includes("dm")) {
    return `DM ${restaurantName || "us"} to order`;
  }
  if (objective.includes("order")) {
    return "Order direct tonight";
  }
  return "Worth the detour";
}

function buildOverlaySupportingDraft({ selectedCreativeModeId, imageAnalysis }) {
  const subject = normalizeText(
    imageAnalysis?.dish_type || imageAnalysis?.subject_name,
    "Featured dish"
  );
  const modeLabel =
    creativeModeLabelFromId(selectedCreativeModeId) || "Creative Director";
  return `${subject} • ${modeLabel}`;
}

function buildMusicDirection({ rankedStrategies, selectedCreativeModeId }) {
  const topStrategy = rankedStrategies?.[0];
  const playbook =
    INTERNAL_PLAYBOOKS[topStrategy?.id || CREATIVE_MODE_TO_PLAYBOOK[selectedCreativeModeId] || "hero_reveal"];
  return normalizeText(
    playbook?.music,
    "premium rhythmic pulse with cinematic food-ad pacing"
  );
}

function analyzeSourceImage(imageAnalysis, restaurantContextSnapshot) {
  return normalizeStudioImageAnalysis(imageAnalysis, restaurantContextSnapshot);
}

function loadRestaurantContext(restaurantContextSnapshot) {
  return restaurantContextSnapshot || {
    summary: "Restaurant context unavailable.",
  };
}

function loadProjectHistory(projectHistory) {
  return buildProjectMemory(projectHistory);
}

function loadPerformancePriors({ performancePriors, projectMemory }) {
  return buildPerformancePriorList({
    performancePriors,
    projectMemory,
  });
}

function loadTrendSnapshot({ trendSignals, now }) {
  return buildTrendSnapshot({
    trendSignals,
    now,
  });
}

function buildCreativePlanningContext({
  existingCreativePackage = null,
  restaurantContextSnapshot,
  imageAnalysis,
  trendSignals,
  rankedStrategies,
  projectHistory = [],
  performancePriors = [],
  recentMessages = [],
  capabilityNotes = [],
  metaInsightsAvailable = false,
  now = new Date(),
}) {
  const optimizationPolicy = "user-intent-first creative direction";
  const priorAnswers = normalizeConversationAnswers(
    existingCreativePackage?.question_answers
  );
  const normalizedRestaurantContext = loadRestaurantContext(
    restaurantContextSnapshot
  );
  const normalizedImageAnalysis = analyzeSourceImage(
    imageAnalysis,
    normalizedRestaurantContext
  );
  const normalizedTrendSignals = {
    cache_key: trendSignals?.cache_key || null,
    retrieval_mode: normalizeText(trendSignals?.retrieval_mode, "cache_only"),
    signals: uniqueStrings(trendSignals?.signals || []),
    notes: uniqueStrings(trendSignals?.notes || []),
  };
  const userIntentContract = buildUserIntentContract({
    questionAnswers: priorAnswers,
    recentMessages,
    imageAnalysis: normalizedImageAnalysis,
    restaurantContextSnapshot: normalizedRestaurantContext,
  });
  const projectMemory = loadProjectHistory(projectHistory);
  const normalizedPerformancePriors = loadPerformancePriors({
    performancePriors,
    projectMemory,
  });
  const trendSnapshot = loadTrendSnapshot({
    trendSignals: normalizedTrendSignals,
    now,
  });
  const capabilityFlags = buildCapabilityFlags({
    trendSnapshot,
    performancePriors: normalizedPerformancePriors,
    metaInsightsAvailable,
  });
  const normalizedCapabilityNotes = buildCapabilityNotes({
    capabilityNotes,
    trendSnapshot,
    metaInsightsAvailable,
  });
  const selectedCreativeModeId = resolveSelectedCreativeModeId({
    questionAnswers: priorAnswers,
    userIntentContract,
    rankedStrategies,
  });
  const selectedCreativeModeLabel =
    creativeModeLabelFromId(selectedCreativeModeId) ||
    creativeModeLabelFromId(priorAnswers.creative_mode) ||
    null;
  const policyProfile = buildPolicyProfile({
    intentText: userIntentContract.intent_summary,
  });

  return {
    optimizationPolicy,
    priorAnswers,
    normalizedRestaurantContext,
    normalizedImageAnalysis,
    normalizedTrendSignals,
    userIntentContract,
    projectMemory,
    normalizedPerformancePriors,
    trendSnapshot,
    capabilityFlags,
    normalizedCapabilityNotes,
    selectedCreativeModeId,
    selectedCreativeModeLabel,
    policyProfile,
    rankedStrategies,
    currentPlanningCanon:
      existingCreativePackage?.seedance_planning_canon &&
      typeof existingCreativePackage.seedance_planning_canon === "object"
        ? existingCreativePackage.seedance_planning_canon
        : null,
  };
}

export async function buildCreativePackage({
  existingCreativePackage = null,
  restaurantContextSnapshot,
  imageAnalysis,
  trendSignals,
  rankedStrategies,
  projectHistory = [],
  performancePriors = [],
  recentMessages = [],
  capabilityNotes = [],
  metaInsightsAvailable = false,
  now = new Date(),
  plannerCompletionFn = completeStudioAgentCreativeDirectorJson,
}) {
  const planningContext = buildCreativePlanningContext({
    existingCreativePackage,
    restaurantContextSnapshot,
    imageAnalysis,
    trendSignals,
    rankedStrategies,
    projectHistory,
    performancePriors,
    recentMessages,
    capabilityNotes,
    metaInsightsAvailable,
    now,
  });
  const plannerResponse = await runCreativeDirectorPlanner({
    planningContext: {
      optimizationPolicy: planningContext.optimizationPolicy,
      priorAnswers: planningContext.priorAnswers,
      restaurantContextSnapshot: planningContext.normalizedRestaurantContext,
      imageAnalysis: planningContext.normalizedImageAnalysis,
      trendSignals: planningContext.normalizedTrendSignals,
      userIntentContract: planningContext.userIntentContract,
      projectMemory: planningContext.projectMemory,
      performancePriors: planningContext.normalizedPerformancePriors,
      trendSnapshot: planningContext.trendSnapshot,
      capabilityFlags: planningContext.capabilityFlags,
      capabilityNotes: planningContext.normalizedCapabilityNotes,
      selectedCreativeModeId: planningContext.selectedCreativeModeId,
      selectedCreativeModeLabel: planningContext.selectedCreativeModeLabel,
      policyProfile: planningContext.policyProfile,
      rankedStrategies: planningContext.rankedStrategies,
      currentPlanningCanon: planningContext.currentPlanningCanon,
    },
    plannerCompletionFn,
  });
  const selectedConcept = plannerResponse.selected_concept || null;
  const seedancePlanningCanon = plannerResponse.seedance_planning_canon || null;
  const shotPlan = seedancePlanningCanon
    ? buildShotPlanFromSeedanceCanon(seedancePlanningCanon)
    : [];
  const generationPackage =
    seedancePlanningCanon && !seedancePlanningCanon?.needs_clarification
      ? buildGenerationPackageArtifact({
          planningCanon: seedancePlanningCanon,
          selectedConcept,
          userIntentContract: planningContext.userIntentContract,
        })
      : null;
  const readyToGenerate = Boolean(
    selectedConcept &&
      seedancePlanningCanon &&
      !seedancePlanningCanon?.needs_clarification &&
      normalizeText(generationPackage?.main_prompt) &&
      normalizeText(generationPackage?.compiler_version) === SEEDANCE_COMPILER_VERSION &&
      normalizeText(generationPackage?.planner_version) === SEEDANCE_PLANNER_VERSION &&
      normalizeText(generationPackage?.render_strategy) === SEEDANCE_RENDER_STRATEGY
  );

  return {
    schema_version: STUDIO_DIRECTOR_SCHEMA_VERSION,
    optimization_policy: planningContext.optimizationPolicy,
    selected_creative_mode:
      normalizeText(seedancePlanningCanon?.creative_mode) ||
      planningContext.selectedCreativeModeLabel,
    selected_creative_mode_id:
      normalizeCreativeMode(seedancePlanningCanon?.creative_mode) ||
      planningContext.selectedCreativeModeId ||
      null,
    user_intent_contract: planningContext.userIntentContract,
    project_memory: planningContext.projectMemory,
    performance_priors: planningContext.normalizedPerformancePriors,
    trend_snapshot: planningContext.trendSnapshot,
    candidate_concepts: plannerResponse.candidate_concepts || [],
    selected_concept: selectedConcept,
    seedance_planning_canon: seedancePlanningCanon,
    generation_package: generationPackage,
    constraint_audit: plannerResponse.constraint_audit || [],
    policy_profile: planningContext.policyProfile,
    capability_notes: planningContext.normalizedCapabilityNotes,
    capability_flags: planningContext.capabilityFlags,
    restaurant_context_summary: normalizeText(
      planningContext.normalizedRestaurantContext?.summary,
      "Restaurant context unavailable."
    ),
    image_analysis: planningContext.normalizedImageAnalysis,
    trend_signals: planningContext.normalizedTrendSignals,
    question_answers: planningContext.priorAnswers,
    concept_summary: buildConceptSummary({
      planningCanon: seedancePlanningCanon,
      selectedConcept,
      restaurantContextSnapshot: planningContext.normalizedRestaurantContext,
    }),
    shot_plan: shotPlan,
    seedance_prompt: generationPackage
      ? buildSeedancePrompt({
          planningCanon: seedancePlanningCanon,
          generationPackage,
        })
      : "",
    caption_draft: buildCaptionDraft({
      restaurantContextSnapshot: planningContext.normalizedRestaurantContext,
      imageAnalysis: planningContext.normalizedImageAnalysis,
      businessObjective: planningContext.priorAnswers.business_objective,
    }),
    overlay_headline_draft: buildOverlayHeadlineDraft({
      businessObjective: planningContext.priorAnswers.business_objective,
      restaurantName: planningContext.normalizedRestaurantContext?.restaurant_name,
    }),
    overlay_supporting_draft: buildOverlaySupportingDraft({
      selectedCreativeModeId:
        normalizeCreativeMode(seedancePlanningCanon?.creative_mode) ||
        planningContext.selectedCreativeModeId,
      imageAnalysis: planningContext.normalizedImageAnalysis,
    }),
    music_direction: normalizeText(
      seedancePlanningCanon?.audio_direction,
      seedancePlanningCanon?.audio
    ),
    ready_to_generate: readyToGenerate,
  };
}

export function buildStudioAgentMessage({
  projectId,
  restaurantId,
  role,
  content,
  messageType = "message",
  chips = [],
  questionId = null,
  actionId = null,
  actionLabel = null,
  metadata = null,
  createdAt = null,
}) {
  const safeRole = STUDIO_AGENT_MESSAGE_ROLES.has(role) ? role : "assistant";
  const safeType = STUDIO_AGENT_MESSAGE_TYPES.has(messageType)
    ? messageType
    : "message";

  return {
    id: randomUUID(),
    project_id: projectId,
    restaurant_id: restaurantId,
    role: safeRole,
    message_type: safeType,
    content: normalizeText(content),
    chips: uniqueStrings(chips),
    question_id: normalizeText(questionId) || null,
    action_id: normalizeText(actionId) || null,
    action_label: normalizeText(actionLabel) || null,
    metadata: metadata && typeof metadata === "object" ? metadata : null,
    created_at:
      normalizeText(createdAt) ||
      new Date().toISOString(),
  };
}

export function normalizeStudioAgentMessage(input) {
  return buildStudioAgentMessage({
    projectId: normalizeText(input?.project_id),
    restaurantId: normalizeText(input?.restaurant_id),
    role: normalizeText(input?.role, "assistant"),
    content: normalizeText(input?.content),
    messageType: normalizeText(input?.message_type, "message"),
    chips: input?.chips,
    questionId: input?.question_id,
    actionId: input?.action_id,
    actionLabel: input?.action_label,
    metadata: input?.metadata,
    createdAt: input?.created_at,
  });
}

export function normalizeStudioAgentStatus(value) {
  const normalized = normalizeText(value, "idle").toLowerCase();
  if (
    normalized === "idle" ||
    normalized === "analyzing" ||
    normalized === "collecting" ||
    normalized === "ready_to_generate" ||
    normalized === "generating" ||
    normalized === "post_generate"
  ) {
    return normalized;
  }
  return "idle";
}

export function getStudioAgentCreativeModeOptions() {
  return CREATIVE_MODE_OPTIONS.map((option) => ({ ...option }));
}

export function getStudioAgentGenerateActionId() {
  return STUDIO_AGENT_GENERATE_ACTION;
}
