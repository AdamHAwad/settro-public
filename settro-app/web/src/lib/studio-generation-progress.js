const ACTIVE_GENERATION_STATUSES = new Set(["submitted", "processing"]);
const ACTIVE_GENERATION_PHASES = new Set([
  "preparing_start_frame",
  "submitted",
  "processing",
  "generating_single_task",
  "generating_multishot",
  "generating_shot",
  "assembling",
  "retrying_text_artifacts",
]);
const SINGLE_TASK_PHASES = new Set([
  "generating_single_task",
  "generating_multishot",
]);
const MINIMUM_SAMPLE_COUNT = 5;
const COHORT_WINDOWS = [
  { days: 7, requireSameModel: true, requireSameShotBucket: true },
  { days: 30, requireSameModel: true, requireSameShotBucket: false },
  { days: 30, requireSameModel: false, requireSameShotBucket: false },
];
const SEEDANCE_SINGLE_TASK_STRATEGIES = new Set([
  "seedance_single_task",
  "seedance_agent_package",
  "atlas_sedeo_single_task",
  "atlas_sedeo_agent_package",
]);

function coerceObject(value) {
  if (!value) return null;
  if (typeof value === "object") {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }

  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function normalizePhase(value) {
  return normalizeText(value).toLowerCase();
}

function normalizeGenerationStrategyFamily(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (SEEDANCE_SINGLE_TASK_STRATEGIES.has(normalized)) {
    return "seedance_single_task";
  }
  return normalized;
}

function getComparableStrategyValues(strategyFamily) {
  if (strategyFamily === "seedance_single_task") {
    return [
      "seedance_single_task",
      "seedance_agent_package",
      "atlas_sedeo_single_task",
      "atlas_sedeo_agent_package",
    ];
  }
  return [strategyFamily];
}

function parseTimestampMs(value) {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function parsePositiveInteger(value) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function clamp(value, lower, upper) {
  return Math.min(upper, Math.max(lower, value));
}

function secondsBetween(startMs, endMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }

  return Number(((endMs - startMs) / 1000).toFixed(3));
}

function median(values) {
  const numeric = values
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
    .sort((left, right) => left - right);

  if (numeric.length === 0) {
    return null;
  }

  const middleIndex = Math.floor(numeric.length / 2);
  if (numeric.length % 2 === 1) {
    return numeric[middleIndex];
  }

  return Number(((numeric[middleIndex - 1] + numeric[middleIndex]) / 2).toFixed(3));
}

function normalizeGenerationPlan(generation) {
  const storyboardPlan = coerceObject(generation?.storyboard_plan);
  if (!storyboardPlan || typeof storyboardPlan !== "object") {
    return null;
  }

  const shots = Array.isArray(storyboardPlan.shots) ? storyboardPlan.shots : [];
  const currentShotCount =
    parsePositiveInteger(storyboardPlan.current_shot_count) ||
    parsePositiveInteger(storyboardPlan.currentShotCount) ||
    null;
  const shotCount = shots.length > 0 ? shots.length : currentShotCount;

  return {
    generationStrategy:
      normalizeText(storyboardPlan.generation_strategy || storyboardPlan.generationStrategy) ||
      null,
    generationStrategyFamily: normalizeGenerationStrategyFamily(
      storyboardPlan.generation_strategy || storyboardPlan.generationStrategy
    ) || null,
    currentPhase: normalizePhase(
      storyboardPlan.current_phase || storyboardPlan.currentPhase
    ),
    currentShotIndex:
      parsePositiveInteger(
        storyboardPlan.current_shot_index || storyboardPlan.currentShotIndex
      ) || null,
    shotCount,
  };
}

function getShotCountBucket(shotCount) {
  const normalizedShotCount = parsePositiveInteger(shotCount) || 1;
  if (normalizedShotCount <= 1) return "1";
  if (normalizedShotCount <= 3) return "2_3";
  return "4_plus";
}

function normalizePhaseEvent(row) {
  return {
    generationId: normalizeText(row?.generation_id || row?.generationId),
    phase: normalizePhase(row?.phase),
    shotIndex:
      parsePositiveInteger(row?.shot_index || row?.shotIndex) || null,
    shotCount:
      parsePositiveInteger(row?.shot_count || row?.shotCount) || null,
    eventType: normalizePhase(row?.event_type || row?.eventType),
    createdAtMs: parseTimestampMs(row?.created_at || row?.createdAt),
    metadata: coerceObject(row?.metadata) || {},
  };
}

function groupEventsByGeneration(events) {
  const grouped = new Map();

  for (const event of events) {
    const normalized = normalizePhaseEvent(event);
    if (!normalized.generationId || !normalized.createdAtMs) {
      continue;
    }

    const current = grouped.get(normalized.generationId) || [];
    current.push(normalized);
    grouped.set(normalized.generationId, current);
  }

  for (const current of grouped.values()) {
    current.sort((left, right) => left.createdAtMs - right.createdAtMs);
  }

  return grouped;
}

function collectPhaseDurations(events, phase) {
  const normalizedPhase = normalizePhase(phase);
  const durations = [];
  let openStartedAt = null;

  for (const event of events) {
    if (event.phase !== normalizedPhase) {
      continue;
    }

    if (event.eventType === "phase_entered") {
      openStartedAt = event.createdAtMs;
      continue;
    }

    if (event.eventType !== "phase_completed") {
      continue;
    }

    const durationSeconds = secondsBetween(openStartedAt, event.createdAtMs);
    if (durationSeconds != null) {
      durations.push(durationSeconds);
    }
    openStartedAt = null;
  }

  return durations;
}

function collectShotDurations(events) {
  const durations = [];
  const openByShotIndex = new Map();

  for (const event of events) {
    if (event.phase !== "generating_shot") {
      continue;
    }

    const shotIndex = event.shotIndex || 1;

    if (event.eventType === "phase_entered") {
      openByShotIndex.set(shotIndex, event.createdAtMs);
      continue;
    }

    if (event.eventType !== "shot_completed") {
      continue;
    }

    const durationSeconds = secondsBetween(
      openByShotIndex.get(shotIndex),
      event.createdAtMs
    );
    if (durationSeconds != null) {
      durations.push(durationSeconds);
    }
    openByShotIndex.delete(shotIndex);
  }

  return durations;
}

function getStartupDurationSeconds(events) {
  const preparingEnteredAt = events.find(
    (event) =>
      event.phase === "preparing_start_frame" && event.eventType === "phase_entered"
  )?.createdAtMs;
  const preparingCompletedAt = events.find(
    (event) =>
      event.phase === "preparing_start_frame" && event.eventType === "phase_completed"
  )?.createdAtMs;
  const preparingDurationSeconds = secondsBetween(
    preparingEnteredAt,
    preparingCompletedAt
  );

  if (preparingDurationSeconds != null) {
    return preparingDurationSeconds;
  }

  const submittedEnteredAt = events.find(
    (event) => event.phase === "submitted" && event.eventType === "phase_entered"
  )?.createdAtMs;
  const submittedCompletedAt = events.find(
    (event) => event.phase === "submitted" && event.eventType === "phase_completed"
  )?.createdAtMs;

  return secondsBetween(submittedEnteredAt, submittedCompletedAt);
}

function buildHistoricalTimingSample(generation, events = []) {
  const plan = normalizeGenerationPlan(generation);
  if (!plan?.generationStrategy) {
    return null;
  }

  if (normalizePhase(generation?.status) !== "succeeded") {
    return null;
  }

  const createdAtMs = parseTimestampMs(generation?.created_at || generation?.createdAt);
  if (!createdAtMs) {
    return null;
  }
  const normalizedEvents = events.map(normalizePhaseEvent).filter(
    (event) => event.generationId === normalizeText(generation?.id) && event.createdAtMs
  );

  return {
    generationId: normalizeText(generation?.id),
    generationStrategy: plan.generationStrategy,
    generationStrategyFamily: plan.generationStrategyFamily,
    resolvedModelId: normalizeText(
      generation?.resolved_model_id || generation?.resolvedModelId
    ),
    shotCount: plan.shotCount || 1,
    shotCountBucket: getShotCountBucket(plan.shotCount),
    createdAtMs,
    startupDurationSeconds: getStartupDurationSeconds(normalizedEvents),
    generatingSingleTaskDurations: collectPhaseDurations(
      normalizedEvents,
      "generating_single_task"
    ),
    generatingMultishotDurations: collectPhaseDurations(
      normalizedEvents,
      "generating_multishot"
    ),
    shotDurationsSeconds: collectShotDurations(normalizedEvents),
    assemblingDurationsSeconds: collectPhaseDurations(normalizedEvents, "assembling"),
    retryDurationsSeconds: collectPhaseDurations(
      normalizedEvents,
      "retrying_text_artifacts"
    ),
  };
}

function selectComparableCohort(generation, historicalSamples, now = new Date()) {
  const plan = normalizeGenerationPlan(generation);
  if (!plan?.generationStrategyFamily) {
    return [];
  }

  const nowMs = now instanceof Date ? now.getTime() : parseTimestampMs(now);
  const currentShotBucket = getShotCountBucket(plan.shotCount);
  const resolvedModelId = normalizeText(
    generation?.resolved_model_id || generation?.resolvedModelId
  );

  for (const window of COHORT_WINDOWS) {
    const cutoffMs = nowMs - (window.days * 24 * 60 * 60 * 1000);
    const matchingSamples = historicalSamples.filter((sample) => {
      const sampleStrategyFamily = normalizeGenerationStrategyFamily(
        sample?.generationStrategyFamily || sample?.generationStrategy
      );
      if (!sample || sampleStrategyFamily !== plan.generationStrategyFamily) {
        return false;
      }

      if (sample.createdAtMs < cutoffMs) {
        return false;
      }

      if (window.requireSameModel && sample.resolvedModelId !== resolvedModelId) {
        return false;
      }

      if (
        window.requireSameShotBucket &&
        sample.shotCountBucket !== currentShotBucket
      ) {
        return false;
      }

      return true;
    });

    if (matchingSamples.length > 0) {
      return matchingSamples;
    }
  }

  return [];
}

function buildCohortStats(samples) {
  return {
    startupMedianSeconds: median(
      samples.map((sample) => sample.startupDurationSeconds)
    ),
    generatingSingleTaskMedianSeconds: median(
      samples.flatMap((sample) => sample.generatingSingleTaskDurations || [])
    ),
    generatingMultishotMedianSeconds: median(
      samples.flatMap((sample) => sample.generatingMultishotDurations || [])
    ),
    shotMedianSeconds: median(
      samples.flatMap((sample) => sample.shotDurationsSeconds || [])
    ),
    assemblingMedianSeconds: median(
      samples.flatMap((sample) => sample.assemblingDurationsSeconds || [])
    ),
    retryMedianSeconds: median(
      samples.flatMap((sample) => sample.retryDurationsSeconds || [])
    ),
  };
}

function resolveConfidence(sampleCount) {
  if (sampleCount >= 30) return "high";
  if (sampleCount >= 10) return "medium";
  if (sampleCount >= MINIMUM_SAMPLE_COUNT) return "low";
  return null;
}

function getPhaseEnteredAtMs(events, phase, shotIndex = null) {
  const normalizedPhase = normalizePhase(phase);

  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.phase !== normalizedPhase || event.eventType !== "phase_entered") {
      continue;
    }

    if (shotIndex != null && (event.shotIndex || null) !== shotIndex) {
      continue;
    }

    return event.createdAtMs;
  }

  return null;
}

