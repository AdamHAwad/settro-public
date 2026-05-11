import { query } from '../db/pool.js';
import logger from '../lib/logger.js';
import { getSupabaseAdmin } from '../lib/supabase-admin.js';
import {
  getStudioAssetRetentionDays,
  getStudioModelAliases,
  getStudioReplicateSeedanceConfig,
  getStudioSeedanceProviderRouting,
  getWeeklyCapForPlan,
  isStudioEnabled,
  isStudioPromptV3Enabled,
  normalizePlanForStudio,
} from './studio-config.js';
import {
  detectTextArtifactsInVideoBuffer,
  getVideoMasterSpec,
  normalizeImageBufferToVertical,
  normalizeVideoBufferToVertical,
  probeVideoBuffer,
  stitchVideoSegments,
  trimVideoBuffer,
} from './video-overlay.js';
import {
  getGeminiNanoBananaConfig,
  upscaleWithNanoBananaImage,
} from './gemini-image-service.js';
import {
  buildSeedanceSingleTaskInput,
  buildRuntimePromptPayload,
  buildStoredPromptEnvelope,
  DEFAULT_STUDIO_TEMPLATE_ID,
  extractTemplateIdFromPrompt,
  getStoryboardDurationSeconds,
} from './studio-template-engine.js';
import {
  ATLAS_PROVIDER_NAME,
  createVideoProvider,
  REPLICATE_PROVIDER_NAME,
} from './video-providers/index.js';
import { isFallbackEligibleReplicateError } from './video-providers/replicate-seedance-provider.js';
import { publishFacebookReel, publishInstagramReel } from './social-publishers/index.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const CHARGEABLE_GENERATION_STATES = ['submitted', 'processing', 'succeeded', 'failed', 'timed_out'];
const ACTIVE_GENERATION_STATES = new Set(['submitted', 'processing']);
const ALLOWED_CHANNELS = new Set(['instagram', 'facebook']);
const MAX_STUDIO_SHOTS = 3;
const TEXT_QA_MAX_RETRIES = 1;
const DEFAULT_CTA_TEXT = 'DM to order';
const ATLAS_SINGLE_TASK_GENERATION_STRATEGY = 'atlas_sedeo_single_task';
const SEEDANCE_SINGLE_TASK_GENERATION_STRATEGY = 'seedance_single_task';
const NATIVE_MULTISHOT_GENERATION_STRATEGY = 'kling_native_multishot';
const STITCHED_MULTISHOT_GENERATION_STRATEGY = 'kling_stitched_multishot';
const STUDIO_AGENT_GENERATION_STRATEGY = 'atlas_sedeo_agent_package';
const SEEDANCE_AGENT_GENERATION_STRATEGY = 'seedance_agent_package';
const STUDIO_AGENT_PROMPT_RECIPE_VERSION = 'seedance_agent_v3';
const PREPARING_START_FRAME_PHASE = 'preparing_start_frame';
const GENERATING_SINGLE_TASK_PHASE = 'generating_single_task';
const SINGLE_TASK_GENERATION_STRATEGIES = new Set([
  SEEDANCE_SINGLE_TASK_GENERATION_STRATEGY,
  SEEDANCE_AGENT_GENERATION_STRATEGY,
  ATLAS_SINGLE_TASK_GENERATION_STRATEGY,
  STUDIO_AGENT_GENERATION_STRATEGY,
  NATIVE_MULTISHOT_GENERATION_STRATEGY,
]);
const PROVIDER_ATTEMPT_TERMINAL_STATUSES = new Set([
  'succeeded',
  'failed',
  'timed_out',
  'canceled',
  'ignored',
]);
// Keep this API-side contract aligned with web/src/lib/studio-seedance-compiler.js.
// The API runtime cannot safely import the web compiler module during Railway boot.
const CURRENT_STUDIO_AGENT_CANON_COMPILER_VERSION = 'seedance_2_0_compiler_v8';
const CURRENT_STUDIO_AGENT_CANON_PLANNER_VERSION = 'seedance_creative_director_v4';
const CURRENT_STUDIO_AGENT_CANON_RENDER_STRATEGY = 'agentic_production_brief';
const START_FRAME_IMAGE_ASPECT_RATIO = '9:16';
const START_FRAME_IMAGE_PROMPT = [
  'Minimally expand this exact food image to 9:16.',
  'Keep the exact same dish, plate, portion, garnish, orientation, camera angle, lens feel, zoom level, crop center, and subject position as the original image.',
  'The source food image is the master and only composition reference.',
  'The dish must remain the same dominant size in frame and in the same location.',
  'Do not zoom out, widen the shot, re-stage the scene, redesign the food, replace the plate, duplicate the dish, or add new foreground props, utensils, hands, or extra objects.',
  'Improve only lighting, texture fidelity, realism, subtle cleanup of distracting incidental clutter, and natural environmental continuation around the existing subject so the result feels like a premium professional restaurant photo and exact first video frame.',
  'If the source image is not already 9:16, extend the existing background, surface, and lighting naturally around the same composition without changing framing or subject placement.',
  'Remove only minor non-essential distractions that do not change the shot.',
  'No readable text, letters, numbers, logos, watermarks, subtitles, captions, or UI.',
  'No new faces, eyes, heads, or people.',
].join(' ');
const MAX_STUDIO_INPUT_IMAGE_BYTES = 10 * 1024 * 1024;
const PROVIDER_SUPPORTED_INPUT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const DISALLOWED_TERMS = [
  /\b(?:nsfw|nudity|nude|porn|sexual)\b/i,
  /\b(?:gore|beheading|dismemberment|graphic violence)\b/i,
  /\b(?:child abuse|minor sexual)\b/i,
];

let generationMetadataSupportCache = null;

function nowIso() {
  return new Date().toISOString();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

function getStudioGenerationTimeoutMs() {
  return parsePositiveInteger(process.env.STUDIO_PROVIDER_GENERATION_TIMEOUT_MS, 15 * 60 * 1000);
}

function resolveGenerationDeadlineAt(startedAt) {
  const startedAtMs = Date.parse(String(startedAt || ''));
  const baselineMs = Number.isFinite(startedAtMs) ? startedAtMs : Date.now();
  return baselineMs + getStudioGenerationTimeoutMs();
}

async function getGenerationMetadataSupport() {
  if (generationMetadataSupportCache) {
    return generationMetadataSupportCache;
  }

  try {
    const result = await query(
      `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'social_video_generations'
          AND column_name IN ('provider_task_ids', 'storyboard_plan', 'qc_report')
      `
    );
    const columns = new Set((result.rows || []).map((row) => String(row.column_name)));
    generationMetadataSupportCache = {
      providerTaskIds: columns.has('provider_task_ids'),
      storyboardPlan: columns.has('storyboard_plan'),
      qcReport: columns.has('qc_report'),
    };
  } catch (error) {
    logger.warn('[Studio] Failed to inspect generation metadata columns, using legacy mode fallback', {
      error: error?.message || String(error),
    });
    generationMetadataSupportCache = {
      providerTaskIds: false,
      storyboardPlan: false,
      qcReport: false,
    };
  }

  generationMetadataSupportCache.all = Boolean(
    generationMetadataSupportCache.providerTaskIds &&
    generationMetadataSupportCache.storyboardPlan &&
    generationMetadataSupportCache.qcReport
  );

  return generationMetadataSupportCache;
}

function withSupportedGenerationMetadataColumns(payload, support) {
  const updates = { ...(payload || {}) };
  if (!support?.providerTaskIds) {
    delete updates.provider_task_ids;
  }
  if (!support?.storyboardPlan) {
    delete updates.storyboard_plan;
  }
  if (!support?.qcReport) {
    delete updates.qc_report;
  }
  return updates;
}

function normalizeChannels(rawChannels) {
  const input = Array.isArray(rawChannels) ? rawChannels : [];
  const cleaned = input
    .map((channel) => String(channel || '').trim().toLowerCase())
    .filter((channel) => ALLOWED_CHANNELS.has(channel));

  if (cleaned.length === 0) {
    return ['instagram', 'facebook'];
  }

  return [...new Set(cleaned)];
}

function isRetryableError(error) {
  return Boolean(error?.retryable);
}

function normalizeErrorMessage(error, fallback = 'Unexpected studio failure') {
  const message = String(error?.message || '').trim();
  if (!message) return fallback;
  return message.length > 500 ? `${message.slice(0, 497)}...` : message;
}

function normalizeErrorCode(error, fallback = 'studio_error') {
  const code = String(error?.code || '').trim();
  if (!code) return fallback;
  return code.slice(0, 80);
}

function safetyCheckText(text) {
  const value = String(text || '');
  return DISALLOWED_TERMS.some((pattern) => pattern.test(value));
}

function runSafetyChecks({ caption, overlayText }) {
  if (safetyCheckText(caption) || safetyCheckText(overlayText)) {
    return {
      ok: false,
      code: 'safety_content_blocked',
      message: 'Content failed safety checks. Remove explicit or sensitive content and try again.',
    };
  }

  return { ok: true };
}

function buildStudioCampaignToken(prefix, projectId) {
  const cleanPrefix = String(prefix || 'STOFR')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'STOFR';
  const suffix = String(projectId || '')
    .replace(/-/g, '')
    .slice(0, 8)
    .toUpperCase() || '00000000';
  return `${cleanPrefix}${suffix}`;
}

function appendStudioOfferCta(text, { keyword, token }) {
  const base = String(text || '').trim();
  const safeKeyword = String(keyword || 'SETTROOFFER')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 24) || 'SETTROOFFER';
  const safeToken = String(token || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 24);

  if (!safeToken) return base;
  if (base.includes(safeToken)) return base;

  const cta = `DM ${safeKeyword} ${safeToken} to order now and redeem this offer.`;
  if (!base) return cta;
  return `${base}\n\n${cta}`;
}

async function getLinkedOfferCampaignForStudioProject(supabase, restaurantId, studioProjectId) {
  const { data: campaign } = await supabase
    .from('sms_campaigns')
    .select('id, offer_id')
    .eq('restaurant_id', restaurantId)
    .eq('studio_project_id', studioProjectId)
    .eq('campaign_kind', 'offer')
    .not('offer_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!campaign?.offer_id) {
    return null;
  }

  const { data: offer } = await supabase
    .from('campaign_offers')
    .select('id, cta_keyword, cta_token_prefix, expires_at')
    .eq('id', campaign.offer_id)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (!offer) {
    return null;
  }

  if (offer.expires_at && new Date(offer.expires_at).getTime() <= Date.now()) {
    return null;
  }

  return {
    campaignId: campaign.id,
    offerId: offer.id,
    ctaKeyword: offer.cta_keyword,
    ctaTokenPrefix: offer.cta_token_prefix,
  };
}

function isMissingPublicationCampaignColumn(error) {
  const message = String(error?.message || '');
  return /column .*campaign_/i.test(message) || /schema cache/i.test(message);
}

async function getProject(supabase, projectId) {
  const { data, error } = await supabase
    .from('social_video_projects')
    .select('*')
    .eq('id', projectId)
    .single();

  if (error || !data) {
    throw new Error('Studio project not found');
  }

  return data;
}

async function getRestaurant(supabase, restaurantId) {
  const { data, error } = await supabase
    .from('restaurants')
    .select(
      'id, name, subscription_plan, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token'
    )
    .eq('id', restaurantId)
    .single();

  if (error || !data) {
    throw new Error('Restaurant not found for studio project');
  }

  return data;
}

async function getLatestGeneration(supabase, projectId) {
  const { data, error } = await supabase
    .from('social_video_generations')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) {
    throw new Error('Failed to load project generation state');
  }

  return data?.[0] || null;
}

async function getGenerationById(supabase, generationId) {
  const { data, error } = await supabase
    .from('social_video_generations')
    .select('*')
    .eq('id', generationId)
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}

async function countChargeableGenerations(supabase, restaurantId) {
  const sinceIso = new Date(Date.now() - SEVEN_DAYS_MS).toISOString();

  const { count, error } = await supabase
    .from('social_video_generations')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', restaurantId)
    .in('status', CHARGEABLE_GENERATION_STATES)
    .gte('created_at', sinceIso);

  if (error) {
    throw new Error('Failed to evaluate studio usage quota');
  }

  return count || 0;
}

async function getQuotaState(supabase, restaurantId, subscriptionPlan) {
  const plan = normalizePlanForStudio(subscriptionPlan);
  const weeklyCap = getWeeklyCapForPlan(plan);
  const used = await countChargeableGenerations(supabase, restaurantId);
  return { plan, weeklyCap, used };
}

function getChannelAvailability(restaurant) {
  return {
    instagram: Boolean(restaurant.instagram_account_id && restaurant.instagram_access_token),
    facebook: Boolean(restaurant.facebook_page_id && restaurant.facebook_page_access_token),
  };
}

function getMissingConnectionMessage(channel) {
  if (channel === 'instagram') {
    return 'Instagram is not connected. Reconnect Instagram in Settings before publishing.';
  }

  return 'Facebook is not connected. Reconnect Facebook in Settings before publishing.';
}

function normalizeStudioModelAlias(modelAlias) {
  const normalized = String(modelAlias || '').trim().toLowerCase();
  if (!normalized || normalized === 'kling_latest' || normalized === 'seedance_latest') {
    return 'seedance_latest';
  }
  return normalized;
}

function getModelAliasOrder(requestedAlias) {
  const aliases = getStudioModelAliases();
  const orderedAliases = [
    requestedAlias,
    aliases.primary,
    aliases.fallback,
  ]
    .map((alias) => normalizeStudioModelAlias(alias))
    .filter(Boolean);

  return [...new Set(orderedAliases)];
}

async function getSignedInputUrl(supabase, inputImagePath) {
  const { data, error } = await supabase
    .storage
    .from('studio-inputs')
    .createSignedUrl(inputImagePath, 60 * 60);

  if (error || !data?.signedUrl) {
    throw new Error('Failed to create signed URL for studio input image');
  }

  return data.signedUrl;
}

