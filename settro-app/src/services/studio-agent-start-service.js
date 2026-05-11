import logger from '../lib/logger.js';
import { getSupabaseAdmin } from '../lib/supabase-admin.js';
import { isStudioEnabled } from './studio-config.js';
import * as studioAgentModule from '../../web/src/lib/studio-agent.js';
import * as studioAgentStartModule from '../../web/src/lib/studio-agent-start.js';

function resolveInteropModuleExports(moduleNamespace) {
  if (!moduleNamespace || typeof moduleNamespace !== 'object') {
    return {};
  }

  const defaultExport = moduleNamespace.default;
  if (defaultExport && typeof defaultExport === 'object') {
    return { ...defaultExport, ...moduleNamespace };
  }

  return moduleNamespace;
}

function getRequiredModuleFunction(moduleExports, exportName, modulePath) {
  const candidate = moduleExports?.[exportName];
  if (typeof candidate !== 'function') {
    throw new Error(
      `Studio agent startup service requires ${exportName} from ${modulePath}`
    );
  }
  return candidate;
}

const studioAgentExports = resolveInteropModuleExports(studioAgentModule);
const studioAgentStartExports = resolveInteropModuleExports(studioAgentStartModule);

const analyzeStudioImage = getRequiredModuleFunction(
  studioAgentExports,
  'analyzeStudioImage',
  '../../web/src/lib/studio-agent.js'
);
const buildCreativePackage = getRequiredModuleFunction(
  studioAgentExports,
  'buildCreativePackage',
  '../../web/src/lib/studio-agent.js'
);
const buildRestaurantContextSnapshot = getRequiredModuleFunction(
  studioAgentExports,
  'buildRestaurantContextSnapshot',
  '../../web/src/lib/studio-agent.js'
);
const buildStudioAgentMessage = getRequiredModuleFunction(
  studioAgentExports,
  'buildStudioAgentMessage',
  '../../web/src/lib/studio-agent.js'
);
const createStudioTrendCacheAdapter = getRequiredModuleFunction(
  studioAgentExports,
  'createStudioTrendCacheAdapter',
  '../../web/src/lib/studio-agent.js'
);
const fetchTrendSignals = getRequiredModuleFunction(
  studioAgentExports,
  'fetchTrendSignals',
  '../../web/src/lib/studio-agent.js'
);
const planConversation = getRequiredModuleFunction(
  studioAgentExports,
  'planConversation',
  '../../web/src/lib/studio-agent.js'
);
const rankCreativePlaybookStrategies = getRequiredModuleFunction(
  studioAgentExports,
  'rankCreativePlaybookStrategies',
  '../../web/src/lib/studio-agent.js'
);
const buildStudioAgentOwnerFacingErrorMessage = getRequiredModuleFunction(
  studioAgentStartExports,
  'buildStudioAgentOwnerFacingErrorMessage',
  '../../web/src/lib/studio-agent-start.js'
);
const buildStudioAgentStartupTranscript = getRequiredModuleFunction(
  studioAgentStartExports,
  'buildStudioAgentStartupTranscript',
  '../../web/src/lib/studio-agent-start.js'
);
const hasStudioAgentSuccessfulStartupSnapshot = getRequiredModuleFunction(
  studioAgentStartExports,
  'hasStudioAgentSuccessfulStartupSnapshot',
  '../../web/src/lib/studio-agent-start.js'
);
const isStudioAgentStartupInProgressStatus = getRequiredModuleFunction(
  studioAgentStartExports,
  'isStudioAgentStartupInProgressStatus',
  '../../web/src/lib/studio-agent-start.js'
);
const toOptionalString = getRequiredModuleFunction(
  studioAgentStartExports,
  'toOptionalString',
  '../../web/src/lib/studio-agent-start.js'
);

const studioAgentStartDeps = {
  getSupabaseAdmin,
  analyzeStudioImage,
  buildCreativePackage,
  buildRestaurantContextSnapshot,
  buildStudioAgentMessage,
  createStudioTrendCacheAdapter,
  fetchTrendSignals,
  planConversation,
  rankCreativePlaybookStrategies,
};

const IMAGE_ANALYSIS_TIMEOUT_MS = readPositiveInt(
  process.env.STUDIO_AGENT_IMAGE_ANALYSIS_TIMEOUT_MS,
  20_000
);
const CREATIVE_PLAN_TIMEOUT_MS = readPositiveInt(
  process.env.STUDIO_AGENT_CREATIVE_PLAN_TIMEOUT_MS,
  45_000
);
const FIRST_REPLY_TIMEOUT_MS = readPositiveInt(
  process.env.STUDIO_AGENT_FIRST_REPLY_TIMEOUT_MS,
  20_000
);
const STUDIO_AGENT_TRACE_MARKER = '🧭';
const CONNECTION_ISSUE_MESSAGE =
  'Connection lost while loading Studio Agent. Please try again.';