function getRemainingSecondsForGeneration({
  generation,
  currentEvents,
  cohortStats,
  nowMs,
}) {
  const plan = normalizeGenerationPlan(generation);
  if (!plan?.generationStrategyFamily || !ACTIVE_GENERATION_PHASES.has(plan.currentPhase)) {
    return null;
  }

  const startedAtMs =
    parseTimestampMs(generation?.started_at || generation?.startedAt) ||
    parseTimestampMs(generation?.created_at || generation?.createdAt) ||
    nowMs;
  const elapsedSeconds = secondsBetween(startedAtMs, nowMs) || 0;
  const currentShotCount = parsePositiveInteger(plan.shotCount) || 1;
  const currentShotIndex = clamp(
    parsePositiveInteger(plan.currentShotIndex) || 1,
    1,
    currentShotCount
  );

  if (
    plan.currentPhase === "preparing_start_frame" ||
    plan.currentPhase === "submitted" ||
    plan.currentPhase === "processing"
  ) {
    const startupMedianSeconds = cohortStats.startupMedianSeconds;
    if (!Number.isFinite(startupMedianSeconds)) {
      return null;
    }

    const startupRemainingSeconds = Math.max(0, startupMedianSeconds - elapsedSeconds);

    if (
      plan.generationStrategyFamily === "seedance_single_task" ||
      plan.generationStrategy === "kling_native_multishot"
    ) {
      const providerMedianSeconds =
        plan.generationStrategy === "kling_native_multishot"
          ? cohortStats.generatingMultishotMedianSeconds
          : cohortStats.generatingSingleTaskMedianSeconds;
      if (!Number.isFinite(providerMedianSeconds)) {
        return null;
      }
      return startupRemainingSeconds + providerMedianSeconds;
    }

    if (!Number.isFinite(cohortStats.shotMedianSeconds)) {
      return null;
    }

    return (
      startupRemainingSeconds +
      (cohortStats.shotMedianSeconds * currentShotCount) +
      Math.max(0, cohortStats.assemblingMedianSeconds || 0)
    );
  }

  if (plan.currentPhase === "generating_single_task") {
    const phaseStartedAtMs =
      getPhaseEnteredAtMs(currentEvents, "generating_single_task") || startedAtMs;
    const phaseElapsedSeconds = secondsBetween(phaseStartedAtMs, nowMs) || 0;
    if (!Number.isFinite(cohortStats.generatingSingleTaskMedianSeconds)) {
      return null;
    }
    return Math.max(
      0,
      cohortStats.generatingSingleTaskMedianSeconds - phaseElapsedSeconds
    );
  }

  if (plan.currentPhase === "generating_multishot") {
    const phaseStartedAtMs =
      getPhaseEnteredAtMs(currentEvents, "generating_multishot") || startedAtMs;
    const phaseElapsedSeconds = secondsBetween(phaseStartedAtMs, nowMs) || 0;
    if (!Number.isFinite(cohortStats.generatingMultishotMedianSeconds)) {
      return null;
    }
    return Math.max(
      0,
      cohortStats.generatingMultishotMedianSeconds - phaseElapsedSeconds
    );
  }

  if (plan.currentPhase === "generating_shot") {
    const phaseStartedAtMs =
      getPhaseEnteredAtMs(currentEvents, "generating_shot", currentShotIndex) ||
      startedAtMs;
    const phaseElapsedSeconds = secondsBetween(phaseStartedAtMs, nowMs) || 0;
    if (!Number.isFinite(cohortStats.shotMedianSeconds)) {
      return null;
    }

    const currentShotRemainingSeconds = Math.max(
      0,
      cohortStats.shotMedianSeconds - phaseElapsedSeconds
    );
    const shotsRemainingAfterCurrent = Math.max(
      0,
      currentShotCount - currentShotIndex
    );

    return (
      currentShotRemainingSeconds +
      (shotsRemainingAfterCurrent * cohortStats.shotMedianSeconds) +
      Math.max(0, cohortStats.assemblingMedianSeconds || 0)
    );
  }

  if (plan.currentPhase === "assembling") {
    const phaseStartedAtMs =
      getPhaseEnteredAtMs(currentEvents, "assembling") || startedAtMs;
    const phaseElapsedSeconds = secondsBetween(phaseStartedAtMs, nowMs) || 0;
    if (!Number.isFinite(cohortStats.assemblingMedianSeconds)) {
      return null;
    }
    return Math.max(0, cohortStats.assemblingMedianSeconds - phaseElapsedSeconds);
  }

  if (plan.currentPhase === "retrying_text_artifacts") {
    const phaseStartedAtMs =
      getPhaseEnteredAtMs(currentEvents, "retrying_text_artifacts") || startedAtMs;
    const phaseElapsedSeconds = secondsBetween(phaseStartedAtMs, nowMs) || 0;
    if (!Number.isFinite(cohortStats.retryMedianSeconds)) {
      return null;
    }
    return Math.max(0, cohortStats.retryMedianSeconds - phaseElapsedSeconds);
  }

  return null;
}

