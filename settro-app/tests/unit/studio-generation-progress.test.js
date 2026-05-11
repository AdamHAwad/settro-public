import test from "node:test";
import assert from "node:assert/strict";

import {
  __studioGenerationProgressTest,
} from "../../web/src/lib/studio-generation-progress.js";

function makeGeneration({
  id = "gen-current",
  status = "processing",
  resolvedModelId = "bytedance/seedance-2.0/image-to-video",
  startedAt = "2026-04-06T12:00:00.000Z",
  createdAt = startedAt,
  generationStrategy = "kling_stitched_multishot",
  currentPhase = "generating_shot",
  currentShotIndex = 1,
  currentShotCount = 3,
} = {}) {
  return {
    id,
    status,
    resolved_model_id: resolvedModelId,
    started_at: startedAt,
    created_at: createdAt,
    storyboard_plan: {
      generation_strategy: generationStrategy,
      current_phase: currentPhase,
      current_shot_index: currentShotIndex,
      current_shot_count: currentShotCount,
      shots: Array.from({ length: currentShotCount }, (_, index) => ({
        shot_id: `shot_${index + 1}`,
        target_duration_seconds: 3,
      })),
    },
  };
}

function makeSample({
  id,
  createdAt,
  resolvedModelId = "bytedance/seedance-2.0/image-to-video",
  generationStrategy = "kling_stitched_multishot",
  shotCount = 3,
  startupDurationSeconds = 12,
  generatingSingleTaskDurations = [],
  generatingMultishotDurations = [],
  shotDurationsSeconds = [70],
  assemblingDurationsSeconds = [30],
  retryDurationsSeconds = [],
} = {}) {
  return {
    generationId: id,
    generationStrategy,
    resolvedModelId,
    shotCount,
    shotCountBucket: __studioGenerationProgressTest.getShotCountBucket(shotCount),
    createdAtMs: Date.parse(createdAt),
    startupDurationSeconds,
    generatingSingleTaskDurations,
    generatingMultishotDurations,
    shotDurationsSeconds,
    assemblingDurationsSeconds,
    retryDurationsSeconds,
  };
}

test("selectComparableCohort prefers same model and shot bucket inside the 7 day window", () => {
  const generation = makeGeneration({
    generationStrategy: "kling_stitched_multishot",
    resolvedModelId: "bytedance/seedance-2.0/image-to-video",
    currentShotCount: 3,
  });
  const samples = [
    makeSample({
      id: "same-model-same-bucket-recent",
      createdAt: "2026-04-05T12:00:00.000Z",
    }),
    makeSample({
      id: "same-model-different-bucket-recent",
      createdAt: "2026-04-05T13:00:00.000Z",
      shotCount: 1,
    }),
    makeSample({
      id: "same-strategy-different-model-recent",
      createdAt: "2026-04-05T14:00:00.000Z",
      resolvedModelId: "atlascloud/sedeo-1.0",
    }),
    makeSample({
      id: "same-model-same-bucket-older",
      createdAt: "2026-03-20T12:00:00.000Z",
    }),
  ];

  const cohort = __studioGenerationProgressTest.selectComparableCohort(
    generation,
    samples,
    new Date("2026-04-06T12:00:00.000Z")
  );

  assert.deepEqual(
    cohort.map((sample) => sample.generationId),
    ["same-model-same-bucket-recent"]
  );
});

test("selectComparableCohort reuses legacy Atlas Seedance timing history for the new strategy family", () => {
  const generation = makeGeneration({
    generationStrategy: "seedance_single_task",
    resolvedModelId: "bytedance/seedance-2.0:ver-seedance-1",
    currentPhase: "generating_single_task",
    currentShotCount: 3,
  });
  const samples = [
    makeSample({
      id: "legacy-atlas-seedance",
      createdAt: "2026-04-05T12:00:00.000Z",
      resolvedModelId: "atlascloud/sedeo-2.0",
      generationStrategy: "atlas_sedeo_single_task",
      generatingSingleTaskDurations: [120],
      shotDurationsSeconds: [],
      assemblingDurationsSeconds: [],
    }),
  ];

  const cohort = __studioGenerationProgressTest.selectComparableCohort(
    generation,
    samples,
    new Date("2026-04-06T12:00:00.000Z")
  );

  assert.deepEqual(
    cohort.map((sample) => sample.generationId),
    ["legacy-atlas-seedance"]
  );
});