const STARTUP_TERMINAL_SUCCESS_STATUSES = new Set(['ready_to_generate', 'collecting']);

function readPositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeTimestampToken(token) {
  const value = toOptionalString(token);
  if (!value) {
    return null;
  }

  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  return new Date(parsed).toISOString();
}

function startupTokensMatch(startupToken, currentStartupToken) {
  const expectedToken = toOptionalString(startupToken);
  const observedToken = toOptionalString(currentStartupToken);

  if (!expectedToken || !observedToken) {
    return false;
  }

  if (expectedToken === observedToken) {
    return true;
  }

  const normalizedExpectedToken = normalizeTimestampToken(expectedToken);
  const normalizedObservedToken = normalizeTimestampToken(observedToken);

  return (
    normalizedExpectedToken != null &&
    normalizedObservedToken != null &&
    normalizedExpectedToken === normalizedObservedToken
  );
}

function buildStartupTokenTraceFields(startupToken, currentStartupToken) {
  const expectedToken = toOptionalString(startupToken);
  const observedToken = toOptionalString(currentStartupToken);
  const normalizedExpectedToken = normalizeTimestampToken(expectedToken);
  const normalizedObservedToken = normalizeTimestampToken(observedToken);

  return {
    startupToken: expectedToken,
    currentStartupToken: observedToken,
    startupTokenNormalized: normalizedExpectedToken,
    currentStartupTokenNormalized: normalizedObservedToken,
    startupTokensExactMatch:
      Boolean(expectedToken) &&
      Boolean(observedToken) &&
      expectedToken === observedToken,
    startupTokensInstantMatch:
      normalizedExpectedToken != null &&
      normalizedObservedToken != null &&
      normalizedExpectedToken === normalizedObservedToken,
  };
}