export function estimateStudioGenerationProgress({
  generation,
  currentEvents = [],
  comparableSamples = [],
  now = new Date(),
}) {
  const plan = normalizeGenerationPlan(generation);
  const status = normalizePhase(generation?.status);
  if (
    !plan?.generationStrategy ||
    !ACTIVE_GENERATION_STATUSES.has(status) ||
    !ACTIVE_GENERATION_PHASES.has(plan.currentPhase)
  ) {
    return null;
  }

  const cohort = selectComparableCohort(generation, comparableSamples, now);
  const confidence = resolveConfidence(cohort.length);
  if (!confidence) {
    return null;
  }

  const cohortStats = buildCohortStats(cohort);
  const nowMs = now instanceof Date ? now.getTime() : parseTimestampMs(now);
  const normalizedCurrentEvents = currentEvents.map(normalizePhaseEvent).filter(
    (event) => event.generationId === normalizeText(generation?.id) && event.createdAtMs
  );
  const startedAtMs =
    parseTimestampMs(generation?.started_at || generation?.startedAt) ||
    parseTimestampMs(generation?.created_at || generation?.createdAt);
  if (!startedAtMs || !nowMs) {
    return null;
  }

  const elapsedSeconds = secondsBetween(startedAtMs, nowMs) || 0;
  const secondsRemaining = getRemainingSecondsForGeneration({
    generation,
    currentEvents: normalizedCurrentEvents,
    cohortStats,
    nowMs,
  });

  if (!Number.isFinite(secondsRemaining)) {
    return null;
  }

  const normalizedRemainingSeconds = Math.max(0, secondsRemaining);
  const expectedTotalSeconds = elapsedSeconds + normalizedRemainingSeconds;
  if (!(expectedTotalSeconds > 0)) {
    return null;
  }

  const fraction = clamp(elapsedSeconds / expectedTotalSeconds, 0, 0.99);

  return {
    fraction: Number(fraction.toFixed(4)),
    percent: Math.min(99, Math.round(fraction * 100)),
    seconds_remaining: Math.round(normalizedRemainingSeconds),
    estimated_completion_at: new Date(
      nowMs + (normalizedRemainingSeconds * 1000)
    ).toISOString(),
    source: "historical_phase_model",
    confidence,
    sample_count: cohort.length,
    calculated_at: new Date(nowMs).toISOString(),
  };
}