async function downloadStorageBuffer(supabase, bucket, path, options = {}) {
  const fetchFn = options.fetchFn || fetch;
  const { data, error } = await supabase
    .storage
    .from(bucket)
    .createSignedUrl(path, 60 * 60);

  if (error || !data?.signedUrl) {
    const err = new Error('Failed to create signed URL for studio input download');
    err.code = 'studio_input_download_failed';
    err.retryable = true;
    throw err;
  }

  const response = await fetchFn(data.signedUrl);
  if (!response.ok) {
    const err = new Error(`Failed to download studio input image (${response.status})`);
    err.code = 'studio_input_download_failed';
    err.retryable = response.status >= 500 || response.status === 429;
    throw err;
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (!buffer.length) {
    const err = new Error('Downloaded studio input image is empty');
    err.code = 'studio_input_download_failed';
    err.retryable = false;
    throw err;
  }

  return buffer;
}

async function fetchVideoBuffer(videoUrl) {
  const response = await fetch(videoUrl);
  if (!response.ok) {
    const err = new Error(`Failed to download generated video (${response.status})`);
    err.code = 'generation_download_failed';
    err.retryable = response.status >= 500 || response.status === 429;
    throw err;
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function updateGenerationStatus(supabase, generationId, updates, generationMetadataSupport = null) {
  const safeUpdates = generationMetadataSupport
    ? withSupportedGenerationMetadataColumns(updates, generationMetadataSupport)
    : updates;
  const { error } = await supabase
    .from('social_video_generations')
    .update(safeUpdates)
    .eq('id', generationId);

  if (error) {
    throw new Error('Failed to update studio generation status');
  }
}

function getStoryboardPhaseState(storyboardPlan) {
  if (!storyboardPlan || typeof storyboardPlan !== 'object') {
    return {
      phase: null,
      shotIndex: null,
      shotCount: null,
    };
  }

  const inferredShotCount = Array.isArray(storyboardPlan.shots) && storyboardPlan.shots.length > 0
    ? storyboardPlan.shots.length
    : null;

  return {
    phase: String(storyboardPlan.current_phase || '').trim().toLowerCase() || null,
    shotIndex: parsePositiveInteger(storyboardPlan.current_shot_index, null),
    shotCount: parsePositiveInteger(storyboardPlan.current_shot_count, inferredShotCount),
  };
}

function arePhaseStatesEqual(left, right) {
  return (
    String(left?.phase || '') === String(right?.phase || '') &&
    (left?.shotIndex || null) === (right?.shotIndex || null) &&
    (left?.shotCount || null) === (right?.shotCount || null)
  );
}

function buildGenerationPhaseEvent({
  generation,
  project,
  storyboardPlan,
  eventType,
  phase,
  shotIndex = null,
  shotCount = null,
  metadata = {},
}) {
  const generationStrategy = String(storyboardPlan?.generation_strategy || '').trim();
  const normalizedPhase = String(phase || '').trim().toLowerCase();
  if (!generation?.id || !project?.id || !project?.restaurant_id || !generationStrategy || !normalizedPhase) {
    return null;
  }

  return {
    generation_id: generation.id,
    project_id: project.id,
    restaurant_id: project.restaurant_id,
    provider: String(generation.provider || '').trim()
      || getStudioSeedanceProviderRouting().primary
      || ATLAS_PROVIDER_NAME,
    resolved_model_id: String(generation.resolved_model_id || '').trim()
      || normalizeStudioModelAlias(generation.model_alias),
    generation_strategy: generationStrategy,
    phase: normalizedPhase,
    shot_index: shotIndex,
    shot_count: shotCount,
    event_type: eventType,
    metadata: {
      attempt: getGenerationAttempt(storyboardPlan),
      ...metadata,
    },
  };
}

function buildPhaseTransitionEvents({
  generation,
  project,
  storyboardPlan,
  previousPhaseState,
  nextPhaseState,
  metadata = {},
}) {
  if (arePhaseStatesEqual(previousPhaseState, nextPhaseState)) {
    return [];
  }

  const events = [];

  if (previousPhaseState?.phase) {
    const phaseCompletedEvent = buildGenerationPhaseEvent({
      generation,
      project,
      storyboardPlan,
      eventType: 'phase_completed',
      phase: previousPhaseState.phase,
      shotIndex: previousPhaseState.shotIndex,
      shotCount: previousPhaseState.shotCount,
      metadata,
    });
    if (phaseCompletedEvent) {
      events.push(phaseCompletedEvent);
    }
  }

  if (nextPhaseState?.phase) {
    const phaseEnteredEvent = buildGenerationPhaseEvent({
      generation,
      project,
      storyboardPlan,
      eventType: 'phase_entered',
      phase: nextPhaseState.phase,
      shotIndex: nextPhaseState.shotIndex,
      shotCount: nextPhaseState.shotCount,
      metadata,
    });
    if (phaseEnteredEvent) {
      events.push(phaseEnteredEvent);
    }
  }

  return events;
}

async function insertGenerationPhaseEvents(supabase, events) {
  const rows = Array.isArray(events) ? events.filter(Boolean) : [];
  if (rows.length === 0) {
    return;
  }

  const { error } = await supabase
    .from('social_video_generation_phase_events')
    .insert(rows);

  if (error) {
    throw new Error('Failed to persist studio generation phase events');
  }
}

async function markProjectStatus(supabase, projectId, status, agentStatus = null) {
  const updates = { status, updated_at: nowIso() };
  if (typeof agentStatus === 'string' && agentStatus.trim()) {
    updates.agent_status = agentStatus;
  }
  const { error } = await supabase
    .from('social_video_projects')
    .update(updates)
    .eq('id', projectId);

  if (error) {
    throw new Error('Failed to update studio project status');
  }
}

async function failGenerationAndProject({
  supabase,
  projectId,
  generationId,
  code,
  message,
  timedOut = false,
  generation = null,
  project = null,
  storyboardPlan = null,
  phaseState = null,
}) {
  if (generationId) {
    await updateGenerationStatus(supabase, generationId, {
      status: timedOut ? 'timed_out' : 'failed',
      failure_code: code,
      failure_message: message,
      completed_at: nowIso(),
    });

    if (generation && project && storyboardPlan) {
      await insertGenerationPhaseEvents(supabase, [
        ...(phaseState?.phase
          ? buildPhaseTransitionEvents({
            generation,
            project,
            storyboardPlan,
            previousPhaseState: phaseState,
            nextPhaseState: null,
            metadata: { failure_code: code, timed_out: timedOut },
          })
          : []),
        buildGenerationPhaseEvent({
          generation,
          project,
          storyboardPlan,
          eventType: 'generation_failed',
          phase: phaseState?.phase || 'failed',
          shotIndex: phaseState?.shotIndex || null,
          shotCount: phaseState?.shotCount || null,
          metadata: {
            failure_code: code,
            failure_message: message,
            timed_out: timedOut,
          },
        }),
      ]);
    }
  }

  await markProjectStatus(supabase, projectId, 'failed', 'ready_to_generate');
}

function normalizeTransition(transition) {
  const type = String(transition?.type || 'hard_cut').trim().toLowerCase();
  const durationMs = Number(transition?.duration_ms ?? 0);
  if (type === 'dissolve' && Number.isFinite(durationMs) && durationMs > 0) {
    return {
      type: 'dissolve',
      duration_ms: durationMs,
    };
  }

  return {
    type: 'hard_cut',
    duration_ms: 0,
  };
}

function buildStoryboardSamplePercents(shots = [], totalDurationSeconds = 9) {
  const normalizedTotal = Math.max(0.1, Number(totalDurationSeconds) || 9);
  const inputShots = Array.isArray(shots) ? shots : [];
  const percents = [];
  let cursor = 0;

  for (const shot of inputShots) {
    const duration = Math.max(0.1, Number(shot?.target_duration_seconds) || 0);
    const midpoint = cursor + (duration / 2);
    percents.push(Math.max(1, Math.min(99, Number(((midpoint / normalizedTotal) * 100).toFixed(3)))));
    cursor += duration;
  }

  if (percents.length === 0) {
    return [20, 50, 80];
  }

  return [...new Set(percents)];
}

function normalizeStoryboardShots(rawShots = []) {
  const shots = Array.isArray(rawShots) ? rawShots : [];
  return shots.slice(0, MAX_STUDIO_SHOTS).map((shot, index) => ({
    shot_id: String(shot?.shot_id || `shot_${index + 1}`),
    target_duration_seconds: Number(shot?.target_duration_seconds || 0),
    intent: String(shot?.intent || ''),
    camera: String(shot?.camera || ''),
    motion: String(shot?.motion || ''),
    model_prompt: String(shot?.model_prompt || ''),
    transition_to_next: normalizeTransition(shot?.transition_to_next),
    textlessness_priority: 'strict',
  }));
}

function normalizeStringList(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values
    .map((value) => String(value || '').trim())
    .filter(Boolean))];
}

function buildPromptMetadata(runtimePromptPayload = {}) {
  const promptRecipeVersion = String(runtimePromptPayload?.prompt_recipe_version || '').trim() || 'appetite_v1';
  const psychologyObjective = String(runtimePromptPayload?.psychology_objective || '').trim()
    || 'hunger_stimulation_and_dm_intent';
  const evidencePriority = normalizeStringList(runtimePromptPayload?.evidence_priority);
  const riskFlags = normalizeStringList(
    runtimePromptPayload?.risk_flags ||
    runtimePromptPayload?.template?.risk_flags ||
    []
  );

  return {
    prompt_recipe_version: promptRecipeVersion,
    psychology_objective: psychologyObjective,
    evidence_priority: evidencePriority,
    risk_flags: riskFlags,
  };
}

function getGenerationAttempt(storyboardPlan) {
  const parsed = Number.parseInt(String(storyboardPlan?.attempt || '1'), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 1;
  return parsed;
}

function coerceJsonObject(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return null;
}

function isSingleTaskGenerationStrategy(strategy) {
  return SINGLE_TASK_GENERATION_STRATEGIES.has(String(strategy || '').trim().toLowerCase());
}

function getSingleTaskSubmissionSettings(storyboardPlan) {
  const parsed = coerceJsonObject(storyboardPlan?.single_task_submission);
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }

  const prompt = String(parsed.prompt || '').trim();
  if (!prompt) {
    return null;
  }

  return {
    prompt,
    durationSeconds: Math.max(1, Math.min(15, Number(parsed.duration_seconds || 9) || 9)),
    aspectRatio: String(parsed.aspect_ratio || '9:16').trim() || '9:16',
    resolution: String(parsed.resolution || '720p').trim() || '720p',
    generateAudio: parsed.generate_audio !== false,
  };
}

function getProviderTaskIdsFromGeneration(generation) {
  const raw = coerceJsonObject(generation?.provider_task_ids);
  if (!Array.isArray(raw)) return [];

  const generationStrategy = String(generation?.storyboard_plan?.generation_strategy || '').trim().toLowerCase();
  return raw
    .map((entry, index) => ({
      shot_id: String(entry?.shot_id || `shot_${index + 1}`),
      shot_index: Number.parseInt(String(entry?.shot_index || index + 1), 10) || index + 1,
      provider: String(entry?.provider || generation?.provider || '').trim().toLowerCase() || null,
      attempt_kind: String(entry?.attempt_kind || '').trim().toLowerCase() || null,
      attempt_index: Number.parseInt(String(entry?.attempt_index || index + 1), 10) || index + 1,
      external_task_id: String(entry?.external_task_id || '').trim(),
      resolved_model_id: String(entry?.resolved_model_id || '').trim(),
      status: String(entry?.status || '').trim().toLowerCase() || 'submitted',
      submitted_at: String(entry?.submitted_at || '').trim() || null,
      terminal_at: String(entry?.terminal_at || '').trim() || null,
      terminal_status: String(entry?.terminal_status || '').trim().toLowerCase() || null,
      fallback_reason: String(entry?.fallback_reason || '').trim() || null,
      is_single_task_attempt:
        entry?.is_single_task_attempt === true ||
        Boolean(entry?.attempt_kind) ||
        String(entry?.provider || '').trim().length > 0 ||
        (
          isSingleTaskGenerationStrategy(generationStrategy) &&
          raw.length <= 2
        ),
    }))
    .filter((entry) => entry.external_task_id);
}

function getStoryboardPlanFromGeneration(generation) {
  const parsed = coerceJsonObject(generation?.storyboard_plan);
  if (!parsed || typeof parsed !== 'object') return null;

  const shots = normalizeStoryboardShots(parsed.shots || []);
  if (shots.length === 0) return null;

  return {
    template_id: String(parsed.template_id || DEFAULT_STUDIO_TEMPLATE_ID),
    attempt: getGenerationAttempt(parsed),
    total_duration_seconds: Number(parsed.total_duration_seconds || getStoryboardDurationSeconds(shots)),
    generation_strategy: String(parsed.generation_strategy || 'legacy_stitch'),
    prompt_recipe_version: String(parsed.prompt_recipe_version || '').trim() || null,
    psychology_objective: String(parsed.psychology_objective || '').trim() || null,
    evidence_priority: normalizeStringList(parsed.evidence_priority),
    risk_flags: normalizeStringList(parsed.risk_flags),
    prepared_input_path: String(parsed.prepared_input_path || '').trim() || null,
    single_task_submission: getSingleTaskSubmissionSettings(parsed),
    shots,
  };
}

function getCreativePackageFromProject(project) {
  const parsed = coerceJsonObject(project?.creative_package);
  if (!parsed || typeof parsed !== 'object') return null;
  return parsed;
}

function normalizeCreativeShotPlan(rawShotPlan = []) {
  const beats = Array.isArray(rawShotPlan) ? rawShotPlan : [];
  return beats
    .map((beat, index) => {
      const startSec = Number(beat?.start_sec ?? beat?.startSeconds ?? 0);
      const endSec = Number(beat?.end_sec ?? beat?.endSeconds ?? 0);
      const duration = Number((Math.max(0.1, endSec - startSec)).toFixed(3));
      return {
        shot_id: String(beat?.beat_id || `beat_${index + 1}`),
        target_duration_seconds: duration,
        intent: String(beat?.intent || ''),
        camera: String(beat?.camera || ''),
        motion: String(beat?.motion || ''),
        model_prompt: String(beat?.sensory_goal || beat?.intent || ''),
        transition_to_next: index === beats.length - 1
          ? null
          : { type: 'hard_cut', duration_ms: 0 },
        textlessness_priority: 'strict',
      };
    })
    .filter((beat) => beat.target_duration_seconds > 0);
}

function isStudioAgentProject(creativePackage) {
  return Boolean(
    creativePackage &&
      (
        creativePackage.ready_to_generate ||
        creativePackage.selected_concept ||
        creativePackage.generation_package ||
        creativePackage.seedance_planning_canon
      )
  );
}

function getSeedanceCanonFromCreativePackage(creativePackage) {
  const canon = coerceJsonObject(creativePackage?.seedance_planning_canon);
  if (!canon || typeof canon !== 'object') {
    return null;
  }
  return canon;
}

function normalizeCanonContractValue(value) {
  return String(value || '').trim();
}

function isCurrentStudioAgenticCanonContract({ canon, generationPackage }) {
  return (
    normalizeCanonContractValue(canon?.compiler_version) === CURRENT_STUDIO_AGENT_CANON_COMPILER_VERSION
    && normalizeCanonContractValue(canon?.planner_version) === CURRENT_STUDIO_AGENT_CANON_PLANNER_VERSION
    && normalizeCanonContractValue(generationPackage?.compiler_version) === CURRENT_STUDIO_AGENT_CANON_COMPILER_VERSION
    && normalizeCanonContractValue(generationPackage?.planner_version) === CURRENT_STUDIO_AGENT_CANON_PLANNER_VERSION
    && normalizeCanonContractValue(generationPackage?.render_strategy) === CURRENT_STUDIO_AGENT_CANON_RENDER_STRATEGY
  );
}

function getCompiledAgentPromptFromCreativePackage(creativePackage) {
  const canon = getSeedanceCanonFromCreativePackage(creativePackage);
  const generationPackage = coerceJsonObject(creativePackage?.generation_package);
  const prompt = String(generationPackage?.main_prompt || '').trim();

  if (!canon?.compiler_version) {
    const err = new Error('Creative package is missing a Seedance planning canon');
    err.code = 'creative_package_canon_missing';
    err.retryable = false;
    throw err;
  }

  if (canon?.needs_clarification === true) {
    const err = new Error('Creative package still needs clarification before generation');
    err.code = 'creative_package_needs_clarification';
    err.retryable = false;
    throw err;
  }

  if (!isCurrentStudioAgenticCanonContract({ canon, generationPackage })) {
    const err = new Error('Creative package is using a stale Studio Agent canon and must be replanned');
    err.code = 'creative_package_compiler_stale';
    err.retryable = false;
    throw err;
  }

  if (!prompt) {
    const err = new Error('Creative package is missing a compiled Seedance prompt');
    err.code = 'creative_package_prompt_missing';
    err.retryable = false;
    throw err;
  }

  return {
    canon,
    generationPackage,
    prompt,
  };
}

function buildPromptMetadataFromCreativePackage(creativePackage) {
  const generationPackage = coerceJsonObject(creativePackage?.generation_package);
  const canon = getSeedanceCanonFromCreativePackage(creativePackage);
  return {
    prompt_recipe_version:
      String(generationPackage?.compiler_version || '').trim()
      || String(canon?.compiler_version || '').trim()
      || STUDIO_AGENT_PROMPT_RECIPE_VERSION,
    psychology_objective: String(creativePackage?.optimization_policy || '').trim()
      || 'user_intent_first_creative_direction',
    evidence_priority: normalizeStringList(
      creativePackage?.trend_snapshot?.patterns ||
      creativePackage?.trend_signals?.signals ||
      []
    ),
    risk_flags: normalizeStringList(creativePackage?.image_analysis?.visual_risks || []),
  };
}

function buildGenerationSubmissionContext({
  project,
  restaurant,
  modelAlias,
  retryIndex = 0,
}) {
  const creativePackage = getCreativePackageFromProject(project);
  const agentProject = isStudioAgentProject(creativePackage);
  const hasAgentCreativePackage = Boolean(
    creativePackage?.ready_to_generate &&
    getSeedanceCanonFromCreativePackage(creativePackage)?.compiler_version &&
    String(coerceJsonObject(creativePackage?.generation_package)?.main_prompt || '').trim()
  );

  if (agentProject && !hasAgentCreativePackage) {
    getCompiledAgentPromptFromCreativePackage(creativePackage);
  }

  const templateId = hasAgentCreativePackage
    ? String(
      creativePackage?.selected_creative_mode_id ||
        creativePackage?.selected_creative_mode ||
        'agent_first_studio'
    )
    : extractTemplateIdFromPrompt(project.prompt);
  const compiledAgentPrompt = hasAgentCreativePackage
    ? getCompiledAgentPromptFromCreativePackage(creativePackage)
    : null;
  const runtimePromptPayload = hasAgentCreativePackage
    ? {
      schema: 'settro.studio.agent.v1',
      prompt_recipe_version:
        String(compiledAgentPrompt?.generationPackage?.compiler_version || '').trim()
        || String(compiledAgentPrompt?.canon?.compiler_version || '').trim()
        || STUDIO_AGENT_PROMPT_RECIPE_VERSION,
      psychology_objective: String(creativePackage?.optimization_policy || '').trim()
        || 'user_intent_first_creative_direction',
      evidence_priority: normalizeStringList(creativePackage?.trend_signals?.signals || []),
      project_id: project.id,
      provider_target: SEEDANCE_AGENT_GENERATION_STRATEGY,
      template: {
        id: templateId,
        name: String(creativePackage?.selected_creative_mode || 'Agent First Studio'),
        creative_intent: String(creativePackage?.concept_summary || ''),
        main_prompt: compiledAgentPrompt?.prompt || '',
        render_strategy: String(compiledAgentPrompt?.generationPackage?.render_strategy || '').trim() || null,
        risk_flags: normalizeStringList(creativePackage?.image_analysis?.visual_risks || []),
      },
      storyboard: {
        pacing_model: 'agent_first',
        narrative_flow: ['hook', 'escalate', 'convert'],
        shots: normalizeCreativeShotPlan(creativePackage?.shot_plan || []),
      },
      format_constraints: {
        aspect_ratio: '9:16',
        duration_seconds: 9,
        clip_duration_seconds: 9,
      },
      negative_prompt: [],
      risk_flags: normalizeStringList(creativePackage?.image_analysis?.visual_risks || []),
    }
    : buildRuntimePromptPayload({
      templateId,
      restaurantName: restaurant?.name,
      projectId: project.id,
    });
  const promptMetadata = hasAgentCreativePackage
    ? buildPromptMetadataFromCreativePackage(creativePackage)
    : buildPromptMetadata(runtimePromptPayload);
  const promptV3Enabled = hasAgentCreativePackage ? true : isStudioPromptV3Enabled();
  const rawShots = hasAgentCreativePackage
    ? normalizeCreativeShotPlan(creativePackage?.shot_plan || [])
    : normalizeStoryboardShots(runtimePromptPayload?.storyboard?.shots || []);
  const storyboardShots = promptV3Enabled
    ? rawShots
    : [{
      ...(rawShots[0] || {
        shot_id: 'shot_1',
        intent: 'single-shot fallback',
        camera: '',
        motion: '',
      }),
      target_duration_seconds: 9,
      transition_to_next: { type: 'hard_cut', duration_ms: 0 },
      textlessness_priority: 'strict',
    }];

  if (storyboardShots.length === 0) {
    const err = new Error(hasAgentCreativePackage
      ? 'Creative package shot plan is missing'
      : 'No storyboard shots found for template');
    err.code = hasAgentCreativePackage
      ? 'creative_package_shot_plan_missing'
      : 'storyboard_missing';
    err.retryable = false;
    throw err;
  }

  const totalDurationSeconds = getStoryboardDurationSeconds(storyboardShots);
  if (promptV3Enabled && Math.abs(totalDurationSeconds - 9) > 0.05) {
    const err = new Error(`Storyboard duration must equal 9.0s (got ${totalDurationSeconds.toFixed(2)}s)`);
    err.code = 'storyboard_duration_invalid';
    err.retryable = false;
    throw err;
  }

  return {
    aliases: getModelAliasOrder(modelAlias),
    creativePackage,
    hasAgentCreativePackage,
    runtimePromptPayload,
    storyboardShots,
    storyboardPlan: {
      template_id: templateId,
      attempt: Math.max(1, Number.parseInt(String(retryIndex || 0), 10) + 1),
      total_duration_seconds: Number((promptV3Enabled ? totalDurationSeconds : 9).toFixed(3)),
      ...promptMetadata,
      shots: storyboardShots,
      generation_strategy: hasAgentCreativePackage
        ? SEEDANCE_AGENT_GENERATION_STRATEGY
        : SEEDANCE_SINGLE_TASK_GENERATION_STRATEGY,
      current_phase: PREPARING_START_FRAME_PHASE,
      current_shot_index: 0,
      current_shot_count: storyboardShots.length,
    },
  };
}

function buildSeedanceSingleTaskInputFromCreativePackage(creativePackage, retryIndex = 0) {
  const safeRetryIndex = Math.max(0, Number.parseInt(String(retryIndex || 0), 10));
  const { prompt: promptBase } = getCompiledAgentPromptFromCreativePackage(creativePackage);

  const retryClause = safeRetryIndex > 0
    ? '\nRetry focus: aggressively suppress any text-like glyphs, labels, packaging lettering, signage, UI, or face-like artifacts.'
    : '';

  return {
    prompt: `${promptBase}${retryClause}`.trim(),
    durationSeconds: 9,
    aspectRatio: '9:16',
    resolution: '720p',
    generateAudio: true,
    watermark: false,
  };
}

function verifyMasterProbeOrThrow(probe, fallbackCode = 'aspect_ratio_enforcement_failed') {
  const master = getVideoMasterSpec();
  if (probe?.width !== master.width || probe?.height !== master.height) {
    const err = new Error(`Expected ${master.width}x${master.height} output, got ${probe?.width}x${probe?.height}`);
    err.code = fallbackCode;
    err.retryable = false;
    throw err;
  }
}

async function uploadInputImage(supabase, inputPath, buffer, contentType = 'image/jpeg') {
  const normalizedContentType = String(contentType || 'image/jpeg').trim().toLowerCase() || 'image/jpeg';
  const { error } = await supabase
    .storage
    .from('studio-inputs')
    .upload(inputPath, buffer, {
      contentType: normalizedContentType,
      upsert: true,
    });

  if (error) {
    const err = new Error('Failed to store prepared studio input image');
    err.code = 'studio_input_upload_failed';
    err.retryable = true;
    throw err;
  }
}

async function uploadOutputVideo(supabase, outputPath, buffer, contentType = 'video/mp4') {
  const normalizedContentType = String(contentType || 'video/mp4').trim().toLowerCase() || 'video/mp4';
  const { error } = await supabase
    .storage
    .from('studio-outputs')
    .upload(outputPath, buffer, {
      contentType: normalizedContentType,
      upsert: true,
      cacheControl: '3600',
    });

  if (error) {
    const err = new Error('Failed to store generated studio output video');
    err.code = 'studio_output_upload_failed';
    err.retryable = true;
    throw err;
  }
}

function inferImageMimeTypeFromPath(filePath) {
  const normalized = String(filePath || '').trim().toLowerCase();
  if (normalized.endsWith('.png')) return 'image/png';
  if (normalized.endsWith('.webp')) return 'image/webp';
  if (normalized.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function getImageExtensionFromMimeType(mimeType) {
  const normalized = String(mimeType || '').trim().toLowerCase();
  if (normalized.includes('png')) return 'png';
  if (normalized.includes('webp')) return 'webp';
  if (normalized.includes('gif')) return 'gif';
  return 'jpg';
}

function normalizeImageContentType(mimeType, fallback = 'image/jpeg') {
  const normalized = String(mimeType || '').trim().toLowerCase();
  if (!normalized) return fallback;
  if (normalized === 'image/jpg') return 'image/jpeg';
  return normalized;
}

async function prepareStartFrameUploadAsset(startFrame, options = {}) {
  const normalizePreparedInput = options.normalizePreparedInputFn || normalizeImageBufferToVertical;
  const normalizedContentType = normalizeImageContentType(startFrame?.contentType);
  const sourceBuffer = Buffer.isBuffer(startFrame?.buffer)
    ? startFrame.buffer
    : Buffer.from(startFrame?.buffer || []);

  if (!sourceBuffer.length) {
    const err = new Error('Prepared Nano Banana start frame is empty');
    err.code = 'studio_input_prepare_failed';
    err.retryable = false;
    throw err;
  }

  if (
    PROVIDER_SUPPORTED_INPUT_IMAGE_TYPES.has(normalizedContentType) &&
    sourceBuffer.length <= MAX_STUDIO_INPUT_IMAGE_BYTES
  ) {
    return {
      buffer: sourceBuffer,
      contentType: normalizedContentType,
      extension: getImageExtensionFromMimeType(normalizedContentType),
      transformed: false,
    };
  }

  const normalizedBuffer = await normalizePreparedInput(sourceBuffer, getVideoMasterSpec());
  if (!normalizedBuffer?.length) {
    const err = new Error('Prepared Nano Banana start frame normalization returned empty output');
    err.code = 'studio_input_prepare_failed';
    err.retryable = false;
    throw err;
  }

  if (normalizedBuffer.length > MAX_STUDIO_INPUT_IMAGE_BYTES) {
    const err = new Error('Prepared Nano Banana start frame exceeds 10MB provider input limit after normalization');
    err.code = 'studio_input_prepare_failed';
    err.retryable = false;
    throw err;
  }

  return {
    buffer: normalizedBuffer,
    contentType: 'image/jpeg',
    extension: 'jpg',
    transformed: true,
    originalContentType: normalizedContentType,
    originalBytes: sourceBuffer.length,
  };
}

async function prepareEnhancedStartFrameInputImageAsset(supabase, project, options = {}) {
  const downloadInput = options.downloadInputFn || ((client, bucket, path) => (
    downloadStorageBuffer(client, bucket, path, {
      fetchFn: options.fetchFn,
    })
  ));
  const uploadInput = options.uploadInputFn || uploadInputImage;
  const signInput = options.signInputFn || getSignedInputUrl;
  const nanoBanana = options.nanoBananaFn || upscaleWithNanoBananaImage;
  const prepareUploadAsset = options.prepareUploadAssetFn || prepareStartFrameUploadAsset;
  const geminiConfig = options.geminiConfig || getGeminiNanoBananaConfig();
  const sourceImageBuffer = await downloadInput(supabase, 'studio-inputs', project.input_image_path);
  const sourceMimeType = inferImageMimeTypeFromPath(project.input_image_path);
  const nanoBananaInputs = [
    {
      imageBuffer: sourceImageBuffer,
      mimeType: sourceMimeType,
    },
  ];

  try {
    const generatedStartFrame = await nanoBanana({
      inputImages: nanoBananaInputs,
      prompt: START_FRAME_IMAGE_PROMPT,
      aspectRatio: START_FRAME_IMAGE_ASPECT_RATIO,
      config: geminiConfig,
    });
    const uploadAsset = await prepareUploadAsset(generatedStartFrame, {
      normalizePreparedInputFn: options.normalizePreparedInputFn,
    });
    const outputExtension = uploadAsset.extension;
    const preparedInputPath = `${project.restaurant_id}/${project.id}/start-frame-input.${outputExtension}`;
    await uploadInput(
      supabase,
      preparedInputPath,
      uploadAsset.buffer,
      uploadAsset.contentType
    );

    logger.info('[Studio] Prepared Nano Banana start frame image', {
      projectId: project.id,
      restaurantId: project.restaurant_id,
      sourcePath: project.input_image_path,
      inputMode: 'single_image_shot_enhancer',
      promptMode: 'single_image_9x16_expansion',
      inputImageCount: nanoBananaInputs.length,
      preparedPath: preparedInputPath,
      aspectRatio: START_FRAME_IMAGE_ASPECT_RATIO,
      contentType: uploadAsset.contentType,
      bytes: uploadAsset.buffer.length,
      sourceBytes: sourceImageBuffer.length,
      normalizedForUpload: uploadAsset.transformed,
    });

    return {
      preparedInputPath,
      inputImageUrl: await signInput(supabase, preparedInputPath),
    };
  } catch (error) {
    const wrapped = new Error(
      `Failed to prepare Nano Banana start frame image: ${normalizeErrorMessage(error, 'Unknown Nano Banana error')}`
    );
    wrapped.code = String(error?.code || '').trim() || 'start_frame_prepare_failed';
    wrapped.retryable = isRetryableError(error);
    if (error?.statusCode) {
      wrapped.statusCode = error.statusCode;
    }
    wrapped.cause = error;
    throw wrapped;
  }
}

async function prepareEnhancedStartFrameInputImageUrl(supabase, project, options = {}) {
  const preparedAsset = await prepareEnhancedStartFrameInputImageAsset(supabase, project, options);
  return preparedAsset.inputImageUrl;
}

function getResolvedModelCandidate(provider, modelAlias, requestOptions = {}) {
  if (typeof provider?.resolveModelCandidatesForRequest === 'function') {
    const candidates = provider.resolveModelCandidatesForRequest(modelAlias, requestOptions);
    if (Array.isArray(candidates) && candidates.length > 0) {
      return String(candidates[0]);
    }
  }

  if (typeof provider?.resolveModel === 'function') {
    const resolvedModelId = provider.resolveModel(modelAlias)?.resolvedModelId;
    if (resolvedModelId) {
      return String(resolvedModelId);
    }
  }

  return normalizeStudioModelAlias(modelAlias);
}

async function createPendingGenerationRecord({
  supabase,
  project,
  providerName,
  modelAlias,
  resolvedModelId,
  storyboardPlan,
  generationStartedAt,
  generationMetadataSupport,
}) {
  const generationInsertPayload = withSupportedGenerationMetadataColumns({
    project_id: project.id,
    restaurant_id: project.restaurant_id,
    provider: providerName,
    model_alias: modelAlias,
    resolved_model_id: resolvedModelId,
    external_task_id: null,
    provider_task_ids: [],
    storyboard_plan: storyboardPlan,
    qc_report: null,
    status: 'submitted',
    source_video_path: null,
    failure_code: null,
    failure_message: null,
    started_at: generationStartedAt,
    completed_at: null,
  }, generationMetadataSupport);

  const { data, error } = await supabase
    .from('social_video_generations')
    .insert(generationInsertPayload)
    .select('*')
    .single();

  if (error || !data) {
    const err = new Error('Failed to create generation record before provider task submission');
    err.code = 'generation_record_create_failed';
    err.retryable = true;
    throw err;
  }

  await supabase
    .from('social_video_projects')
    .update({
      status: 'generating',
      agent_status: 'generating',
      last_generation_id: data.id,
      updated_at: nowIso(),
    })
    .eq('id', project.id);

  await insertGenerationPhaseEvents(supabase, [
    buildGenerationPhaseEvent({
      generation: data,
      project,
      storyboardPlan,
      eventType: 'phase_entered',
      phase: storyboardPlan.current_phase || PREPARING_START_FRAME_PHASE,
      shotIndex: null,
      shotCount: storyboardPlan.current_shot_count || storyboardPlan.shots?.length || null,
    }),
  ]);

  return data;
}

async function persistSubmittedGeneration({
  supabase,
  project,
  generationRecord,
  modelAlias,
  taskProvider,
  resolvedModelId,
  externalTaskId,
  providerTaskIds,
  storyboardPlan,
  generationStartedAt,
  generationMetadataSupport,
}) {
  await updateGenerationStatus(supabase, generationRecord.id, {
    provider: taskProvider,
    model_alias: modelAlias,
    resolved_model_id: resolvedModelId,
    external_task_id: externalTaskId,
    provider_task_ids: providerTaskIds,
    storyboard_plan: storyboardPlan,
    status: 'submitted',
    source_video_path: null,
    failure_code: null,
    failure_message: null,
    started_at: generationStartedAt,
    completed_at: null,
  }, generationMetadataSupport);

  const updatedGenerationRecord = {
    ...generationRecord,
    provider: taskProvider,
    model_alias: modelAlias,
    resolved_model_id: resolvedModelId,
    external_task_id: externalTaskId,
    provider_task_ids: providerTaskIds,
    storyboard_plan: storyboardPlan,
    status: 'submitted',
    source_video_path: null,
    failure_code: null,
    failure_message: null,
    started_at: generationStartedAt,
    completed_at: null,
  };

  await insertGenerationPhaseEvents(
    supabase,
    buildPhaseTransitionEvents({
      generation: updatedGenerationRecord,
      project,
      storyboardPlan,
      previousPhaseState: getStoryboardPhaseState(generationRecord.storyboard_plan),
      nextPhaseState: getStoryboardPhaseState(storyboardPlan),
    })
  );

  await supabase
    .from('social_video_projects')
    .update({
      status: 'generating',
      agent_status: 'generating',
      last_generation_id: generationRecord.id,
      updated_at: nowIso(),
    })
    .eq('id', project.id);

  return updatedGenerationRecord;
}

function buildSingleTaskProviderAttempt({
  provider,
  attemptKind,
  attemptIndex,
  externalTaskId,
  resolvedModelId,
  fallbackReason = null,
  submittedAt = nowIso(),
}) {
  return {
    shot_id: 'single_task_sequence',
    shot_index: 1,
    provider,
    attempt_kind: attemptKind,
    attempt_index: attemptIndex,
    external_task_id: externalTaskId,
    resolved_model_id: resolvedModelId,
    status: 'submitted',
    submitted_at: submittedAt,
    terminal_at: null,
    terminal_status: null,
    fallback_reason: fallbackReason,
    is_single_task_attempt: true,
  };
}

async function submitSingleTaskGeneration({
  provider,
  modelAlias,
  runtimePromptPayload,
  singleTaskInputOverride = null,
  storyboardShots,
  inputImageUrl,
  retryIndex,
  generationDeadlineAt,
  fallbackReason = null,
  attemptKind = 'primary',
  attemptIndex = 1,
}) {
  const singleTaskInput = singleTaskInputOverride || buildSeedanceSingleTaskInput({
    runtimePayload: {
      ...runtimePromptPayload,
      storyboard: {
        ...(runtimePromptPayload?.storyboard || {}),
        shots: storyboardShots,
      },
    },
    retryIndex,
  });

  const task = await provider.createTask({
    modelAlias,
    prompt: singleTaskInput.prompt,
    inputImageUrl,
    durationSeconds: singleTaskInput.durationSeconds,
    aspectRatio: singleTaskInput.aspectRatio,
    resolution: singleTaskInput.resolution,
    generateAudio: singleTaskInput.generateAudio,
    deadlineAt: generationDeadlineAt,
  });

  const providerTaskIds = [buildSingleTaskProviderAttempt({
    provider: task.provider,
    attemptKind,
    attemptIndex,
    externalTaskId: task.externalTaskId,
    resolvedModelId: task.resolvedModelId,
    fallbackReason,
  })];

  return {
    provider: task.provider,
    resolvedModelId: task.resolvedModelId,
    externalTaskId: task.externalTaskId,
    providerTaskIds,
    singleTaskSubmission: {
      prompt: singleTaskInput.prompt,
      duration_seconds: singleTaskInput.durationSeconds,
      aspect_ratio: singleTaskInput.aspectRatio,
      resolution: singleTaskInput.resolution,
      generate_audio: singleTaskInput.generateAudio,
    },
  };
}

async function createGenerationTask({
  supabase,
  project,
  restaurant,
  modelAlias,
  provider,
  inputImageUrl,
  preparedInputPath = null,
  existingGeneration = null,
  precomputedContext = null,
  retryIndex = 0,
  generationMetadataSupport = { all: true, providerTaskIds: true, storyboardPlan: true, qcReport: true },
}) {
  const submissionContext = precomputedContext || buildGenerationSubmissionContext({
    project,
    restaurant,
    modelAlias,
    retryIndex,
  });
  const {
    aliases,
    creativePackage,
    hasAgentCreativePackage,
    runtimePromptPayload,
    storyboardPlan: baseStoryboardPlan,
    storyboardShots,
  } = submissionContext;
  const storyboardPlan = {
    ...baseStoryboardPlan,
    prepared_input_path: String(preparedInputPath || baseStoryboardPlan?.prepared_input_path || '').trim() || null,
  };

  const safety = runSafetyChecks({
    caption: project.caption,
    overlayText: project.overlay_text,
  });

  if (!safety.ok) {
    const err = new Error(safety.message);
    err.code = safety.code;
    err.retryable = false;
    throw err;
  }

  let lastError = null;
  const generationStartedAt = existingGeneration?.started_at || nowIso();
  const generationDeadlineAt = resolveGenerationDeadlineAt(generationStartedAt);
  const initialResolvedModelId = getResolvedModelCandidate(provider, aliases[0], {
    durationSeconds: storyboardPlan.total_duration_seconds,
    requiredCapabilities: {
      supportsAspectRatio: true,
    },
    strictCapabilities: true,
  });
  const pendingGenerationRecord = existingGeneration || await createPendingGenerationRecord({
    supabase,
    project,
    providerName: provider?.providerName || ATLAS_PROVIDER_NAME,
    modelAlias: aliases[0],
    resolvedModelId: initialResolvedModelId,
    storyboardPlan,
    generationStartedAt,
    generationMetadataSupport,
  });
  const singleTaskInputOverride = hasAgentCreativePackage
    ? buildSeedanceSingleTaskInputFromCreativePackage(creativePackage, retryIndex)
    : null;

  for (const alias of aliases) {
    try {
      const submission = await submitSingleTaskGeneration({
        provider,
        modelAlias: alias,
        runtimePromptPayload,
        singleTaskInputOverride,
        storyboardShots,
        inputImageUrl,
        retryIndex,
        generationDeadlineAt,
      });
      const persistedStoryboardPlan = {
        ...storyboardPlan,
        single_task_submission: submission.singleTaskSubmission,
      };

      const generationRecord = await persistSubmittedGeneration({
        supabase,
        project,
        generationRecord: pendingGenerationRecord,
        modelAlias: alias,
        taskProvider: submission.provider,
        resolvedModelId: submission.resolvedModelId,
        externalTaskId: submission.externalTaskId,
        providerTaskIds: submission.providerTaskIds,
        storyboardPlan: persistedStoryboardPlan,
        generationStartedAt,
        generationMetadataSupport,
      });

      return {
        generation: generationRecord,
        storyboardPlan: persistedStoryboardPlan,
        providerTaskIds: submission.providerTaskIds,
      };
    } catch (error) {
      lastError = error;
      const primaryProviderName = String(provider?.providerName || '').trim().toLowerCase();
      if (isFallbackEligibleSingleTaskProviderError(primaryProviderName, error)) {
        const fallbackProviderName = getSeedanceFallbackProviderName(primaryProviderName);
        const fallbackProvider = createVideoProvider(fallbackProviderName);
        let fallbackSubmission;
        try {
          fallbackSubmission = await submitSingleTaskGeneration({
            provider: fallbackProvider,
            modelAlias: alias,
            runtimePromptPayload,
            singleTaskInputOverride,
            storyboardShots,
            inputImageUrl,
            retryIndex,
            generationDeadlineAt,
            fallbackReason: normalizeErrorCode(
              error,
              primaryProviderName === REPLICATE_PROVIDER_NAME
                ? 'replicate_submit_failed'
                : 'atlas_submit_failed'
            ),
            attemptKind: 'fallback',
            attemptIndex: 2,
          });
        } catch (fallbackError) {
          if (pendingGenerationRecord?.id) {
            fallbackError.generationId = pendingGenerationRecord.id;
          }
          throw fallbackError;
        }
        const persistedStoryboardPlan = {
          ...storyboardPlan,
          single_task_submission: fallbackSubmission.singleTaskSubmission,
        };
        const generationRecord = await persistSubmittedGeneration({
          supabase,
          project,
          generationRecord: pendingGenerationRecord,
          modelAlias: alias,
          taskProvider: fallbackSubmission.provider,
          resolvedModelId: fallbackSubmission.resolvedModelId,
          externalTaskId: fallbackSubmission.externalTaskId,
          providerTaskIds: fallbackSubmission.providerTaskIds,
          storyboardPlan: persistedStoryboardPlan,
          generationStartedAt,
          generationMetadataSupport,
        });

        return {
          generation: generationRecord,
          storyboardPlan: persistedStoryboardPlan,
          providerTaskIds: fallbackSubmission.providerTaskIds,
        };
      }

      if (alias === aliases[aliases.length - 1]) {
        if (pendingGenerationRecord?.id) {
          error.generationId = pendingGenerationRecord.id;
        }
        throw error;
      }

      logger.warn('[Studio] Primary model alias failed, trying fallback alias', {
        projectId: project.id,
        attemptedAlias: alias,
        fallbackAlias: aliases[aliases.length - 1],
        error: normalizeErrorMessage(error),
      });
    }
  }

  if (pendingGenerationRecord?.id && lastError) {
    lastError.generationId = pendingGenerationRecord.id;
  }
  throw lastError || new Error('Unable to create generation task');
}

function isTerminalProviderAttemptStatus(status) {
  return PROVIDER_ATTEMPT_TERMINAL_STATUSES.has(String(status || '').trim().toLowerCase());
}

function getSingleTaskPhaseForStrategy(generationStrategy) {
  return String(generationStrategy || '').trim().toLowerCase() === NATIVE_MULTISHOT_GENERATION_STRATEGY
    ? 'generating_multishot'
    : GENERATING_SINGLE_TASK_PHASE;
}

function normalizeSingleTaskAttempts({ generation, storyboardPlan, providerTaskIds }) {
  const attempts = Array.isArray(providerTaskIds) ? providerTaskIds : [];
  if (attempts.length > 0) {
    return attempts
      .map((entry, index) => ({
        ...entry,
        provider: String(entry?.provider || generation?.provider || '').trim().toLowerCase() || null,
        attempt_kind: String(entry?.attempt_kind || (index === 0 ? 'primary' : 'fallback')).trim().toLowerCase() || null,
        attempt_index: Number.parseInt(String(entry?.attempt_index || index + 1), 10) || index + 1,
        status: String(entry?.status || '').trim().toLowerCase() || 'submitted',
        terminal_status: String(entry?.terminal_status || '').trim().toLowerCase() || null,
        submitted_at: String(entry?.submitted_at || generation?.started_at || '').trim() || null,
        terminal_at: String(entry?.terminal_at || '').trim() || null,
        fallback_reason: String(entry?.fallback_reason || '').trim() || null,
        is_single_task_attempt: true,
      }))
      .filter((entry) => entry.external_task_id);
  }

  const externalTaskId = String(generation?.external_task_id || '').trim();
  if (!externalTaskId) {
    return [];
  }

  return [buildSingleTaskProviderAttempt({
    provider: String(generation?.provider || '').trim().toLowerCase() || ATLAS_PROVIDER_NAME,
    attemptKind: 'primary',
    attemptIndex: 1,
    externalTaskId,
    resolvedModelId: String(generation?.resolved_model_id || '').trim(),
    submittedAt: String(generation?.started_at || '').trim() || nowIso(),
  })];
}

function updateSingleTaskAttempt(attempts, externalTaskId, updates) {
  return attempts.map((entry) => (
    entry.external_task_id === externalTaskId
      ? { ...entry, ...updates }
      : entry
  ));
}

function getSingleTaskAttempt(attempts, predicate) {
  return (Array.isArray(attempts) ? attempts : []).find((entry) => predicate(entry)) || null;
}

function getPrimarySingleTaskAttempt(attempts) {
  return getSingleTaskAttempt(attempts, (entry) => entry.attempt_kind === 'primary') || attempts[0] || null;
}

function getFallbackSingleTaskAttempt(attempts) {
  return getSingleTaskAttempt(attempts, (entry) => entry.attempt_kind === 'fallback');
}

function getSingleTaskAttemptWinner(attempts) {
  return getSingleTaskAttempt(attempts, (entry) => entry.status === 'succeeded');
}

function getSingleTaskAttemptFailures(attempts) {
  return (Array.isArray(attempts) ? attempts : []).filter((entry) => (
    entry.status === 'failed' || entry.status === 'timed_out'
  ));
}

function hasPendingSingleTaskAttempt(attempts) {
  return (Array.isArray(attempts) ? attempts : []).some((entry) => !isTerminalProviderAttemptStatus(entry.status));
}

function shouldStartHedgeByElapsed(primaryAttempt, hedgeAfterMs) {
  const submittedAtMs = Date.parse(String(primaryAttempt?.submitted_at || ''));
  if (!Number.isFinite(submittedAtMs)) {
    return false;
  }

  return Date.now() - submittedAtMs >= hedgeAfterMs;
}

function getSingleTaskProviderLabel(providerName) {
  const normalizedProviderName = String(providerName || '').trim().toLowerCase();
  if (normalizedProviderName === ATLAS_PROVIDER_NAME) {
    return 'AtlasCloud';
  }
  if (normalizedProviderName === REPLICATE_PROVIDER_NAME) {
    return 'Replicate';
  }
  return normalizedProviderName || 'Unknown provider';
}

function getSeedanceFallbackProviderName(primaryProviderName) {
  const normalizedProviderName = String(primaryProviderName || '').trim().toLowerCase();
  if (normalizedProviderName === ATLAS_PROVIDER_NAME) {
    return REPLICATE_PROVIDER_NAME;
  }
  if (normalizedProviderName === REPLICATE_PROVIDER_NAME) {
    return ATLAS_PROVIDER_NAME;
  }

  const err = new Error(`Unsupported Seedance primary provider: ${primaryProviderName || '<empty>'}`);
  err.code = 'seedance_primary_provider_invalid';
  err.retryable = false;
  throw err;
}

function isFallbackEligibleSingleTaskProviderError(primaryProviderName, error) {
  const normalizedProviderName = String(primaryProviderName || '').trim().toLowerCase();
  if (normalizedProviderName === REPLICATE_PROVIDER_NAME) {
    return isFallbackEligibleReplicateError(error);
  }
  if (normalizedProviderName === ATLAS_PROVIDER_NAME) {
    return Boolean(error?.retryable);
  }
  return false;
}

function isFallbackEligibleSingleTaskResult(primaryAttempt, primaryTask) {
  const normalizedProviderName = String(primaryAttempt?.provider || '').trim().toLowerCase();
  if (normalizedProviderName === REPLICATE_PROVIDER_NAME) {
    return isFallbackEligibleReplicateError(primaryTask?.error);
  }
  if (normalizedProviderName === ATLAS_PROVIDER_NAME) {
    return primaryTask?.state === 'failed' || primaryTask?.state === 'timed_out' || Boolean(primaryTask?.error?.retryable);
  }
  return false;
}

function buildDualProviderFailure(primaryAttempt, fallbackAttempt) {
  const primaryFailure = primaryAttempt?.error || {
    code: primaryAttempt?.terminal_status || primaryAttempt?.status,
    message: primaryAttempt?.fallback_reason || 'Primary provider failed',
  };
  const fallbackFailure = fallbackAttempt?.error || {
    code: fallbackAttempt?.terminal_status || fallbackAttempt?.status,
    message: fallbackAttempt?.fallback_reason || 'Fallback provider failed',
  };
  const primaryCode = normalizeErrorCode(primaryFailure, 'primary_generation_failed');
  const fallbackCode = normalizeErrorCode(fallbackFailure, 'fallback_generation_failed');
  const primaryMessage = normalizeErrorMessage(primaryFailure, 'Primary provider failed');
  const fallbackMessage = normalizeErrorMessage(fallbackFailure, 'Fallback provider failed');

  return {
    code: 'seedance_all_providers_failed',
    message: `Primary provider ${getSingleTaskProviderLabel(primaryAttempt?.provider)} failed (${primaryCode}: ${primaryMessage}) and fallback provider ${getSingleTaskProviderLabel(fallbackAttempt?.provider)} failed (${fallbackCode}: ${fallbackMessage}).`,
  };
}

async function startSingleTaskFallbackAttempt({
  supabase,
  project,
  generation,
  storyboardPlan,
  attempts,
  generationDeadlineAt,
  generationMetadataSupport,
  fallbackReason,
  primaryProviderName = null,
}) {
  const fallbackProviderName = getSeedanceFallbackProviderName(
    primaryProviderName || getPrimarySingleTaskAttempt(attempts)?.provider || generation?.provider
  );
  if (!fallbackProviderName) {
    const err = new Error('Seedance fallback provider is not configured');
    err.code = 'seedance_fallback_provider_missing';
    err.retryable = false;
    throw err;
  }

  const submission = getSingleTaskSubmissionSettings(storyboardPlan);
  if (!submission) {
    const err = new Error('Stored Seedance single-task submission payload is missing');
    err.code = 'seedance_submission_missing';
    err.retryable = false;
    throw err;
  }

  const preparedInputPath = String(storyboardPlan?.prepared_input_path || '').trim();
  if (!preparedInputPath) {
    const err = new Error('Prepared start-frame path is missing for fallback submission');
    err.code = 'seedance_prepared_input_missing';
    err.retryable = false;
    throw err;
  }

  const fallbackProvider = createVideoProvider(fallbackProviderName);
  const signedInputUrl = await getSignedInputUrl(supabase, preparedInputPath);
  const fallbackTask = await fallbackProvider.createTask({
    modelAlias: generation.model_alias,
    prompt: submission.prompt,
    inputImageUrl: signedInputUrl,
    durationSeconds: submission.durationSeconds,
    aspectRatio: submission.aspectRatio,
    resolution: submission.resolution,
    generateAudio: submission.generateAudio,
    deadlineAt: generationDeadlineAt,
  });

  const fallbackAttempt = buildSingleTaskProviderAttempt({
    provider: fallbackTask.provider,
    attemptKind: 'fallback',
    attemptIndex: Math.max(2, attempts.length + 1),
    externalTaskId: fallbackTask.externalTaskId,
    resolvedModelId: fallbackTask.resolvedModelId,
    fallbackReason,
  });
  const nextAttempts = [...attempts, fallbackAttempt];

  await updateGenerationStatus(supabase, generation.id, {
    provider_task_ids: nextAttempts,
  }, generationMetadataSupport);

  return {
    attempts: nextAttempts,
    fallbackAttempt,
  };
}

async function cancelSingleTaskAttemptIfSupported(providerAttempt, generationDeadlineAt) {
  if (!providerAttempt?.external_task_id || providerAttempt?.provider !== REPLICATE_PROVIDER_NAME) {
    return false;
  }

  const provider = createVideoProvider(REPLICATE_PROVIDER_NAME);
  if (typeof provider?.cancelTask !== 'function') {
    return false;
  }

  await provider.cancelTask(providerAttempt.external_task_id, {
    deadlineAt: generationDeadlineAt,
  });
  return true;
}

async function resolveSingleTaskWinner({
  supabase,
  project,
  generation,
  storyboardPlan,
  attempts,
  generationDeadlineAt,
  maxAttempts,
  pollIntervalMs,
  generationMetadataSupport,
}) {
  const replicateConfig = getStudioReplicateSeedanceConfig();
  let currentAttempts = normalizeSingleTaskAttempts({ generation, storyboardPlan, providerTaskIds: attempts });

  for (let pollAttempt = 1; pollAttempt <= maxAttempts; pollAttempt += 1) {
    if (generationDeadlineAt <= Date.now()) {
      return {
        attempts: currentAttempts,
        result: {
          state: 'timed_out',
          error: {
            code: 'provider_timeout',
            message: 'Video generation timed out',
            retryable: true,
          },
        },
      };
    }

    const primaryAttempt = getPrimarySingleTaskAttempt(currentAttempts);
    const fallbackAttempt = getFallbackSingleTaskAttempt(currentAttempts);

    if (primaryAttempt && !isTerminalProviderAttemptStatus(primaryAttempt.status)) {
      const primaryProvider = createVideoProvider(primaryAttempt.provider);
      let primaryTask = null;

      try {
        primaryTask = await primaryProvider.getTask(primaryAttempt.external_task_id, {
          deadlineAt: generationDeadlineAt,
        });
      } catch (error) {
        const canFallback = isFallbackEligibleSingleTaskProviderError(primaryAttempt.provider, error);

        if (canFallback && !fallbackAttempt) {
          const fallbackStart = await startSingleTaskFallbackAttempt({
            supabase,
            project,
            generation,
            storyboardPlan,
            attempts: currentAttempts,
            generationDeadlineAt,
            generationMetadataSupport,
            fallbackReason: normalizeErrorCode(
              error,
              primaryAttempt.provider === REPLICATE_PROVIDER_NAME
                ? 'replicate_error'
                : 'atlas_error'
            ),
            primaryProviderName: primaryAttempt.provider,
          });
          currentAttempts = fallbackStart.attempts;
        } else if (!canFallback && !fallbackAttempt) {
          const terminalStatus = normalizeErrorCode(error, 'provider_error') === 'provider_timeout'
            ? 'timed_out'
            : 'failed';
          currentAttempts = updateSingleTaskAttempt(currentAttempts, primaryAttempt.external_task_id, {
            status: terminalStatus,
            terminal_status: terminalStatus,
            terminal_at: nowIso(),
            fallback_reason: normalizeErrorCode(error, 'provider_error'),
          });

          await updateGenerationStatus(supabase, generation.id, {
            provider_task_ids: currentAttempts,
          }, generationMetadataSupport);

          return {
            attempts: currentAttempts,
            result: {
              state: terminalStatus,
              error: {
                code: normalizeErrorCode(error, 'provider_error'),
                message: normalizeErrorMessage(error, 'Video generation failed'),
                retryable: Boolean(error?.retryable),
              },
            },
          };
        }
      }

      if (!primaryTask) {
        // Retryable polling errors keep the primary attempt live while fallback logic advances.
      } else if (primaryTask.state === 'processing') {
        currentAttempts = updateSingleTaskAttempt(currentAttempts, primaryAttempt.external_task_id, {
          status: 'processing',
        });
      } else if (primaryTask.state === 'succeeded') {
        currentAttempts = updateSingleTaskAttempt(currentAttempts, primaryAttempt.external_task_id, {
          status: 'succeeded',
          terminal_status: 'succeeded',
          terminal_at: nowIso(),
        });

        if (fallbackAttempt && !isTerminalProviderAttemptStatus(fallbackAttempt.status)) {
          currentAttempts = updateSingleTaskAttempt(currentAttempts, fallbackAttempt.external_task_id, {
            status: 'ignored',
            terminal_status: 'ignored',
            terminal_at: nowIso(),
            fallback_reason: fallbackAttempt.fallback_reason || 'primary_won',
          });
        }

        await updateGenerationStatus(supabase, generation.id, {
          provider_task_ids: currentAttempts,
        }, generationMetadataSupport);

        return {
          attempts: currentAttempts,
          winner: {
            provider: primaryAttempt.provider,
            externalTaskId: primaryAttempt.external_task_id,
            resolvedModelId: primaryAttempt.resolved_model_id,
            resultUrl: primaryTask.resultUrl,
          },
          result: primaryTask,
        };
      } else if (primaryTask.state === 'failed' || primaryTask.state === 'timed_out') {
        currentAttempts = updateSingleTaskAttempt(currentAttempts, primaryAttempt.external_task_id, {
          status: primaryTask.state === 'timed_out' ? 'timed_out' : 'failed',
          terminal_status: primaryTask.state === 'timed_out' ? 'timed_out' : 'failed',
          terminal_at: nowIso(),
        });

        const canFallback = isFallbackEligibleSingleTaskResult(primaryAttempt, primaryTask);
        if (canFallback && !fallbackAttempt) {
          const fallbackStart = await startSingleTaskFallbackAttempt({
            supabase,
            project,
            generation,
            storyboardPlan,
            attempts: currentAttempts,
            generationDeadlineAt,
            generationMetadataSupport,
            fallbackReason: normalizeErrorCode(
              primaryTask.error,
              primaryAttempt.provider === REPLICATE_PROVIDER_NAME
                ? 'replicate_error'
                : 'atlas_error'
            ),
            primaryProviderName: primaryAttempt.provider,
          });
          currentAttempts = fallbackStart.attempts;
        } else if (!canFallback) {
          await updateGenerationStatus(supabase, generation.id, {
            provider_task_ids: currentAttempts,
          }, generationMetadataSupport);

          return {
            attempts: currentAttempts,
            result: primaryTask,
          };
        }
      }
    }

    const refreshedFallbackAttempt = getFallbackSingleTaskAttempt(currentAttempts);
    if (refreshedFallbackAttempt && !isTerminalProviderAttemptStatus(refreshedFallbackAttempt.status)) {
      const fallbackProvider = createVideoProvider(refreshedFallbackAttempt.provider);
      let fallbackTask = null;

      try {
        fallbackTask = await fallbackProvider.getTask(refreshedFallbackAttempt.external_task_id, {
          deadlineAt: generationDeadlineAt,
        });
      } catch (error) {
        if (error?.retryable) {
          fallbackTask = null;
        } else {
          const terminalStatus = normalizeErrorCode(error, 'provider_error') === 'provider_timeout'
            ? 'timed_out'
            : 'failed';
          currentAttempts = updateSingleTaskAttempt(currentAttempts, refreshedFallbackAttempt.external_task_id, {
            status: terminalStatus,
            terminal_status: terminalStatus,
            terminal_at: nowIso(),
            fallback_reason: normalizeErrorCode(error, 'provider_error'),
          });
        }
      }

      if (!fallbackTask) {
        // Retryable polling errors keep the fallback attempt live for the next poll cycle.
      } else if (fallbackTask.state === 'processing') {
        currentAttempts = updateSingleTaskAttempt(currentAttempts, refreshedFallbackAttempt.external_task_id, {
          status: 'processing',
        });
      } else if (fallbackTask.state === 'succeeded') {
        currentAttempts = updateSingleTaskAttempt(currentAttempts, refreshedFallbackAttempt.external_task_id, {
          status: 'succeeded',
          terminal_status: 'succeeded',
          terminal_at: nowIso(),
        });
        const primaryAfterFallback = getPrimarySingleTaskAttempt(currentAttempts);
        if (primaryAfterFallback && !isTerminalProviderAttemptStatus(primaryAfterFallback.status)) {
          try {
            const didCancelPrimaryAttempt = await cancelSingleTaskAttemptIfSupported(
              primaryAfterFallback,
              generationDeadlineAt
            );
            currentAttempts = updateSingleTaskAttempt(currentAttempts, primaryAfterFallback.external_task_id, {
              status: didCancelPrimaryAttempt ? 'canceled' : 'ignored',
              terminal_status: didCancelPrimaryAttempt ? 'canceled' : 'ignored',
              terminal_at: nowIso(),
              fallback_reason: `${refreshedFallbackAttempt.provider}_won`,
            });
          } catch (error) {
            logger.warn('[Studio] Failed finalizing losing Seedance attempt after fallback win', {
              projectId: project.id,
              generationId: generation.id,
              externalTaskId: primaryAfterFallback.external_task_id,
              primaryProvider: primaryAfterFallback.provider,
              winnerProvider: refreshedFallbackAttempt.provider,
              error: normalizeErrorMessage(error, 'Unknown cancel error'),
            });
          }
        }

        await updateGenerationStatus(supabase, generation.id, {
          provider_task_ids: currentAttempts,
        }, generationMetadataSupport);

        return {
          attempts: currentAttempts,
          winner: {
            provider: refreshedFallbackAttempt.provider,
            externalTaskId: refreshedFallbackAttempt.external_task_id,
            resolvedModelId: refreshedFallbackAttempt.resolved_model_id,
            resultUrl: fallbackTask.resultUrl,
          },
          result: fallbackTask,
        };
      } else if (fallbackTask.state === 'failed' || fallbackTask.state === 'timed_out') {
        currentAttempts = updateSingleTaskAttempt(currentAttempts, refreshedFallbackAttempt.external_task_id, {
          status: fallbackTask.state === 'timed_out' ? 'timed_out' : 'failed',
          terminal_status: fallbackTask.state === 'timed_out' ? 'timed_out' : 'failed',
          terminal_at: nowIso(),
        });
      }
    }

    const refreshedPrimaryAttempt = getPrimarySingleTaskAttempt(currentAttempts);
    const currentFallbackAttempt = getFallbackSingleTaskAttempt(currentAttempts);
    if (
      refreshedPrimaryAttempt &&
      refreshedPrimaryAttempt.provider === REPLICATE_PROVIDER_NAME &&
      !currentFallbackAttempt &&
      !isTerminalProviderAttemptStatus(refreshedPrimaryAttempt.status) &&
      shouldStartHedgeByElapsed(refreshedPrimaryAttempt, replicateConfig.hedgeAfterMs)
    ) {
      const fallbackStart = await startSingleTaskFallbackAttempt({
        supabase,
        project,
        generation,
        storyboardPlan,
        attempts: currentAttempts,
        generationDeadlineAt,
        generationMetadataSupport,
        fallbackReason: 'replicate_hedge_timeout',
        primaryProviderName: refreshedPrimaryAttempt.provider,
      });
      currentAttempts = fallbackStart.attempts;
    }

    await updateGenerationStatus(supabase, generation.id, {
      provider_task_ids: currentAttempts,
    }, generationMetadataSupport);

    const failures = getSingleTaskAttemptFailures(currentAttempts);
    if (failures.length >= 2 || (failures.length >= 1 && !hasPendingSingleTaskAttempt(currentAttempts))) {
      const primaryFailure = getPrimarySingleTaskAttempt(currentAttempts);
      const fallbackFailure = getFallbackSingleTaskAttempt(currentAttempts);
      return {
        attempts: currentAttempts,
        result: {
          state: 'failed',
          error: buildDualProviderFailure(primaryFailure, fallbackFailure),
        },
      };
    }

    const remainingTimeMs = Math.max(0, generationDeadlineAt - Date.now());
    if (remainingTimeMs <= 0) {
      break;
    }
    await sleep(Math.min(pollIntervalMs, remainingTimeMs));
  }

  return {
    attempts: currentAttempts,
    result: {
      state: 'timed_out',
      error: {
        code: 'provider_timeout',
        message: 'Timed out waiting for provider task completion',
        retryable: true,
      },
    },
  };
}

async function pollAndFinalizeGeneration({
  supabase,
  project,
  generation,
  provider,
  retryIndex = 0,
  storyboardPlanOverride = null,
  helpers = {},
  generationMetadataSupport = { all: true, providerTaskIds: true, storyboardPlan: true, qcReport: true },
}) {
  const fetchVideoBufferFn = helpers.fetchVideoBufferFn || fetchVideoBuffer;
  const normalizeVideoBufferToVerticalFn = helpers.normalizeVideoBufferToVerticalFn || normalizeVideoBufferToVertical;
  const trimVideoBufferFn = helpers.trimVideoBufferFn || trimVideoBuffer;
  const probeVideoBufferFn = helpers.probeVideoBufferFn || probeVideoBuffer;
  const detectTextArtifactsInVideoBufferFn =
    helpers.detectTextArtifactsInVideoBufferFn || detectTextArtifactsInVideoBuffer;
  const stitchVideoSegmentsFn = helpers.stitchVideoSegmentsFn || stitchVideoSegments;
  const uploadOutputVideoFn = helpers.uploadOutputVideoFn || uploadOutputVideo;

  await updateGenerationStatus(supabase, generation.id, {
    status: 'processing',
  }, generationMetadataSupport);

  const maxAttempts = parsePositiveInteger(process.env.STUDIO_PROVIDER_MAX_POLL_ATTEMPTS, 45);
  const pollIntervalMs = parsePositiveInteger(process.env.STUDIO_PROVIDER_POLL_INTERVAL_MS, 8000);
  const generationDeadlineAt = resolveGenerationDeadlineAt(generation.started_at);
  const master = getVideoMasterSpec();

  let storyboardPlan = storyboardPlanOverride || getStoryboardPlanFromGeneration(generation);
  const providerTaskIds = getProviderTaskIdsFromGeneration(generation);

  if (!storyboardPlan || !Array.isArray(storyboardPlan.shots) || storyboardPlan.shots.length === 0) {
    const templateId = extractTemplateIdFromPrompt(project.prompt);
    const fallbackPayload = buildRuntimePromptPayload({
      templateId,
      restaurantName: '',
      projectId: project.id,
    });
    const fallbackPromptMetadata = buildPromptMetadata(fallbackPayload);
    const fallbackShots = normalizeStoryboardShots(fallbackPayload?.storyboard?.shots || []);
    storyboardPlan = {
      template_id: templateId,
      attempt: 1,
      total_duration_seconds: 9,
      ...fallbackPromptMetadata,
      shots: fallbackShots.length
        ? [{
          ...fallbackShots[0],
          target_duration_seconds: 9,
          transition_to_next: { type: 'hard_cut', duration_ms: 0 },
        }]
        : [{
          shot_id: 'shot_1',
          target_duration_seconds: 9,
          intent: 'single-shot fallback',
          camera: '',
          motion: '',
          transition_to_next: { type: 'hard_cut', duration_ms: 0 },
          textlessness_priority: 'strict',
        }],
      current_phase: 'processing',
      current_shot_index: 0,
      current_shot_count: 1,
    };
  }

  if (providerTaskIds.length === 0) {
    const fallbackTaskId = String(generation.external_task_id || '').trim();
    if (!fallbackTaskId) {
      const err = new Error('Missing provider task ids for generation');
      err.code = 'provider_task_ids_missing';
      err.retryable = false;
      throw err;
    }
    providerTaskIds.push({
      shot_id: storyboardPlan.shots[0]?.shot_id || 'shot_1',
      shot_index: 1,
      external_task_id: fallbackTaskId,
      resolved_model_id: String(generation.resolved_model_id || ''),
      status: 'submitted',
    });
  }

  const generationStrategy = String(storyboardPlan?.generation_strategy || '').toLowerCase();
  const useSingleTaskGeneration = isSingleTaskGenerationStrategy(generationStrategy);

  if (useSingleTaskGeneration) {
    const shotCount = Math.max(1, Number(storyboardPlan.shots?.length || 3));
    const singleTaskAttempts = normalizeSingleTaskAttempts({
      generation,
      storyboardPlan,
      providerTaskIds,
    });
    const primaryAttempt = getPrimarySingleTaskAttempt(singleTaskAttempts);
    if (!primaryAttempt?.external_task_id) {
      const err = new Error('Missing provider task id for single-task generation');
      err.code = 'provider_task_ids_missing';
      err.retryable = false;
      throw err;
    }

    const useHedgedSingleTaskGeneration = (
      generationStrategy === SEEDANCE_SINGLE_TASK_GENERATION_STRATEGY ||
      generationStrategy === SEEDANCE_AGENT_GENERATION_STRATEGY ||
      primaryAttempt.provider === REPLICATE_PROVIDER_NAME
    );
    let taskProgress = useHedgedSingleTaskGeneration
      ? singleTaskAttempts.map((entry) => ({
        ...entry,
        status: isTerminalProviderAttemptStatus(entry.status) ? entry.status : 'processing',
      }))
      : (storyboardPlan.shots || []).map((shot, idx) => ({
        shot_id: String(shot?.shot_id || `shot_${idx + 1}`),
        shot_index: idx + 1,
        external_task_id: primaryAttempt.external_task_id,
        resolved_model_id: String(generation.resolved_model_id || primaryAttempt.resolved_model_id || ''),
        status: 'processing',
      }));
    const activeStoryboardPlan = {
      ...storyboardPlan,
      current_phase: getSingleTaskPhaseForStrategy(generationStrategy),
      current_shot_index: 1,
      current_shot_count: shotCount,
    };

    await updateGenerationStatus(supabase, generation.id, {
      provider_task_ids: taskProgress,
      storyboard_plan: activeStoryboardPlan,
    }, generationMetadataSupport);
    const activeGeneration = {
      ...generation,
      provider_task_ids: taskProgress,
      storyboard_plan: activeStoryboardPlan,
      status: 'processing',
    };
    await insertGenerationPhaseEvents(
      supabase,
      buildPhaseTransitionEvents({
        generation: activeGeneration,
        project,
        storyboardPlan: activeStoryboardPlan,
        previousPhaseState: getStoryboardPhaseState(storyboardPlan),
        nextPhaseState: getStoryboardPhaseState(activeStoryboardPlan),
      })
    );
    storyboardPlan = activeStoryboardPlan;

    let taskResult;
    let resolvedWinnerProvider = String(generation.provider || '').trim().toLowerCase() || primaryAttempt.provider;
    let resolvedWinnerModelId = String(generation.resolved_model_id || '').trim() || primaryAttempt.resolved_model_id;
    let resolvedWinnerTaskId = String(generation.external_task_id || '').trim() || primaryAttempt.external_task_id;

    if (useHedgedSingleTaskGeneration) {
      const winnerResolution = await resolveSingleTaskWinner({
        supabase,
        project,
        generation,
        storyboardPlan,
        attempts: taskProgress,
        generationDeadlineAt,
        maxAttempts,
        pollIntervalMs,
        generationMetadataSupport,
      });
      taskProgress = winnerResolution.attempts;
      taskResult = winnerResolution.result;
      if (winnerResolution.winner) {
        resolvedWinnerProvider = winnerResolution.winner.provider;
        resolvedWinnerModelId = winnerResolution.winner.resolvedModelId;
        resolvedWinnerTaskId = winnerResolution.winner.externalTaskId;
      }
    } else {
      taskResult = await provider.waitForResult(primaryAttempt.external_task_id, {
        maxAttempts,
        pollIntervalMs,
        deadlineAt: generationDeadlineAt,
        timeoutMs: Math.max(0, generationDeadlineAt - Date.now()),
      });
    }

    if (taskResult.state === 'failed') {
      const failureCode = normalizeErrorCode(taskResult.error, 'provider_generation_failed');
      const failureMessage = normalizeErrorMessage(taskResult.error, 'Video generation failed');
      await failGenerationAndProject({
        supabase,
        projectId: project.id,
        generationId: generation.id,
        code: failureCode,
        message: failureMessage,
        timedOut: false,
        generation: activeGeneration,
        project,
        storyboardPlan,
        phaseState: getStoryboardPhaseState(storyboardPlan),
      });
      return { success: false, code: failureCode, message: failureMessage };
    }

    if (taskResult.state === 'timed_out') {
      const failureCode = normalizeErrorCode(taskResult.error, 'provider_timeout');
      const failureMessage = normalizeErrorMessage(taskResult.error, 'Video generation timed out');
      await failGenerationAndProject({
        supabase,
        projectId: project.id,
        generationId: generation.id,
        code: failureCode,
        message: failureMessage,
        timedOut: true,
        generation: activeGeneration,
        project,
        storyboardPlan,
        phaseState: getStoryboardPhaseState(storyboardPlan),
      });
      return { success: false, code: failureCode, message: failureMessage };
    }

    const sourceVideoBuffer = await fetchVideoBufferFn(taskResult.resultUrl);
    const normalizedFinal = await normalizeVideoBufferToVerticalFn(sourceVideoBuffer, {
      ...master,
      preserveAudio: true,
    });
    const targetDurationSeconds = Number(
      storyboardPlan.total_duration_seconds || getStoryboardDurationSeconds(storyboardPlan.shots || []) || 9
    );
    const finalVideo = await trimVideoBufferFn(normalizedFinal, targetDurationSeconds, {
      ...master,
      preserveAudio: true,
    });
    const finalProbe = await probeVideoBufferFn(finalVideo);
    verifyMasterProbeOrThrow(finalProbe, 'aspect_ratio_enforcement_failed');

    const samplePercents = buildStoryboardSamplePercents(storyboardPlan.shots || [], targetDurationSeconds);
    const textQa = await detectTextArtifactsInVideoBufferFn({
      inputBuffer: finalVideo,
      shotId: generationStrategy === NATIVE_MULTISHOT_GENERATION_STRATEGY
        ? 'multishot_sequence'
        : 'single_task_sequence',
      shotIndex: 1,
      samplePercents,
    });

    const qcWarnings = [];
    if (textQa.qaSkipped) {
      qcWarnings.push({
        shot_id: generationStrategy === NATIVE_MULTISHOT_GENERATION_STRATEGY
          ? 'multishot_sequence'
          : 'single_task_sequence',
        shot_index: 1,
        code: textQa.skipReason || 'text_qa_skipped',
      });
      logger.warn('[Studio] OCR text QA skipped because ffmpeg OCR filter is unavailable', {
        projectId: project.id,
        generationId: generation.id,
        reason: textQa.skipReason || 'text_qa_skipped',
      });
    }

    const textDetected = Boolean(textQa.detected);
    const textQaRetriesAllowed = isStudioPromptV3Enabled() ? TEXT_QA_MAX_RETRIES : 0;
    const qcReport = {
      classifier: textQa.qaSkipped ? 'ffmpeg_ocr_skipped' : 'ffmpeg_ocr',
      retry_attempted: retryIndex > 0,
      text_qa_skipped: Boolean(textQa.qaSkipped),
      detected_text: textDetected,
      sample_count: (textQa.samples || []).length,
      samples: textQa.samples || [],
      warnings: qcWarnings,
    };

    if (textDetected) {
      const retryStoryboardPlan = {
        ...storyboardPlan,
        current_phase: retryIndex < textQaRetriesAllowed ? 'retrying_text_artifacts' : 'failed_text_artifacts',
        current_shot_index: shotCount,
        current_shot_count: shotCount,
      };
      await updateGenerationStatus(supabase, generation.id, {
        provider: resolvedWinnerProvider,
        resolved_model_id: resolvedWinnerModelId,
        external_task_id: resolvedWinnerTaskId,
        qc_report: qcReport,
        provider_task_ids: taskProgress,
        storyboard_plan: retryStoryboardPlan,
        failure_code: null,
        failure_message: null,
      }, generationMetadataSupport);
      const retryGeneration = {
        ...activeGeneration,
        qc_report: qcReport,
        storyboard_plan: retryStoryboardPlan,
      };
      await insertGenerationPhaseEvents(
        supabase,
        buildPhaseTransitionEvents({
          generation: retryGeneration,
          project,
          storyboardPlan: retryStoryboardPlan,
          previousPhaseState: getStoryboardPhaseState(storyboardPlan),
          nextPhaseState: getStoryboardPhaseState(retryStoryboardPlan),
        })
      );
      storyboardPlan = retryStoryboardPlan;

      if (retryIndex < textQaRetriesAllowed) {
        return {
          success: false,
          code: 'text_detected_needs_retry',
          message: 'Model output included text; retrying with stricter anti-text constraints.',
          shouldRetryTextQa: true,
          qcReport,
        };
      }

      await failGenerationAndProject({
        supabase,
        projectId: project.id,
        generationId: generation.id,
        code: 'text_detected_after_retry',
        message: 'Model output included in-frame text; regenerated once and stopped to control credits.',
        timedOut: false,
        generation: retryGeneration,
        project,
        storyboardPlan,
        phaseState: getStoryboardPhaseState(storyboardPlan),
      });

      return {
        success: false,
        code: 'text_detected_after_retry',
        message: 'Model output included in-frame text; regenerated once and stopped to control credits.',
        qcReport,
      };
    }

    const sourceVideoPath = `${project.restaurant_id}/${project.id}/source-${generation.id}.mp4`;
    await uploadOutputVideoFn(supabase, sourceVideoPath, finalVideo);
    const completedStoryboardPlan = {
      ...storyboardPlan,
      current_phase: 'complete',
      current_shot_index: shotCount,
      current_shot_count: shotCount,
    };

    await updateGenerationStatus(supabase, generation.id, {
      provider: resolvedWinnerProvider,
      resolved_model_id: resolvedWinnerModelId,
      external_task_id: resolvedWinnerTaskId,
      status: 'succeeded',
      source_video_path: sourceVideoPath,
      failure_code: null,
      failure_message: null,
      completed_at: nowIso(),
      provider_task_ids: useHedgedSingleTaskGeneration
        ? taskProgress
        : taskProgress.map((entry) => ({ ...entry, status: 'succeeded' })),
      storyboard_plan: completedStoryboardPlan,
      qc_report: qcReport,
    }, generationMetadataSupport);
    await insertGenerationPhaseEvents(supabase, [
      ...buildPhaseTransitionEvents({
        generation: {
          ...activeGeneration,
          provider: resolvedWinnerProvider,
          resolved_model_id: resolvedWinnerModelId,
          external_task_id: resolvedWinnerTaskId,
          provider_task_ids: useHedgedSingleTaskGeneration
            ? taskProgress
            : taskProgress.map((entry) => ({ ...entry, status: 'succeeded' })),
          storyboard_plan: completedStoryboardPlan,
          qc_report: qcReport,
          source_video_path: sourceVideoPath,
          status: 'succeeded',
        },
        project,
        storyboardPlan: completedStoryboardPlan,
        previousPhaseState: getStoryboardPhaseState(storyboardPlan),
        nextPhaseState: null,
      }),
      buildGenerationPhaseEvent({
        generation: {
          ...activeGeneration,
          provider: resolvedWinnerProvider,
          resolved_model_id: resolvedWinnerModelId,
          external_task_id: resolvedWinnerTaskId,
          storyboard_plan: completedStoryboardPlan,
          status: 'succeeded',
        },
        project,
        storyboardPlan: completedStoryboardPlan,
        eventType: 'generation_completed',
        phase: 'complete',
        shotIndex: shotCount,
        shotCount,
        metadata: {
          source_video_path: sourceVideoPath,
        },
      }),
    ]);
    storyboardPlan = completedStoryboardPlan;

    await supabase
      .from('social_video_projects')
      .update({
        status: 'ready',
        agent_status: 'post_generate',
        last_generation_id: generation.id,
        updated_at: nowIso(),
      })
      .eq('id', project.id);

    return {
      success: true,
      projectId: project.id,
      generationId: generation.id,
      sourceVideoPath,
      qcReport,
    };
  }

  const taskProgress = providerTaskIds.map((entry) => ({ ...entry, status: entry.status || 'submitted' }));
  const segments = [];
  const qcSamples = [];
  const qcWarnings = [];
  let textDetected = false;
  let textQaSkipped = false;
  const textQaRetriesAllowed = isStudioPromptV3Enabled() ? TEXT_QA_MAX_RETRIES : 0;

  for (let taskCursor = 0; taskCursor < providerTaskIds.length; taskCursor += 1) {
    const taskInfo = providerTaskIds[taskCursor];
    const shotIndex = Math.max(1, Number.parseInt(String(taskInfo.shot_index || 1), 10));
    const storyboardShot = storyboardPlan.shots[shotIndex - 1] || storyboardPlan.shots[0];
    taskProgress[taskCursor].status = 'processing';
    const activeShotStoryboardPlan = {
      ...storyboardPlan,
      current_phase: 'generating_shot',
      current_shot_index: shotIndex,
      current_shot_count: providerTaskIds.length,
    };
    await updateGenerationStatus(supabase, generation.id, {
      provider_task_ids: taskProgress,
      storyboard_plan: activeShotStoryboardPlan,
    }, generationMetadataSupport);
    const activeShotGeneration = {
      ...generation,
      provider_task_ids: taskProgress,
      storyboard_plan: activeShotStoryboardPlan,
      status: 'processing',
    };
    await insertGenerationPhaseEvents(
      supabase,
      buildPhaseTransitionEvents({
        generation: activeShotGeneration,
        project,
        storyboardPlan: activeShotStoryboardPlan,
        previousPhaseState: getStoryboardPhaseState(storyboardPlan),
        nextPhaseState: getStoryboardPhaseState(activeShotStoryboardPlan),
      })
    );
    storyboardPlan = activeShotStoryboardPlan;

    const taskResult = await provider.waitForResult(taskInfo.external_task_id, {
      maxAttempts,
      pollIntervalMs,
      deadlineAt: generationDeadlineAt,
      timeoutMs: Math.max(0, generationDeadlineAt - Date.now()),
    });

    if (taskResult.state === 'failed') {
      const failureCode = normalizeErrorCode(taskResult.error, 'provider_generation_failed');
      const failureMessage = normalizeErrorMessage(taskResult.error, 'Video generation failed');

      await failGenerationAndProject({
        supabase,
        projectId: project.id,
        generationId: generation.id,
        code: failureCode,
        message: failureMessage,
        timedOut: false,
        generation: activeShotGeneration,
        project,
        storyboardPlan,
        phaseState: getStoryboardPhaseState(storyboardPlan),
      });

      return {
        success: false,
        code: failureCode,
        message: failureMessage,
      };
    }

    if (taskResult.state === 'timed_out') {
      const failureCode = normalizeErrorCode(taskResult.error, 'provider_timeout');
      const failureMessage = normalizeErrorMessage(taskResult.error, 'Video generation timed out');

      await failGenerationAndProject({
        supabase,
        projectId: project.id,
        generationId: generation.id,
        code: failureCode,
        message: failureMessage,
        timedOut: true,
        generation: activeShotGeneration,
        project,
        storyboardPlan,
        phaseState: getStoryboardPhaseState(storyboardPlan),
      });

      return {
        success: false,
        code: failureCode,
        message: failureMessage,
      };
    }

    const sourceVideoBuffer = await fetchVideoBufferFn(taskResult.resultUrl);
    const normalizedShot = await normalizeVideoBufferToVerticalFn(sourceVideoBuffer, master);
    const shotDuration = Number(storyboardShot?.target_duration_seconds || 3.33);
    const trimmedShot = await trimVideoBufferFn(normalizedShot, shotDuration, master);
    const shotProbe = await probeVideoBufferFn(trimmedShot);
    verifyMasterProbeOrThrow(shotProbe, 'aspect_ratio_enforcement_failed');

    const textQa = await detectTextArtifactsInVideoBufferFn({
      inputBuffer: trimmedShot,
      shotId: storyboardShot?.shot_id || `shot_${shotIndex}`,
      shotIndex,
      samplePercents: [20, 50, 80],
    });
    qcSamples.push(...textQa.samples);
    if (textQa.qaSkipped) {
      textQaSkipped = true;
      qcWarnings.push({
        shot_id: storyboardShot?.shot_id || `shot_${shotIndex}`,
        shot_index: shotIndex,
        code: textQa.skipReason || 'text_qa_skipped',
      });
      logger.warn('[Studio] OCR text QA skipped because ffmpeg OCR filter is unavailable', {
        projectId: project.id,
        generationId: generation.id,
        shotIndex,
        shotId: storyboardShot?.shot_id || `shot_${shotIndex}`,
        reason: textQa.skipReason || 'text_qa_skipped',
      });
    }
    if (textQa.detected) {
      textDetected = true;
    }
    taskProgress[taskCursor].status = 'succeeded';
    await insertGenerationPhaseEvents(supabase, [
      buildGenerationPhaseEvent({
        generation: {
          ...activeShotGeneration,
          provider_task_ids: taskProgress,
          storyboard_plan: storyboardPlan,
        },
        project,
        storyboardPlan,
        eventType: 'shot_completed',
        phase: 'generating_shot',
        shotIndex,
        shotCount: providerTaskIds.length,
        metadata: {
          shot_id: storyboardShot?.shot_id || `shot_${shotIndex}`,
        },
      }),
    ]);

    segments.push({
      buffer: trimmedShot,
      durationSeconds: shotDuration,
    });
  }

  const assemblingStoryboardPlan = {
    ...storyboardPlan,
    current_phase: 'assembling',
    current_shot_index: providerTaskIds.length,
    current_shot_count: providerTaskIds.length,
  };
  await updateGenerationStatus(supabase, generation.id, {
    provider_task_ids: taskProgress,
    storyboard_plan: assemblingStoryboardPlan,
  }, generationMetadataSupport);
  const assemblingGeneration = {
    ...generation,
    provider_task_ids: taskProgress,
    storyboard_plan: assemblingStoryboardPlan,
    status: 'processing',
  };
  await insertGenerationPhaseEvents(
    supabase,
    buildPhaseTransitionEvents({
      generation: assemblingGeneration,
      project,
      storyboardPlan: assemblingStoryboardPlan,
      previousPhaseState: getStoryboardPhaseState(storyboardPlan),
      nextPhaseState: getStoryboardPhaseState(assemblingStoryboardPlan),
    })
  );
  storyboardPlan = assemblingStoryboardPlan;

  const qcReport = {
    classifier: textQaSkipped ? 'ffmpeg_ocr_skipped' : 'ffmpeg_ocr',
    retry_attempted: retryIndex > 0,
    text_qa_skipped: textQaSkipped,
    detected_text: textDetected,
    sample_count: qcSamples.length,
    samples: qcSamples,
    warnings: qcWarnings,
  };

  if (textDetected) {
    const retryStoryboardPlan = {
      ...storyboardPlan,
      current_phase: retryIndex < textQaRetriesAllowed ? 'retrying_text_artifacts' : 'failed_text_artifacts',
      current_shot_index: providerTaskIds.length,
      current_shot_count: providerTaskIds.length,
    };
    await updateGenerationStatus(supabase, generation.id, {
      qc_report: qcReport,
      provider_task_ids: taskProgress,
      storyboard_plan: retryStoryboardPlan,
      failure_code: null,
      failure_message: null,
    }, generationMetadataSupport);
    const retryGeneration = {
      ...assemblingGeneration,
      qc_report: qcReport,
      storyboard_plan: retryStoryboardPlan,
    };
    await insertGenerationPhaseEvents(
      supabase,
      buildPhaseTransitionEvents({
        generation: retryGeneration,
        project,
        storyboardPlan: retryStoryboardPlan,
        previousPhaseState: getStoryboardPhaseState(storyboardPlan),
        nextPhaseState: getStoryboardPhaseState(retryStoryboardPlan),
      })
    );
    storyboardPlan = retryStoryboardPlan;

    if (retryIndex < textQaRetriesAllowed) {
      return {
        success: false,
        code: 'text_detected_needs_retry',
        message: 'Model output included text; retrying with stricter anti-text constraints.',
        shouldRetryTextQa: true,
        qcReport,
      };
    }

    await failGenerationAndProject({
      supabase,
      projectId: project.id,
      generationId: generation.id,
      code: 'text_detected_after_retry',
      message: 'Model output included in-frame text; regenerated once and stopped to control credits.',
      timedOut: false,
      generation: retryGeneration,
      project,
      storyboardPlan,
      phaseState: getStoryboardPhaseState(storyboardPlan),
    });

    return {
      success: false,
      code: 'text_detected_after_retry',
      message: 'Model output included in-frame text; regenerated once and stopped to control credits.',
      qcReport,
    };
  }

  const transitions = storyboardPlan.shots
    .slice(0, Math.max(0, segments.length - 1))
    .map((shot) => normalizeTransition(shot?.transition_to_next));

  const stitchedVideo = await stitchVideoSegmentsFn({
    segments,
    transitions,
    totalDurationSeconds: storyboardPlan.total_duration_seconds || 9,
    width: master.width,
    height: master.height,
    fps: master.fps,
  });
  const normalizedFinal = await normalizeVideoBufferToVerticalFn(stitchedVideo, master);
  const finalVideo = await trimVideoBufferFn(normalizedFinal, storyboardPlan.total_duration_seconds || 9, master);
  const finalProbe = await probeVideoBufferFn(finalVideo);
  verifyMasterProbeOrThrow(finalProbe, 'aspect_ratio_enforcement_failed');

  const sourceVideoPath = `${project.restaurant_id}/${project.id}/source-${generation.id}.mp4`;
  await uploadOutputVideoFn(supabase, sourceVideoPath, finalVideo);
  const completedStoryboardPlan = {
    ...storyboardPlan,
    current_phase: 'complete',
    current_shot_index: providerTaskIds.length,
    current_shot_count: providerTaskIds.length,
  };

  await updateGenerationStatus(supabase, generation.id, {
    status: 'succeeded',
    source_video_path: sourceVideoPath,
    failure_code: null,
    failure_message: null,
    completed_at: nowIso(),
    provider_task_ids: taskProgress,
    storyboard_plan: completedStoryboardPlan,
    qc_report: qcReport,
  }, generationMetadataSupport);
  await insertGenerationPhaseEvents(supabase, [
    ...buildPhaseTransitionEvents({
      generation: {
        ...assemblingGeneration,
        provider_task_ids: taskProgress,
        storyboard_plan: completedStoryboardPlan,
        qc_report: qcReport,
        source_video_path: sourceVideoPath,
        status: 'succeeded',
      },
      project,
      storyboardPlan: completedStoryboardPlan,
      previousPhaseState: getStoryboardPhaseState(storyboardPlan),
      nextPhaseState: null,
    }),
    buildGenerationPhaseEvent({
      generation: {
        ...assemblingGeneration,
        storyboard_plan: completedStoryboardPlan,
        status: 'succeeded',
      },
      project,
      storyboardPlan: completedStoryboardPlan,
      eventType: 'generation_completed',
      phase: 'complete',
      shotIndex: providerTaskIds.length,
      shotCount: providerTaskIds.length,
      metadata: {
        source_video_path: sourceVideoPath,
      },
    }),
  ]);
  storyboardPlan = completedStoryboardPlan;

  await supabase
    .from('social_video_projects')
    .update({
      status: 'ready',
      agent_status: 'post_generate',
      last_generation_id: generation.id,
      updated_at: nowIso(),
    })
    .eq('id', project.id);

  return {
    success: true,
    projectId: project.id,
    generationId: generation.id,
    sourceVideoPath,
    qcReport,
  };
}

async function getProjectGenerationForPublish(supabase, project) {
  if (project.last_generation_id) {
    const generation = await getGenerationById(supabase, project.last_generation_id);
    if (generation?.source_video_path && generation.status === 'succeeded') {
      return generation;
    }
  }

  const { data, error } = await supabase
    .from('social_video_generations')
    .select('*')
    .eq('project_id', project.id)
    .eq('status', 'succeeded')
    .not('source_video_path', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) {
    throw new Error('Failed to load successful generation for publishing');
  }

  return data?.[0] || null;
}

async function createOutputSignedUrl(supabase, path) {
  const { data, error } = await supabase
    .storage
    .from('studio-outputs')
    .createSignedUrl(path, 60 * 60);

  if (error || !data?.signedUrl) {
    const err = new Error('Failed to create signed URL for studio output video');
    err.code = 'studio_output_signed_url_failed';
    err.retryable = true;
    throw err;
  }

  return data.signedUrl;
}

async function setPublicationStatus(supabase, publicationId, updates) {
  const { error } = await supabase
    .from('social_video_publications')
    .update(updates)
    .eq('id', publicationId);

  if (error) {
    throw new Error('Failed to update publication status');
  }
}

async function createPublications(
  supabase,
  project,
  channels,
  overlayVideoPath,
  campaignContext = null
) {
  const rows = channels.map((channel) => ({
    project_id: project.id,
    restaurant_id: project.restaurant_id,
    channel,
    status: 'queued',
    overlay_video_path: overlayVideoPath,
    ...(campaignContext
      ? {
        campaign_id: campaignContext.campaignId,
        campaign_offer_id: campaignContext.offerId,
        campaign_cta_keyword: campaignContext.ctaKeyword,
        campaign_cta_token: campaignContext.ctaToken,
      }
      : {}),
  }));

  let { data, error } = await supabase
    .from('social_video_publications')
    .insert(rows)
    .select('*');

  if (error && isMissingPublicationCampaignColumn(error)) {
    const legacyRows = rows.map((row) => {
      const cleaned = { ...row };
      delete cleaned.campaign_id;
      delete cleaned.campaign_offer_id;
      delete cleaned.campaign_cta_keyword;
      delete cleaned.campaign_cta_token;
      return cleaned;
    });

    const retry = await supabase
      .from('social_video_publications')
      .insert(legacyRows)
      .select('*');
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    throw new Error('Failed to create publication records');
  }

  return data;
}

async function removeStoragePaths(supabase, bucket, paths) {
  const cleaned = [...new Set(paths.filter(Boolean).map((value) => String(value).trim()))];
  if (cleaned.length === 0) return;

  const chunkSize = 100;
  for (let index = 0; index < cleaned.length; index += chunkSize) {
    const chunk = cleaned.slice(index, index + chunkSize);
    const { error } = await supabase.storage.from(bucket).remove(chunk);
    if (error) {
      logger.warn('[Studio] Failed removing retained storage paths', {
        bucket,
        count: chunk.length,
        error: error.message,
      });
    }
  }
}

export async function handleStudioGenerateJob(payload, metadata = {}) {
  const projectId = String(payload?.projectId || '').trim();
  const requestedAlias = payload?.modelAlias;
  const queueWillRetry = Boolean(metadata?.queueWillRetry);
  const queueAttempt = Number.parseInt(String(metadata?.queueAttempt || '1'), 10);
  const queueMaxAttempts = Number.parseInt(String(metadata?.queueMaxAttempts || '1'), 10);

  if (!projectId) {
    return { success: false, error: 'Missing projectId for studio generation job' };
  }

  if (!isStudioEnabled()) {
    return { success: false, error: 'Studio is currently disabled' };
  }

  const supabase = getSupabaseAdmin();
  let project = null;
  let currentGeneration = null;
  const generationMetadataSupport = await getGenerationMetadataSupport();

  if (isStudioPromptV3Enabled() && !generationMetadataSupport.all) {
    logger.warn('[Studio] v3 metadata columns missing; falling back to legacy single-shot mode', {
      projectId,
      requestId: metadata?.requestId,
      support: generationMetadataSupport,
    });
  }

  try {
    project = await getProject(supabase, projectId);
    const restaurant = await getRestaurant(supabase, project.restaurant_id);
    const providerRouting = getStudioSeedanceProviderRouting();
    if (!project.prompt || !String(project.prompt).trim()) {
      await supabase
        .from('social_video_projects')
        .update({
          prompt: buildStoredPromptEnvelope(undefined),
          updated_at: nowIso(),
        })
        .eq('id', project.id);
      project = await getProject(supabase, projectId);
    }
    const latestGeneration = await getLatestGeneration(supabase, project.id);
    const submissionProvider = createVideoProvider(providerRouting.primary);
    let generationAttempt = 0;
    const maxTextRetries = isStudioPromptV3Enabled() ? TEXT_QA_MAX_RETRIES : 0;
    let result = null;
    let preparedStartFrameAsset = null;

    if (
      latestGeneration &&
      ACTIVE_GENERATION_STATES.has(String(latestGeneration.status || '').toLowerCase()) &&
      (
        latestGeneration.external_task_id ||
        getProviderTaskIdsFromGeneration(latestGeneration).length > 0
      )
    ) {
      currentGeneration = latestGeneration;
      generationAttempt = Math.max(0, getGenerationAttempt(getStoryboardPlanFromGeneration(latestGeneration)) - 1);
      await markProjectStatus(supabase, project.id, 'generating', 'generating');
    } else {
      const isReusingPendingGeneration = Boolean(
        latestGeneration &&
          ACTIVE_GENERATION_STATES.has(String(latestGeneration.status || '').toLowerCase())
      );

      if (!isReusingPendingGeneration) {
        const quota = await getQuotaState(supabase, restaurant.id, restaurant.subscription_plan);
        if (quota.used >= quota.weeklyCap) {
          await markProjectStatus(supabase, project.id, 'failed', 'ready_to_generate');
          return {
            success: false,
            code: 'quota_exceeded',
            error: `Weekly studio quota reached (${quota.used}/${quota.weeklyCap}).`,
          };
        }
      }

      await markProjectStatus(supabase, project.id, 'generating', 'generating');
      const pendingGenerationContext = buildGenerationSubmissionContext({
        project,
        restaurant,
        modelAlias: requestedAlias,
        retryIndex: 0,
      });
      currentGeneration = isReusingPendingGeneration
        ? latestGeneration
        : await createPendingGenerationRecord({
          supabase,
          project,
          providerName: submissionProvider?.providerName || ATLAS_PROVIDER_NAME,
          modelAlias: pendingGenerationContext.aliases[0],
          resolvedModelId: getResolvedModelCandidate(
            submissionProvider,
            pendingGenerationContext.aliases[0],
            {
              durationSeconds: pendingGenerationContext.storyboardPlan.total_duration_seconds,
              requiredCapabilities: {
                supportsAspectRatio: true,
              },
              strictCapabilities: true,
            }
          ),
          storyboardPlan: pendingGenerationContext.storyboardPlan,
          generationStartedAt: nowIso(),
          generationMetadataSupport,
        });
      const pendingStoryboardPlan = getStoryboardPlanFromGeneration(currentGeneration);
      const preparedInputPath = String(pendingStoryboardPlan?.prepared_input_path || '').trim();
      preparedStartFrameAsset = preparedInputPath
        ? {
          preparedInputPath,
          inputImageUrl: await getSignedInputUrl(supabase, preparedInputPath),
        }
        : await prepareEnhancedStartFrameInputImageAsset(supabase, project);
      const generationTask = await createGenerationTask({
        supabase,
        project,
        restaurant,
        modelAlias: requestedAlias,
        provider: submissionProvider,
        inputImageUrl: preparedStartFrameAsset.inputImageUrl,
        preparedInputPath: preparedStartFrameAsset.preparedInputPath,
        existingGeneration: currentGeneration,
        precomputedContext: pendingGenerationContext,
        retryIndex: 0,
        generationMetadataSupport,
      });
      currentGeneration = generationTask.generation;
      generationAttempt = Math.max(0, getGenerationAttempt(generationTask.storyboardPlan) - 1);
    }

    while (generationAttempt <= maxTextRetries) {
      project = await getProject(supabase, projectId);
      const pollProviderName = String(currentGeneration?.provider || '').trim().toLowerCase() || ATLAS_PROVIDER_NAME;
      const pollProvider = createVideoProvider(pollProviderName);
      result = await pollAndFinalizeGeneration({
        supabase,
        project,
        generation: currentGeneration,
        provider: pollProvider,
        retryIndex: generationAttempt,
        generationMetadataSupport,
      });

      if (result?.shouldRetryTextQa && generationAttempt < maxTextRetries) {
        generationAttempt += 1;
        logger.warn('[Studio] Text artifacts detected, retrying generation once', {
          projectId,
          generationId: currentGeneration.id,
          retryAttempt: generationAttempt,
          requestId: metadata?.requestId,
        });

        if (!preparedStartFrameAsset) {
          const retryStoryboardPlan = getStoryboardPlanFromGeneration(currentGeneration);
          const preparedInputPath = String(retryStoryboardPlan?.prepared_input_path || '').trim();
          preparedStartFrameAsset = preparedInputPath
            ? {
              preparedInputPath,
              inputImageUrl: await getSignedInputUrl(supabase, preparedInputPath),
            }
            : await prepareEnhancedStartFrameInputImageAsset(supabase, project);
        }

        const retryTask = await createGenerationTask({
          supabase,
          project,
          restaurant,
          modelAlias: requestedAlias,
          provider: submissionProvider,
          inputImageUrl: preparedStartFrameAsset.inputImageUrl,
          preparedInputPath: preparedStartFrameAsset.preparedInputPath,
          existingGeneration: currentGeneration,
          retryIndex: generationAttempt,
          generationMetadataSupport,
        });
        currentGeneration = retryTask.generation;
        continue;
      }

      break;
    }

    if (!result) {
      return {
        success: false,
        code: 'studio_generate_failed',
        error: 'Generation did not return a terminal result.',
      };
    }

    logger.info('[Studio] Generation job completed', {
      projectId,
      generationId: currentGeneration.id,
      success: result.success,
      requestId: metadata?.requestId,
    });

    return result;
  } catch (error) {
    const code = normalizeErrorCode(error, 'studio_generate_failed');
    const message = normalizeErrorMessage(error, 'Studio generation failed');
    const retryable = isRetryableError(error);

    if (project && (!retryable || !queueWillRetry)) {
      try {
        await failGenerationAndProject({
          supabase,
          projectId: project.id,
          generationId:
            currentGeneration?.id ||
            String(error?.generationId || '').trim() ||
            null,
          code,
          message,
          timedOut: code === 'provider_timeout',
        });
      } catch (statusError) {
        logger.error('[Studio] Failed to mark generation/project failure state', {
          projectId: project.id,
          statusError: statusError.message,
          requestId: metadata?.requestId,
        });
      }
    }

    logger.error('[Studio] Generation job failed', {
      projectId,
      requestId: metadata?.requestId,
      error: message,
      code,
      retryable,
      queueAttempt,
      queueMaxAttempts,
      queueWillRetry,
    });

    if (retryable && queueWillRetry) {
      throw error;
    }

    return {
      success: false,
      code,
      error: message,
    };
  }
}

export async function handleStudioPublishJob(payload, metadata = {}) {
  const projectId = String(payload?.projectId || '').trim();
  const requestedChannels = normalizeChannels(payload?.channels);
  const queueWillRetry = Boolean(metadata?.queueWillRetry);

  if (!projectId) {
    return { success: false, error: 'Missing projectId for studio publish job' };
  }

  if (!isStudioEnabled()) {
    return { success: false, error: 'Studio is currently disabled' };
  }

  const supabase = getSupabaseAdmin();

  try {
    const project = await getProject(supabase, projectId);
    const restaurant = await getRestaurant(supabase, project.restaurant_id);

    const safety = runSafetyChecks({
      caption: project.caption,
    });

    if (!safety.ok) {
      await markProjectStatus(supabase, project.id, 'failed');
      return {
        success: false,
        code: safety.code,
        error: safety.message,
      };
    }

    const generation = await getProjectGenerationForPublish(supabase, project);
    if (!generation?.source_video_path) {
      await markProjectStatus(supabase, project.id, 'failed');
      return {
        success: false,
        code: 'missing_source_video',
        error: 'Generate a video successfully before publishing.',
      };
    }

    const channelsToPublish = normalizeChannels(requestedChannels?.length ? requestedChannels : project.selected_channels);

    if (channelsToPublish.length === 0) {
      await markProjectStatus(supabase, project.id, 'failed');
      return {
        success: false,
        code: 'missing_channels',
        error: 'Select at least one channel to publish.',
      };
    }

    const linkedCampaign = await getLinkedOfferCampaignForStudioProject(
      supabase,
      project.restaurant_id,
      project.id,
    );

    const campaignContext = linkedCampaign
      ? {
        campaignId: linkedCampaign.campaignId,
        offerId: linkedCampaign.offerId,
        ctaKeyword: linkedCampaign.ctaKeyword,
        ctaToken: buildStudioCampaignToken(linkedCampaign.ctaTokenPrefix, project.id),
      }
      : null;

    const basePublishCaption = String(project.caption || '').trim() || DEFAULT_CTA_TEXT;
    const publishCaption = campaignContext
      ? appendStudioOfferCta(basePublishCaption, {
        keyword: campaignContext.ctaKeyword,
        token: campaignContext.ctaToken,
      })
      : basePublishCaption;

    await markProjectStatus(supabase, project.id, 'publishing');

    let publishedVideoPath = generation.source_video_path;
    let publishedVideoUrl = await createOutputSignedUrl(supabase, publishedVideoPath);

    const publications = await createPublications(
      supabase,
      project,
      channelsToPublish,
      publishedVideoPath,
      campaignContext,
    );

    let successCount = 0;
    let failureCount = 0;

    for (const publication of publications) {
      const channel = String(publication.channel || '').toLowerCase();
      const channelAvailability = getChannelAvailability(restaurant);

      if (!channelAvailability[channel]) {
        failureCount += 1;
        await setPublicationStatus(supabase, publication.id, {
          status: 'failed',
          failure_code: `${channel}_not_connected`,
          failure_message: getMissingConnectionMessage(channel),
          completed_at: nowIso(),
          overlay_video_path: publishedVideoPath,
        });
        continue;
      }

      await setPublicationStatus(supabase, publication.id, {
        status: 'processing',
      });

      try {
        let publishResult;

        if (channel === 'instagram') {
          publishResult = await publishInstagramReel({
            instagramAccountId: restaurant.instagram_account_id,
            accessToken: restaurant.instagram_access_token,
            videoUrl: publishedVideoUrl,
            caption: publishCaption,
          });
        } else if (channel === 'facebook') {
          publishResult = await publishFacebookReel({
            facebookPageId: restaurant.facebook_page_id,
            accessToken: restaurant.facebook_page_access_token,
            videoUrl: publishedVideoUrl,
            caption: publishCaption,
          });
        } else {
          throw new Error(`Unsupported channel: ${channel}`);
        }

        successCount += 1;
        await setPublicationStatus(supabase, publication.id, {
          status: 'succeeded',
          platform_media_id: publishResult.mediaId || null,
          platform_post_id: publishResult.postId || null,
          platform_permalink: publishResult.permalink || null,
          failure_code: null,
          failure_message: null,
          completed_at: nowIso(),
          overlay_video_path: publishedVideoPath,
        });
      } catch (error) {
        failureCount += 1;
        await setPublicationStatus(supabase, publication.id, {
          status: 'failed',
          failure_code: normalizeErrorCode(error, `${channel}_publish_failed`),
          failure_message: normalizeErrorMessage(error, `Failed to publish on ${channel}`),
          completed_at: nowIso(),
          overlay_video_path: publishedVideoPath,
        });
      }
    }

    await markProjectStatus(supabase, project.id, successCount > 0 ? 'published' : 'failed');

    logger.info('[Studio] Publish job completed', {
      projectId,
      requestId: metadata?.requestId,
      successCount,
      failureCount,
    });

    return {
      success: successCount > 0,
      projectId,
      successCount,
      failureCount,
    };
  } catch (error) {
    const code = normalizeErrorCode(error, 'studio_publish_failed');
    const message = normalizeErrorMessage(error, 'Studio publish failed');
    const retryable = isRetryableError(error);

    logger.error('[Studio] Publish job failed', {
      projectId,
      requestId: metadata?.requestId,
      code,
      error: message,
      retryable,
      queueWillRetry,
    });

    if (retryable && queueWillRetry) {
      throw error;
    }

    if (projectId) {
      try {
        await markProjectStatus(supabase, projectId, 'failed');
      } catch (statusError) {
        logger.error('[Studio] Failed to mark project failed after publish error', {
          projectId,
          requestId: metadata?.requestId,
          statusError: normalizeErrorMessage(statusError, 'Unknown status update error'),
        });
      }
    }

    return {
      success: false,
      code,
      error: message,
    };
  }
}

export const __studioServiceTest = {
  createGenerationTask,
  buildSeedanceSingleTaskInputFromCreativePackage,
  pollAndFinalizeGeneration,
  prepareEnhancedStartFrameInputImageUrl,
  normalizeStudioModelAlias,
};

export async function runStudioRetentionCleanup(options = {}) {
  const limit = Math.max(1, Math.min(200, Number.parseInt(String(options.limit || '50'), 10)));
  const retentionDays = getStudioAssetRetentionDays();
  const supabase = getSupabaseAdmin();

  const staleProjectsQuery = await query(
    `
      SELECT
        p.id,
        p.input_image_path,
        p.interior_image_path,
        COALESCE(array_agg(DISTINCT g.source_video_path) FILTER (WHERE g.source_video_path IS NOT NULL), '{}') AS source_paths,
        COALESCE(array_agg(DISTINCT pub.overlay_video_path) FILTER (WHERE pub.overlay_video_path IS NOT NULL), '{}') AS overlay_paths
      FROM social_video_projects p
      LEFT JOIN social_video_generations g ON g.project_id = p.id
      LEFT JOIN social_video_publications pub ON pub.project_id = p.id
      WHERE p.created_at < NOW() - ($1::INT * INTERVAL '1 day')
        AND NOT EXISTS (
          SELECT 1
          FROM social_video_publications success_pub
          WHERE success_pub.project_id = p.id
            AND success_pub.status = 'succeeded'
        )
      GROUP BY p.id, p.input_image_path, p.interior_image_path
      ORDER BY p.created_at ASC
      LIMIT $2
    `,
    [retentionDays, limit],
  );

  const staleRows = staleProjectsQuery.rows || [];
  if (staleRows.length === 0) {
    return {
      success: true,
      scanned: 0,
      deletedProjects: 0,
      deletedInputAssets: 0,
      deletedOutputAssets: 0,
    };
  }

  const projectIds = staleRows.map((row) => row.id);

  const inputPaths = staleRows.flatMap((row) => [
    row.input_image_path,
    row.interior_image_path,
  ]).filter(Boolean);
  const outputPaths = staleRows.flatMap((row) => [
    ...(Array.isArray(row.source_paths) ? row.source_paths : []),
    ...(Array.isArray(row.overlay_paths) ? row.overlay_paths : []),
  ]);

  await removeStoragePaths(supabase, 'studio-inputs', inputPaths);
  await removeStoragePaths(supabase, 'studio-outputs', outputPaths);

  const { error: deleteError } = await supabase
    .from('social_video_projects')
    .delete()
    .in('id', projectIds);

  if (deleteError) {
    throw new Error(`Failed deleting stale studio projects: ${deleteError.message}`);
  }

  logger.info('[Studio] Retention cleanup completed', {
    deletedProjects: projectIds.length,
    retentionDays,
  });

  return {
    success: true,
    scanned: staleRows.length,
    deletedProjects: projectIds.length,
    deletedInputAssets: [...new Set(inputPaths)].length,
    deletedOutputAssets: [...new Set(outputPaths)].length,
  };
}