function parseLooseJson(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return null;

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeErrorCode(error, fallback = 'studio_agent_start_failed') {
  const code = String(error?.code || '').trim().toLowerCase();
  return code || fallback;
}

function normalizeErrorMessage(error, fallback) {
  const message = String(error?.message || '').trim();
  return message || fallback;
}

function createStartupError({
  code,
  message,
  queueRetryable = false,
  ownerRetryable = queueRetryable,
}) {
  const error = new Error(message);
  error.code = code;
  error.queueRetryable = queueRetryable;
  error.ownerRetryable = ownerRetryable;
  return error;
}

function isNetworkErrorCode(code) {
  return [
    'etimedout',
    'econnreset',
    'econnrefused',
    'enotfound',
    'eai_again',
    'abort_error',
    'timeout',
  ].includes(String(code || '').trim().toLowerCase());
}

function classifyStartupFailure(error) {
  const code = normalizeErrorCode(error);
  const message = normalizeErrorMessage(error, 'Failed to start Studio agent');
  const combined = `${code} ${message}`.trim().toLowerCase();

  const queueRetryable =
    Boolean(error?.queueRetryable) ||
    isNetworkErrorCode(error?.code) ||
    combined.includes('openrouter vision error 5') ||
    combined.includes('openrouter creative planner error 5') ||
    combined.includes('openrouter planner error 5') ||
    combined.includes('timed out') ||
    combined.includes('fetch failed') ||
    combined.includes('network') ||
    combined.includes('connection');

  const ownerRetryable =
    Boolean(error?.ownerRetryable) ||
    queueRetryable ||
    combined.includes('studio agent creative planner') ||
    combined.includes('studio_agent_creative_plan');

  const ownerFacingMessage = queueRetryable
    ? CONNECTION_ISSUE_MESSAGE
    : buildStudioAgentOwnerFacingErrorMessage(error, 'Failed to start Studio agent');

  return {
    code,
    message,
    queueRetryable,
    ownerRetryable,
    ownerFacingMessage,
  };
}

function normalizeRestaurantMenuCacheRow(rows, restaurant) {
  const cacheRows = Array.isArray(rows) ? rows : [];
  if (cacheRows.length === 0) return null;

  const preferredType = String(restaurant?.ordering_site_type || '')
    .trim()
    .toLowerCase();
  if (preferredType) {
    const match = cacheRows.find(
      (row) =>
        String(row?.pos_type || '')
          .trim()
          .toLowerCase() === preferredType
    );
    if (match) return match;
  }

  return cacheRows[0] || null;
}

function normalizeHistoryGeneration(generation) {
  if (!generation) return null;
  return {
    status: String(generation?.status || '').trim() || 'unknown',
    completed_at: String(generation?.completed_at || '').trim() || null,
  };
}

function buildProjectHistory(projectRows, relations) {
  return (Array.isArray(projectRows) ? projectRows : []).map((project) => {
    const creativePackage = parseLooseJson(project?.creative_package) || {};
    const publications = relations.publicationsByProject.get(project.id) || [];
    const lastGeneration = normalizeHistoryGeneration(
      (relations.generationsByProject.get(project.id) || [])[0]
    );
    const selectedConcept =
      creativePackage?.selected_concept &&
      typeof creativePackage.selected_concept === 'object'
        ? creativePackage.selected_concept
        : null;

    return {
      project_id: String(project?.id || '').trim(),
      title:
        String(project?.title_override || '').trim() ||
        String(creativePackage?.concept_summary || '').trim() ||
        'Untitled Studio project',
      concept_summary: String(creativePackage?.concept_summary || '').trim(),
      selected_concept_id: String(selectedConcept?.id || '').trim() || null,
      selected_concept_label: String(selectedConcept?.label || '').trim() || null,
      selected_creative_mode:
        String(
          creativePackage?.selected_creative_mode ||
            creativePackage?.selected_creative_mode_id ||
            ''
        ).trim() || null,
      status: String(project?.status || '').trim() || 'unknown',
      updated_at: String(project?.updated_at || '').trim() || null,
      last_generation_status: lastGeneration?.status || null,
      last_generation_completed_at: lastGeneration?.completed_at || null,
      publication_outcomes: publications.map((publication) => ({
        channel: String(publication?.channel || '').trim() || 'unknown',
        status: String(publication?.status || '').trim() || 'unknown',
        permalink: String(publication?.platform_permalink || '').trim() || null,
      })),
    };
  });
}

function buildPerformancePriorsFromHistory(projectHistory) {
  const history = Array.isArray(projectHistory) ? projectHistory : [];
  const priorMap = new Map();

  for (const project of history) {
    const projectId = String(project?.project_id || '').trim();
    if (!projectId) continue;

    const succeededPublications = Array.isArray(project?.publication_outcomes)
      ? project.publication_outcomes.filter(
          (outcome) => String(outcome?.status || '').trim() === 'succeeded'
        )
      : [];
    const conceptSummary = String(project?.concept_summary || '').trim();
    const selectedConceptLabel = String(project?.selected_concept_label || '').trim();

    if (succeededPublications.length > 0 && conceptSummary) {
      const kind =
        succeededPublications.length > 1
          ? 'cross_channel_success'
          : 'published_winner';
      const key = `${kind}:${conceptSummary.toLowerCase()}`;
      const current = priorMap.get(key) || {
        kind,
        signal:
          succeededPublications.length > 1
            ? `This concept already published successfully across ${succeededPublications
                .map((outcome) => String(outcome.channel || '').trim() || 'unknown')
                .join(' + ')}: ${conceptSummary}`
            : `A recent published winner leaned into: ${conceptSummary}`,
        confidence: succeededPublications.length > 1 ? 'high' : 'medium',
        source_project_ids: [],
      };
      current.source_project_ids = Array.from(
        new Set([...current.source_project_ids, projectId])
      );
      priorMap.set(key, current);
    }

    if (
      ['failed', 'timed_out'].includes(
        String(project?.last_generation_status || '').trim()
      )
    ) {
      const label = selectedConceptLabel || conceptSummary || String(project?.title || '').trim();
      const key = `generation_failure:${label.toLowerCase()}`;
      const current = priorMap.get(key) || {
        kind: 'generation_failure',
        signal: `A recent generation attempt failed before publish around: ${label}`,
        confidence: 'low',
        source_project_ids: [],
      };
      current.source_project_ids = Array.from(
        new Set([...current.source_project_ids, projectId])
      );
      priorMap.set(key, current);
    }
  }

  return Array.from(priorMap.values()).slice(0, 4);
}

function loadMetaPerformancePriors(restaurant) {
  const hasConnectedTokens = Boolean(
    String(restaurant?.facebook_page_id || '').trim() &&
      String(restaurant?.facebook_page_access_token || '').trim()
  );

  if (!hasConnectedTokens) {
    return {
      priors: [],
      metaInsightsAvailable: false,
      capabilityNotes: [
        'Meta performance enrichment is unavailable because this restaurant does not have a stored Facebook Page insights token.',
      ],
    };
  }

  return {
    priors: [],
    metaInsightsAvailable: false,
    capabilityNotes: [
      'Meta performance enrichment is not enabled in the current Studio Director backend, so project history is the only performance evidence source.',
    ],
  };
}

async function getProject(supabase, projectId) {
  const { data, error } = await supabase
    .from('social_video_projects')
    .select('*')
    .eq('id', projectId)
    .single();

  if (error || !data) {
    throw createStartupError({
      code: 'project_not_found',
      message: 'Project not found',
    });
  }

  return data;
}

async function getRestaurant(supabase, restaurantId) {
  const { data, error } = await supabase
    .from('restaurants')
    .select(
      [
        'id',
        'name',
        'existing_website_url',
        'website_slug',
        'ordering_site_type',
        'scraped_brand_data',
        'brand_logo_status',
        'brand_logo_path',
        'brand_logo_source_url',
        'brand_logo_error',
        'facebook_page_id',
        'facebook_page_access_token',
        'instagram_account_id',
        'instagram_access_token',
      ].join(', ')
    )
    .eq('id', restaurantId)
    .single();

  if (error || !data) {
    throw new Error('Failed to load restaurant context for Studio agent');
  }

  return data;
}

async function getMenuCache(supabase, restaurantId) {
  const { data, error } = await supabase
    .from('restaurant_menu_cache')
    .select('restaurant_id, pos_type, menu_data, item_count, category_count, last_synced_at')
    .eq('restaurant_id', restaurantId)
    .order('last_synced_at', { ascending: false })
    .limit(3);

  if (error) {
    throw new Error('Failed to load menu context for Studio agent');
  }

  return data || [];
}

async function loadProjectRelations(supabase, projectIds) {
  if (!Array.isArray(projectIds) || projectIds.length === 0) {
    return {
      generationsByProject: new Map(),
      publicationsByProject: new Map(),
    };
  }

  const [{ data: generations, error: generationsError }, { data: publications, error: publicationsError }] =
    await Promise.all([
      supabase
        .from('social_video_generations')
        .select('*')
        .in('project_id', projectIds)
        .order('created_at', { ascending: false }),
      supabase
        .from('social_video_publications')
        .select('*')
        .in('project_id', projectIds)
        .order('created_at', { ascending: false }),
    ]);

  if (generationsError) {
    throw new Error('Failed to load Studio generation history');
  }

  if (publicationsError) {
    throw new Error('Failed to load Studio publication history');
  }

  const generationsByProject = new Map();
  for (const generation of generations || []) {
    const current = generationsByProject.get(generation.project_id) || [];
    current.push(generation);
    generationsByProject.set(generation.project_id, current);
  }

  const publicationsByProject = new Map();
  for (const publication of publications || []) {
    const current = publicationsByProject.get(publication.project_id) || [];
    current.push(publication);
    publicationsByProject.set(publication.project_id, current);
  }

  return {
    generationsByProject,
    publicationsByProject,
  };
}

async function getProjectMessages(supabase, projectId) {
  const { data, error } = await supabase
    .from('social_video_project_messages')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Failed to load Studio agent transcript: ${error.message}`);
  }

  return data || [];
}

async function loadProjectHistoryContext(supabase, restaurantId, projectId) {
  const { data: historyProjects, error: historyProjectsError } = await supabase
    .from('social_video_projects')
    .select('id, title_override, prompt, creative_package, status, updated_at')
    .eq('restaurant_id', restaurantId)
    .neq('id', projectId)
    .order('updated_at', { ascending: false })
    .limit(10);

  if (historyProjectsError) {
    throw new Error('Failed to load Studio project history');
  }

  const historyProjectIds = (historyProjects || []).map((row) => row.id).filter(Boolean);
  const historyRelations = await loadProjectRelations(supabase, historyProjectIds);
  const projectHistory = buildProjectHistory(historyProjects || [], historyRelations);

  return projectHistory;
}

async function createSignedInputUrl(supabase, path) {
  const normalizedPath = toOptionalString(path);
  if (!normalizedPath) {
    return null;
  }

  const { data, error } = await supabase.storage
    .from('studio-inputs')
    .createSignedUrl(normalizedPath, 15 * 60);

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

async function replaceProjectMessages(supabase, projectId, messages) {
  const { error: deleteError } = await supabase
    .from('social_video_project_messages')
    .delete()
    .eq('project_id', projectId);

  if (deleteError) {
    throw new Error(`Failed to reset Studio agent transcript: ${deleteError.message}`);
  }

  const rows = (Array.isArray(messages) ? messages : []).filter(
    (message) => message && message.content
  );
  if (rows.length === 0) {
    return;
  }

  const { error: insertError } = await supabase
    .from('social_video_project_messages')
    .insert(rows);

  if (insertError) {
    throw new Error(`Failed to persist Studio agent transcript: ${insertError.message}`);
  }
}

async function updateProjectState(supabase, {
  projectId,
  restaurantId,
  updates,
  expectedStartupToken = null,
}) {
  let query = supabase
    .from('social_video_projects')
    .update(updates)
    .eq('id', projectId)
    .eq('restaurant_id', restaurantId);

  if (expectedStartupToken) {
    query = query.eq('agent_status_updated_at', expectedStartupToken);
  }

  const { data, error } = await query.select('*').maybeSingle();

  if (error) {
    throw new Error(`Failed to update Studio agent project state: ${error.message}`);
  }

  return data || null;
}

function logStartupStage({
  level = 'info',
  stage,
  outcome,
  projectId,
  requestId,
  jobId,
  elapsedMs,
  ...meta
}) {
  logger[level]('[Studio Agent Startup] Stage', {
    projectId,
    requestId,
    jobId,
    stage,
    outcome,
    elapsedMs,
    ...meta,
  });
}

function logStartupTrace(event, payload = {}) {
  logger.info(`${STUDIO_AGENT_TRACE_MARKER} [StudioAgentTrace] ${event}`, payload);
}

async function runStartupStage({
  stage,
  projectId,
  requestId,
  jobId,
  execute,
}) {
  const startedAt = Date.now();

  try {
    const result = await execute();
    logStartupStage({
      stage,
      outcome: 'succeeded',
      projectId,
      requestId,
      jobId,
      elapsedMs: Date.now() - startedAt,
    });
    return result;
  } catch (error) {
    logStartupStage({
      level: 'warn',
      stage,
      outcome: 'failed',
      projectId,
      requestId,
      jobId,
      elapsedMs: Date.now() - startedAt,
      code: normalizeErrorCode(error),
      error: normalizeErrorMessage(error, 'Unknown startup stage failure'),
    });
    throw error;
  }
}

async function withTimeout({
  stage,
  timeoutMs,
  queueRetryable = true,
  ownerRetryable = true,
  execute,
}) {
  let timer = null;

  try {
    return await Promise.race([
      execute(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(
            createStartupError({
              code: `${stage}_timeout`,
              message: `${stage} timed out`,
              queueRetryable,
              ownerRetryable,
            })
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function persistTerminalStartupFailure({
  supabase,
  project,
  currentStartupToken,
  restoreAgentStatus,
  preserveExistingResultOnFailure,
  requestId,
  jobId,
  failure,
}) {
  const startedAt = Date.now();
  const nextStatusToken = nowIso();
  const updates = {
    agent_status: restoreAgentStatus,
    agent_error_code: failure.code,
    agent_error_message: failure.ownerFacingMessage,
    agent_error_retryable: failure.ownerRetryable,
    agent_status_updated_at: nextStatusToken,
    updated_at: nextStatusToken,
  };

  if (!preserveExistingResultOnFailure) {
    updates.creative_package = null;
    updates.source_context_snapshot = null;
  }

  const updatedProject = await updateProjectState(supabase, {
    projectId: project.id,
    restaurantId: project.restaurant_id,
    updates,
    expectedStartupToken: currentStartupToken,
  });

  if (!updatedProject) {
    logStartupStage({
      stage: 'persist_terminal_failure',
      outcome: 'skipped',
      projectId: project.id,
      requestId,
      jobId,
      elapsedMs: Date.now() - startedAt,
      reason: 'startup_token_superseded',
    });
    return;
  }

  if (!preserveExistingResultOnFailure) {
    await replaceProjectMessages(supabase, project.id, []);
  }

  logStartupStage({
    stage: 'persist_terminal_failure',
    outcome: 'succeeded',
    projectId: project.id,
    requestId,
    jobId,
    elapsedMs: Date.now() - startedAt,
    restoredAgentStatus: restoreAgentStatus,
    code: failure.code,
    retryable: failure.ownerRetryable,
  });
}

async function runStudioAgentStartupJob(payload, metadata = {}) {
  const projectId = String(payload?.projectId || '').trim();
  const locale = String(payload?.locale || 'en-US').trim() || 'en-US';
  const seededQuestionAnswers =
    payload?.seededQuestionAnswers &&
    typeof payload.seededQuestionAnswers === 'object'
      ? payload.seededQuestionAnswers
      : {};
  const seededBriefSummary = toOptionalString(payload?.seededBriefSummary);
  const selectedCreativeMode = toOptionalString(payload?.selectedCreativeMode);
  const restoreAgentStatus =
    toOptionalString(payload?.restoreAgentStatus) || 'idle';
  const startupToken = toOptionalString(payload?.startupToken);
  const requestId = toOptionalString(metadata?.requestId);
  const jobId = toOptionalString(metadata?.jobId);

  if (!projectId) {
    throw createStartupError({
      code: 'project_id_required',
      message: 'Missing projectId for Studio agent startup job',
    });
  }

  if (!startupToken) {
    throw createStartupError({
      code: 'startup_token_required',
      message: 'Missing startup token for Studio agent startup job',
    });
  }

  const supabase = studioAgentStartDeps.getSupabaseAdmin();
  let project = await getProject(supabase, projectId);
  const currentProjectStartupToken = toOptionalString(project.agent_status_updated_at);
  const startupStatusInProgress = isStudioAgentStartupInProgressStatus(
    project.agent_status
  );
  const startupTokenMatchesCurrent = startupTokensMatch(
    startupToken,
    currentProjectStartupToken
  );

  logStartupTrace('worker.begin', {
    projectId,
    requestId,
    jobId,
    agentStatus: toOptionalString(project.agent_status),
    startupStatusInProgress,
    startupTokenMatchesCurrent,
    ...buildStartupTokenTraceFields(startupToken, currentProjectStartupToken),
  });

  if (!startupStatusInProgress || !startupTokenMatchesCurrent) {
    logStartupTrace('worker.skip.startup_not_current', {
      projectId,
      requestId,
      jobId,
      agentStatus: toOptionalString(project.agent_status),
      startupStatusInProgress,
      startupTokenMatchesCurrent,
      mismatchReason: startupStatusInProgress
        ? 'startup_token_mismatch'
        : 'agent_status_not_in_progress',
      ...buildStartupTokenTraceFields(startupToken, currentProjectStartupToken),
    });
    return {
      success: true,
      skipped: true,
      reason: 'startup_not_current',
      projectId,
    };
  }

  const existingMessages = await getProjectMessages(supabase, projectId);
  const preserveExistingResultOnFailure = hasStudioAgentSuccessfulStartupSnapshot(
    project,
    existingMessages
  );

  if (
    preserveExistingResultOnFailure &&
    STARTUP_TERMINAL_SUCCESS_STATUSES.has(String(project.agent_status || '').trim())
  ) {
    logStartupTrace('worker.skip.already_started', {
      projectId,
      requestId,
      jobId,
      startupToken,
      agentStatus: toOptionalString(project.agent_status),
      currentStartupToken: toOptionalString(project.agent_status_updated_at),
    });
    return {
      success: true,
      skipped: true,
      reason: 'already_started',
      projectId,
    };
  }

  const restaurant = await runStartupStage({
    stage: 'validate_project_input',
    projectId,
    requestId,
    jobId,
    execute: async () => getRestaurant(supabase, project.restaurant_id),
  });

  if (!toOptionalString(project.input_image_path)) {
    throw createStartupError({
      code: 'input_image_missing',
      message: 'Upload a food image before starting the Studio agent.',
    });
  }

  const menuCacheRows = await getMenuCache(supabase, project.restaurant_id);
  const channelConnections = {
    instagram: Boolean(
      String(restaurant?.instagram_account_id || '').trim() &&
        String(restaurant?.instagram_access_token || '').trim()
    ),
    facebook: Boolean(
      String(restaurant?.facebook_page_id || '').trim() &&
        String(restaurant?.facebook_page_access_token || '').trim()
    ),
  };
  const projectHistory = await loadProjectHistoryContext(
    supabase,
    project.restaurant_id,
    project.id
  );
  const metaPerformance = loadMetaPerformancePriors(restaurant);
  const performancePriors = [
    ...buildPerformancePriorsFromHistory(projectHistory),
    ...metaPerformance.priors,
  ];
  const menuCache = normalizeRestaurantMenuCacheRow(menuCacheRows, restaurant);
  const restaurantContextSnapshot = studioAgentStartDeps.buildRestaurantContextSnapshot({
    project,
    restaurant,
    menuCache,
    brandLogo: null,
    channelConnections,
  });
  const inputImageUrl = await createSignedInputUrl(supabase, project.input_image_path);

  if (!inputImageUrl) {
    throw createStartupError({
      code: 'input_image_missing',
      message: 'Upload a food image before starting the Studio agent.',
    });
  }

  const imageAnalysis = await runStartupStage({
    stage: 'analyze_image',
    projectId,
    requestId,
    jobId,
    execute: async () =>
      withTimeout({
        stage: 'studio_agent_image_analysis',
        timeoutMs: IMAGE_ANALYSIS_TIMEOUT_MS,
        execute: async () =>
          studioAgentStartDeps.analyzeStudioImage({
            imageUrl: inputImageUrl,
            restaurantContext: restaurantContextSnapshot,
          }),
      }),
  });

  let currentStartupToken = currentProjectStartupToken || startupToken;
  let nextToken = nowIso();
  let updatedProject = await updateProjectState(supabase, {
    projectId: project.id,
    restaurantId: project.restaurant_id,
    updates: {
      agent_status: 'collecting',
      agent_error_code: null,
      agent_error_message: null,
      agent_error_retryable: null,
      agent_status_updated_at: nextToken,
      updated_at: nextToken,
    },
    expectedStartupToken: currentStartupToken,
  });

  if (!updatedProject) {
    logStartupTrace('worker.skip.superseded_after_analysis', {
      projectId,
      requestId,
      jobId,
      startupToken,
      nextStartupToken: nextToken,
    });
    return {
      success: true,
      skipped: true,
      reason: 'startup_superseded_after_analysis',
      projectId,
    };
  }

  currentStartupToken =
    toOptionalString(updatedProject.agent_status_updated_at) || nextToken;
  project = updatedProject;

  const trendSignals = await runStartupStage({
    stage: 'resolve_trend_signals',
    projectId,
    requestId,
    jobId,
    execute: async () =>
      studioAgentStartDeps.fetchTrendSignals({
        imageAnalysis,
        selectedCreativeMode,
        locale,
        cacheAdapter: studioAgentStartDeps.createStudioTrendCacheAdapter(supabase),
        liveLookupFn: null,
      }),
  });

  const rankedStrategies = studioAgentStartDeps.rankCreativePlaybookStrategies({
    imageAnalysis,
    trendSignals,
    selectedCreativeMode,
  });

  const creativePackage = await runStartupStage({
    stage: 'build_creative_package',
    projectId,
    requestId,
    jobId,
    execute: async () =>
      withTimeout({
        stage: 'studio_agent_creative_plan',
        timeoutMs: CREATIVE_PLAN_TIMEOUT_MS,
        queueRetryable: true,
        ownerRetryable: true,
        execute: async () =>
          studioAgentStartDeps.buildCreativePackage({
            existingCreativePackage: {
              question_answers: seededQuestionAnswers,
            },
            restaurantContextSnapshot,
            imageAnalysis,
            trendSignals,
            rankedStrategies,
            projectHistory,
            performancePriors,
            capabilityNotes: metaPerformance.capabilityNotes,
            metaInsightsAvailable: metaPerformance.metaInsightsAvailable,
            recentMessages: seededBriefSummary
              ? [
                  {
                    role: 'user',
                    content: seededBriefSummary,
                  },
                ]
              : [],
          }),
      }),
  });

  const conversation = await runStartupStage({
    stage: 'build_first_assistant_reply',
    projectId,
    requestId,
    jobId,
    execute: async () =>
      withTimeout({
        stage: 'studio_agent_first_reply',
        timeoutMs: FIRST_REPLY_TIMEOUT_MS,
        queueRetryable: true,
        ownerRetryable: true,
        execute: async () =>
          studioAgentStartDeps.planConversation({
            creativePackage,
            imageAnalysis,
            restaurantContextSnapshot,
            rankedStrategies,
          }),
      }),
  });

  const transcript = [
    ...buildStudioAgentStartupTranscript({
      projectId: project.id,
      restaurantId: project.restaurant_id,
      seededBriefSummary,
      buildMessage: (input) => studioAgentStartDeps.buildStudioAgentMessage(input),
    }),
    studioAgentStartDeps.buildStudioAgentMessage({
      projectId: project.id,
      restaurantId: project.restaurant_id,
      role: 'assistant',
      messageType: conversation.ready_to_generate ? 'action' : 'message',
      content: conversation.assistant_message.content,
      chips: conversation.assistant_message.chips,
      questionId: conversation.assistant_message.question_id,
      actionId: conversation.assistant_message.action_id,
      actionLabel: conversation.assistant_message.action_label,
      metadata: conversation.assistant_message.metadata,
    }),
    ...(conversation.ready_to_generate
      ? [
          studioAgentStartDeps.buildStudioAgentMessage({
            projectId: project.id,
            restaurantId: project.restaurant_id,
            role: 'system',
            messageType: 'status',
            content: 'Ready to generate',
          }),
        ]
      : []),
  ];

  await runStartupStage({
    stage: 'persist_final_transcript_state',
    projectId,
    requestId,
    jobId,
    execute: async () => {
      const completedAt = nowIso();
      const nextStatusToken = completedAt;
      const persistedProject = await updateProjectState(supabase, {
        projectId: project.id,
        restaurantId: project.restaurant_id,
        updates: {
          agent_status: conversation.ready_to_generate
            ? 'ready_to_generate'
            : 'collecting',
          agent_error_code: null,
          agent_error_message: null,
          agent_error_retryable: null,
          creative_package: {
            ...creativePackage,
            ready_to_generate: conversation.ready_to_generate,
          },
          source_context_snapshot: restaurantContextSnapshot,
          entry_image_source:
            String(project.entry_image_source || '').trim() || 'studio_upload',
          agent_status_updated_at: nextStatusToken,
          updated_at: completedAt,
        },
        expectedStartupToken: currentStartupToken,
      });

      if (!persistedProject) {
        return null;
      }

      await replaceProjectMessages(supabase, project.id, transcript);
      return persistedProject;
    },
  });

  return {
    success: true,
    projectId: project.id,
    agentStatus: conversation.ready_to_generate ? 'ready_to_generate' : 'collecting',
    readyToGenerate: Boolean(conversation.ready_to_generate),
    transcriptCount: transcript.length,
  };
}

export async function handleStudioAgentStartJob(payload, metadata = {}) {
  const projectId = String(payload?.projectId || '').trim();
  const queueAttempt = Number(metadata?.queueAttempt || 1);
  const queueMaxAttempts = Number(metadata?.queueMaxAttempts || 1);
  const queueWillRetry = Boolean(metadata?.queueWillRetry);
  const requestId = toOptionalString(metadata?.requestId);
  const jobId = toOptionalString(metadata?.jobId);
  let project = null;

  if (!projectId) {
    return { success: false, error: 'Missing projectId for Studio agent startup job' };
  }

  if (!isStudioEnabled()) {
    return { success: false, error: 'Studio is currently disabled' };
  }

  const supabase = studioAgentStartDeps.getSupabaseAdmin();

  try {
    project = await getProject(supabase, projectId);
    const result = await runStudioAgentStartupJob(payload, metadata);

    logger.info('[Studio Agent Startup] Job completed', {
      projectId,
      requestId,
      jobId,
      queueAttempt,
      queueMaxAttempts,
      result,
    });
    logStartupTrace('worker.completed', {
      projectId,
      requestId,
      jobId,
      queueAttempt,
      queueMaxAttempts,
      result,
    });

    return result;
  } catch (error) {
    const failure = classifyStartupFailure(error);

    logger.error('[Studio Agent Startup] Job failed', {
      projectId,
      requestId,
      jobId,
      code: failure.code,
      error: failure.message,
      queueRetryable: failure.queueRetryable,
      ownerRetryable: failure.ownerRetryable,
      queueAttempt,
      queueMaxAttempts,
      queueWillRetry,
    });
    logStartupTrace('worker.failed', {
      projectId,
      requestId,
      jobId,
      queueAttempt,
      queueMaxAttempts,
      queueWillRetry,
      code: failure.code,
      error: failure.message,
      queueRetryable: failure.queueRetryable,
      ownerRetryable: failure.ownerRetryable,
    });

    if (failure.queueRetryable && queueWillRetry) {
      throw error;
    }

    if (project) {
      const restoreAgentStatus =
        toOptionalString(payload?.restoreAgentStatus) || 'idle';

      try {
        const latestProject = await getProject(supabase, project.id);
        await persistTerminalStartupFailure({
          supabase,
          project: latestProject,
          currentStartupToken: toOptionalString(latestProject.agent_status_updated_at),
          restoreAgentStatus,
          preserveExistingResultOnFailure: hasStudioAgentSuccessfulStartupSnapshot(
            latestProject,
            await getProjectMessages(supabase, latestProject.id)
          ),
          requestId,
          jobId,
          failure,
        });
      } catch (statusError) {
        logger.error('[Studio Agent Startup] Failed to persist terminal failure', {
          projectId,
          requestId,
          jobId,
          statusError: normalizeErrorMessage(
            statusError,
            'Unknown startup failure persistence error'
          ),
        });
      }
    }

    return {
      success: false,
      code: failure.code,
      error: failure.ownerFacingMessage,
      retryable: failure.ownerRetryable,
    };
  }
}

export const __studioAgentStartServiceTest = {
  setDependencies(overrides = {}) {
    Object.assign(studioAgentStartDeps, overrides);
  },
  resolveInteropModuleExports,
  getRequiredModuleFunction,
  resetDependencies() {
    Object.assign(studioAgentStartDeps, {
      getSupabaseAdmin,
      analyzeStudioImage,
      buildCreativePackage,
      buildRestaurantContextSnapshot,
      buildStudioAgentMessage,
      createStudioTrendCacheAdapter,
      fetchTrendSignals,
      planConversation,
      rankCreativePlaybookStrategies,
    });
  },
};