async function loadHistoricalGenerationsForStrategy(admin, generation, now) {
  const plan = normalizeGenerationPlan(generation);
  if (!plan?.generationStrategyFamily) {
    return [];
  }

  const nowMs = now instanceof Date ? now.getTime() : parseTimestampMs(now);
  const cutoffIso = new Date(nowMs - (30 * 24 * 60 * 60 * 1000)).toISOString();

  const strategyValues = getComparableStrategyValues(plan.generationStrategyFamily);
  let query = admin
    .from("social_video_generations")
    .select(
      "id, status, resolved_model_id, storyboard_plan, started_at, completed_at, created_at"
    )
    .eq("status", "succeeded")
    .gte("created_at", cutoffIso)
    .order("created_at", { ascending: false });

  query = strategyValues.length === 1
    ? query.filter("storyboard_plan->>generation_strategy", "eq", strategyValues[0])
    : query.in("storyboard_plan->>generation_strategy", strategyValues);

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to load comparable generation history: ${error.message}`);
  }

  return (data || []).filter(
    (row) => normalizeText(row?.id) && normalizeText(row?.id) !== normalizeText(generation?.id)
  );
}

async function loadPhaseEvents(admin, generationIds) {
  const ids = [...new Set(generationIds.map((value) => normalizeText(value)).filter(Boolean))];
  if (ids.length === 0) {
    return [];
  }

  const { data, error } = await admin
    .from("social_video_generation_phase_events")
    .select(
      "generation_id, phase, shot_index, shot_count, event_type, created_at, metadata"
    )
    .in("generation_id", ids)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to load generation phase events: ${error.message}`);
  }

  return data || [];
}