test("buildHistoricalTimingSample extracts startup, shot, and assembling durations from phase events", () => {
  const generation = {
    id: "gen-historical",
    status: "succeeded",
    resolved_model_id: "bytedance/seedance-2.0/image-to-video",
    created_at: "2026-04-05T12:00:00.000Z",
    storyboard_plan: {
      generation_strategy: "kling_stitched_multishot",
      current_phase: "complete",
      current_shot_index: 3,
      current_shot_count: 3,
      shots: [
        { shot_id: "shot_1", target_duration_seconds: 3 },
        { shot_id: "shot_2", target_duration_seconds: 3 },
        { shot_id: "shot_3", target_duration_seconds: 3 },
      ],
    },
  };
  const events = [
    { generation_id: "gen-historical", phase: "preparing_start_frame", event_type: "phase_entered", created_at: "2026-04-05T12:00:00.000Z" },
    { generation_id: "gen-historical", phase: "preparing_start_frame", event_type: "phase_completed", created_at: "2026-04-05T12:00:15.000Z" },
    { generation_id: "gen-historical", phase: "generating_shot", shot_index: 1, event_type: "phase_entered", created_at: "2026-04-05T12:00:15.000Z" },
    { generation_id: "gen-historical", phase: "generating_shot", shot_index: 1, event_type: "shot_completed", created_at: "2026-04-05T12:01:15.000Z" },
    { generation_id: "gen-historical", phase: "generating_shot", shot_index: 1, event_type: "phase_completed", created_at: "2026-04-05T12:01:15.000Z" },
    { generation_id: "gen-historical", phase: "generating_shot", shot_index: 2, event_type: "phase_entered", created_at: "2026-04-05T12:01:15.000Z" },
    { generation_id: "gen-historical", phase: "generating_shot", shot_index: 2, event_type: "shot_completed", created_at: "2026-04-05T12:02:25.000Z" },
    { generation_id: "gen-historical", phase: "generating_shot", shot_index: 2, event_type: "phase_completed", created_at: "2026-04-05T12:02:25.000Z" },
    { generation_id: "gen-historical", phase: "assembling", shot_index: 3, event_type: "phase_entered", created_at: "2026-04-05T12:02:25.000Z" },
    { generation_id: "gen-historical", phase: "assembling", shot_index: 3, event_type: "phase_completed", created_at: "2026-04-05T12:02:50.000Z" },
  ];

  const sample = __studioGenerationProgressTest.buildHistoricalTimingSample(
    generation,
    events
  );

  assert.equal(sample.startupDurationSeconds, 15);
  assert.deepEqual(sample.shotDurationsSeconds, [60, 70]);
  assert.deepEqual(sample.assemblingDurationsSeconds, [25]);
});

test("estimateStudioGenerationProgress includes pre-start-frame time in the overall ETA", () => {
  const now = new Date("2026-04-06T12:00:05.000Z");
  const generation = makeGeneration({
    generationStrategy: "atlas_sedeo_single_task",
    currentPhase: "preparing_start_frame",
    currentShotIndex: 0,
    currentShotCount: 1,
  });
  const comparableSamples = Array.from({ length: 5 }, (_, index) =>
    makeSample({
      id: `prep-${index}`,
      createdAt: `2026-04-05T1${index}:00:00.000Z`,
      generationStrategy: "atlas_sedeo_single_task",
      startupDurationSeconds: 15,
      generatingSingleTaskDurations: [60],
      shotDurationsSeconds: [],
      assemblingDurationsSeconds: [],
    })
  );
  const currentEvents = [
    { generation_id: "gen-current", phase: "preparing_start_frame", event_type: "phase_entered", created_at: "2026-04-06T12:00:00.000Z" },
  ];

  const progress = __studioGenerationProgressTest.estimateStudioGenerationProgress({
    generation,
    currentEvents,
    comparableSamples,
    now,
  });

  assert.equal(progress.sample_count, 5);
  assert.equal(progress.confidence, "low");
  assert.equal(progress.seconds_remaining, 70);
  assert.equal(progress.percent, 7);
  assert.equal(progress.source, "historical_phase_model");
});