export async function loadStudioGenerationProgressByGenerationId(
  generations,
  options = {}
) {
  const activeGenerations = (Array.isArray(generations) ? generations : []).filter(
    (generation) =>
      generation &&
      normalizeText(generation.id) &&
      ACTIVE_GENERATION_STATUSES.has(normalizePhase(generation.status)) &&
      ACTIVE_GENERATION_PHASES.has(normalizeGenerationPlan(generation)?.currentPhase)
  );
  const progressByGenerationId = new Map();

  if (activeGenerations.length === 0) {
    return progressByGenerationId;
  }

  const admin = options.admin || (await import("@/lib/supabase/admin")).createAdminClient();
  const now = options.now || new Date();
  const currentEventRows = await loadPhaseEvents(
    admin,
    activeGenerations.map((generation) => generation.id)
  );
  const currentEventsByGeneration = groupEventsByGeneration(currentEventRows);

  await Promise.all(
    activeGenerations.map(async (generation) => {
      const historicalRows = await loadHistoricalGenerationsForStrategy(
        admin,
        generation,
        now
      );
      const historicalEventRows = await loadPhaseEvents(
        admin,
        historicalRows.map((row) => row.id)
      );
      const historicalEventsByGeneration = groupEventsByGeneration(historicalEventRows);
      const historicalSamples = historicalRows
        .map((row) =>
          buildHistoricalTimingSample(
            row,
            historicalEventsByGeneration.get(normalizeText(row.id)) || []
          )
        )
        .filter(Boolean);

      progressByGenerationId.set(
        generation.id,
        estimateStudioGenerationProgress({
          generation,
          currentEvents: currentEventsByGeneration.get(generation.id) || [],
          comparableSamples: historicalSamples,
          now,
        })
      );
    })
  );

  return progressByGenerationId;
}

export const __studioGenerationProgressTest = {
  buildHistoricalTimingSample,
  buildCohortStats,
  estimateStudioGenerationProgress,
  getShotCountBucket,
  normalizeGenerationPlan,
  normalizePhaseEvent,
  resolveConfidence,
  selectComparableCohort,
};