test("estimateStudioGenerationProgress uses shot medians plus assembling median for generating_shot", () => {
  const now = new Date("2026-04-06T12:00:20.000Z");
  const generation = makeGeneration({
    currentPhase: "generating_shot",
    currentShotIndex: 1,
    currentShotCount: 3,
  });
  const comparableSamples = [
    makeSample({ id: "a", createdAt: "2026-04-05T12:00:00.000Z", shotDurationsSeconds: [50], assemblingDurationsSeconds: [10] }),
    makeSample({ id: "b", createdAt: "2026-04-05T13:00:00.000Z", shotDurationsSeconds: [60], assemblingDurationsSeconds: [20] }),
    makeSample({ id: "c", createdAt: "2026-04-05T14:00:00.000Z", shotDurationsSeconds: [70], assemblingDurationsSeconds: [30] }),
    makeSample({ id: "d", createdAt: "2026-04-05T15:00:00.000Z", shotDurationsSeconds: [80], assemblingDurationsSeconds: [40] }),
    makeSample({ id: "e", createdAt: "2026-04-05T16:00:00.000Z", shotDurationsSeconds: [90], assemblingDurationsSeconds: [50] }),
  ];
  const currentEvents = [
    { generation_id: "gen-current", phase: "generating_shot", shot_index: 1, event_type: "phase_entered", created_at: "2026-04-06T12:00:00.000Z" },
  ];

  const progress = __studioGenerationProgressTest.estimateStudioGenerationProgress({
    generation,
    currentEvents,
    comparableSamples,
    now,
  });

  assert.equal(progress.sample_count, 5);
  assert.equal(progress.confidence, "low");
  assert.equal(progress.seconds_remaining, 220);
  assert.equal(progress.percent, 8);
  assert.equal(progress.source, "historical_phase_model");
});

test("estimateStudioGenerationProgress returns null below the minimum sample threshold", () => {
  const progress = __studioGenerationProgressTest.estimateStudioGenerationProgress({
    generation: makeGeneration(),
    currentEvents: [],
    comparableSamples: [
      makeSample({ id: "a", createdAt: "2026-04-05T12:00:00.000Z" }),
      makeSample({ id: "b", createdAt: "2026-04-05T13:00:00.000Z" }),
      makeSample({ id: "c", createdAt: "2026-04-05T14:00:00.000Z" }),
      makeSample({ id: "d", createdAt: "2026-04-05T15:00:00.000Z" }),
    ],
    now: new Date("2026-04-06T12:00:00.000Z"),
  });

  assert.equal(progress, null);
});

test("estimateStudioGenerationProgress never reports one hundred percent for active generations", () => {
  const generation = makeGeneration({
    generationStrategy: "atlas_sedeo_single_task",
    currentPhase: "generating_single_task",
    startedAt: "2026-04-06T12:00:00.000Z",
  });
  const comparableSamples = Array.from({ length: 5 }, (_, index) =>
    makeSample({
      id: `single-${index}`,
      createdAt: `2026-04-05T1${index}:00:00.000Z`,
      generationStrategy: "atlas_sedeo_single_task",
      generatingSingleTaskDurations: [10],
      shotDurationsSeconds: [],
      assemblingDurationsSeconds: [],
    })
  );
  const currentEvents = [
    { generation_id: "gen-current", phase: "generating_single_task", event_type: "phase_entered", created_at: "2026-04-06T12:00:00.000Z" },
  ];

  const progress = __studioGenerationProgressTest.estimateStudioGenerationProgress({
    generation,
    currentEvents,
    comparableSamples,
    now: new Date("2026-04-06T12:01:00.000Z"),
  });

  assert.equal(progress.percent, 99);
  assert.equal(progress.fraction, 0.99);
});

test("estimateStudioGenerationProgress returns null for terminal generations", () => {
  const progress = __studioGenerationProgressTest.estimateStudioGenerationProgress({
    generation: makeGeneration({
      status: "succeeded",
      currentPhase: "complete",
    }),
    comparableSamples: Array.from({ length: 5 }, (_, index) =>
      makeSample({
        id: `done-${index}`,
        createdAt: "2026-04-05T12:00:00.000Z",
      })
    ),
    now: new Date("2026-04-06T12:00:00.000Z"),
  });

  assert.equal(progress, null);
});
