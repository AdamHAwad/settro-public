import test, { afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

import { __studioServiceTest } from '../../src/services/studio-service.js';

let originalEnv;
let originalFetch;
let originalDateNow;

beforeEach(() => {
  originalEnv = { ...process.env };
  originalFetch = global.fetch;
  originalDateNow = Date.now;
  process.env.STUDIO_REPLICATE_API_TOKEN = 'r8_test';
  process.env.STUDIO_REPLICATE_SEEDANCE_VERSION = 'ver-seedance-1';
  process.env.STUDIO_REPLICATE_HEDGE_AFTER_MS = '150000';
  process.env.STUDIO_REPLICATE_WAIT_SECONDS = '10';
  process.env.STUDIO_REPLICATE_CANCEL_AFTER = '5m';
  process.env.STUDIO_REPLICATE_CREATE_RETRIES = '1';
  process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY = 'false';
  process.env.ATLASCLOUD_AUTH_TOKEN = 'atlas-token';
  process.env.STUDIO_PROVIDER_POLL_INTERVAL_MS = '1';
});

afterEach(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
  Date.now = originalDateNow;
});

function createPollingSupabase() {
  const generationUpdates = [];
  const projectUpdates = [];
  const storageUploads = [];
  const phaseEvents = [];

  return {
    generationUpdates,
    projectUpdates,
    storageUploads,
    phaseEvents,
    from(table) {
      return {
        insert(payload) {
          if (table === 'social_video_generation_phase_events') {
            phaseEvents.push(...(Array.isArray(payload) ? payload : [payload]));
            return Promise.resolve({ error: null });
          }

          return {
            select() {
              return {
                async single() {
                  return { data: payload, error: null };
                },
              };
            },
          };
        },
        update(updates) {
          return {
            eq(column, value) {
              if (table === 'social_video_generations' && column === 'id') {
                generationUpdates.push({ id: value, updates });
              }
              if (table === 'social_video_projects' && column === 'id') {
                projectUpdates.push({ id: value, updates });
              }
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
    storage: {
      from(bucket) {
        return {
          createSignedUrl(path) {
            return Promise.resolve({
              data: {
                signedUrl: `https://signed.example/${path}`,
              },
              error: null,
            });
          },
          upload(path, buffer, options = {}) {
            storageUploads.push({
              bucket,
              path,
              buffer: buffer.toString(),
              options,
            });
            return Promise.resolve({ error: null });
          },
        };
      },
    },
  };
}

function createPollingHelpers() {
  const uploads = [];

  return {
    uploads,
    helpers: {
      fetchVideoBufferFn: async (url) => Buffer.from(`video:${url}`),
      normalizeVideoBufferToVerticalFn: async (buffer) => buffer,
      trimVideoBufferFn: async (buffer) => buffer,
      probeVideoBufferFn: async () => ({
        width: 1080,
        height: 1920,
        hasAudio: true,
      }),
      detectTextArtifactsInVideoBufferFn: async () => ({
        detected: false,
        samples: [],
        qaSkipped: false,
      }),
      stitchVideoSegmentsFn: async ({ segments }) => Buffer.from(`stitched:${segments.length}`),
      uploadOutputVideoFn: async (_supabase, outputPath, buffer) => {
        uploads.push({ outputPath, buffer: buffer.toString() });
      },
    },
  };
}

function createSingleTaskGeneration(overrides = {}) {
  const storyboardPlanOverrides = overrides.storyboard_plan || {};
  const generation = {
    id: 'generation-seedance',
    provider: 'replicate_seedance',
    external_task_id: 'replicate-task-1',
    resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
    model_alias: 'seedance_latest',
    started_at: new Date().toISOString(),
    storyboard_plan: {
      generation_strategy: 'seedance_single_task',
      total_duration_seconds: 9,
      prepared_input_path: 'restaurant-1/project-seedance/start-frame-input.jpg',
      single_task_submission: {
        prompt: 'Replicate storyboard prompt',
        duration_seconds: 9,
        aspect_ratio: '9:16',
        resolution: '720p',
        generate_audio: true,
      },
      shots: [
        { shot_id: 'shot_1', target_duration_seconds: 3 },
        { shot_id: 'shot_2', target_duration_seconds: 3 },
        { shot_id: 'shot_3', target_duration_seconds: 3 },
      ],
      ...storyboardPlanOverrides,
    },
    provider_task_ids: overrides.provider_task_ids || [
      {
        provider: 'replicate_seedance',
        attempt_kind: 'primary',
        attempt_index: 1,
        external_task_id: 'replicate-task-1',
        resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
        status: 'processing',
        submitted_at: new Date().toISOString(),
      },
    ],
  };

  return {
    ...generation,
    ...overrides,
    storyboard_plan: generation.storyboard_plan,
    provider_task_ids: overrides.provider_task_ids || generation.provider_task_ids,
  };
}

test('pollAndFinalizeGeneration still finalizes legacy KIE native multi-shot rows', async () => {
  const supabase = createPollingSupabase();
  const { uploads, helpers } = createPollingHelpers();
  const providerCalls = [];
  const provider = {
    waitForResult: async (externalTaskId) => {
      providerCalls.push(externalTaskId);
      return {
        state: 'succeeded',
        resultUrl: `https://example.com/${externalTaskId}.mp4`,
      };
    },
  };

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-1',
      restaurant_id: 'restaurant-1',
    },
    generation: {
      id: 'generation-1',
      provider: 'kie',
      external_task_id: 'kie-task-1',
      resolved_model_id: 'kling-3.0/video',
      started_at: new Date().toISOString(),
      storyboard_plan: {
        generation_strategy: 'kling_native_multishot',
        total_duration_seconds: 9,
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3 },
          { shot_id: 'shot_2', target_duration_seconds: 3 },
          { shot_id: 'shot_3', target_duration_seconds: 3 },
        ],
      },
      provider_task_ids: [],
    },
    provider,
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.deepEqual(providerCalls, ['kie-task-1']);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].outputPath, 'restaurant-1/project-1/source-generation-1.mp4');
  assert.equal(
    supabase.projectUpdates.some((entry) => entry.updates.status === 'ready'),
    true
  );
  assert.equal(
    supabase.phaseEvents.some((event) => event.event_type === 'generation_completed'),
    true
  );
  assert.equal(
    supabase.phaseEvents.some((event) => event.event_type === 'phase_completed' && event.phase === 'generating_multishot'),
    true
  );
});

test('pollAndFinalizeGeneration uploads the final video through the default studio output helper', async () => {
  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const { uploadOutputVideoFn: _unusedUploadHelper, ...helpersWithoutUpload } = helpers;
  const provider = {
    waitForResult: async () => ({
      state: 'succeeded',
      resultUrl: 'https://example.com/atlas-task.mp4',
    }),
  };

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-1b',
      restaurant_id: 'restaurant-1',
    },
    generation: {
      id: 'generation-1b',
      provider: 'atlas_sedeo',
      external_task_id: 'atlas-task-1',
      resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
      started_at: new Date().toISOString(),
      storyboard_plan: {
        generation_strategy: 'atlas_sedeo_single_task',
        total_duration_seconds: 9,
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3 },
          { shot_id: 'shot_2', target_duration_seconds: 3 },
          { shot_id: 'shot_3', target_duration_seconds: 3 },
        ],
      },
      provider_task_ids: [],
    },
    provider,
    helpers: helpersWithoutUpload,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.deepEqual(supabase.storageUploads, [{
    bucket: 'studio-outputs',
    path: 'restaurant-1/project-1b/source-generation-1b.mp4',
    buffer: 'video:https://example.com/atlas-task.mp4',
    options: {
      contentType: 'video/mp4',
      upsert: true,
      cacheControl: '3600',
    },
  }]);
});

test('pollAndFinalizeGeneration still finalizes legacy stitched KIE rows', async () => {
  const supabase = createPollingSupabase();
  const { uploads, helpers } = createPollingHelpers();
  const providerCalls = [];
  const provider = {
    waitForResult: async (externalTaskId) => {
      providerCalls.push(externalTaskId);
      return {
        state: 'succeeded',
        resultUrl: `https://example.com/${externalTaskId}.mp4`,
      };
    },
  };

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-2',
      restaurant_id: 'restaurant-2',
    },
    generation: {
      id: 'generation-2',
      provider: 'kie',
      external_task_id: 'kie-shot-1',
      resolved_model_id: 'kling-2.6/image-to-video',
      started_at: new Date().toISOString(),
      storyboard_plan: {
        generation_strategy: 'kling_stitched_multishot',
        total_duration_seconds: 9,
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3, transition_to_next: { type: 'hard_cut', duration_ms: 0 } },
          { shot_id: 'shot_2', target_duration_seconds: 3, transition_to_next: { type: 'hard_cut', duration_ms: 0 } },
          { shot_id: 'shot_3', target_duration_seconds: 3, transition_to_next: null },
        ],
      },
      provider_task_ids: [
        { shot_id: 'shot_1', shot_index: 1, external_task_id: 'kie-shot-1', resolved_model_id: 'kling-2.6/image-to-video', status: 'submitted' },
        { shot_id: 'shot_2', shot_index: 2, external_task_id: 'kie-shot-2', resolved_model_id: 'kling-2.6/image-to-video', status: 'submitted' },
        { shot_id: 'shot_3', shot_index: 3, external_task_id: 'kie-shot-3', resolved_model_id: 'kling-2.6/image-to-video', status: 'submitted' },
      ],
    },
    provider,
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.deepEqual(providerCalls, ['kie-shot-1', 'kie-shot-2', 'kie-shot-3']);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].buffer, 'stitched:3');
  assert.equal(
    supabase.projectUpdates.some((entry) => entry.updates.status === 'ready'),
    true
  );
  assert.equal(
    supabase.phaseEvents.filter((event) => event.event_type === 'shot_completed').length,
    3
  );
  const firstShotCompletedEvent = supabase.phaseEvents.find(
    (event) => event.event_type === 'shot_completed'
  );
  assert.equal(firstShotCompletedEvent.generation_strategy, 'kling_stitched_multishot');
  assert.equal(firstShotCompletedEvent.resolved_model_id, 'kling-2.6/image-to-video');
  assert.equal(firstShotCompletedEvent.shot_index, 1);
  assert.equal(
    supabase.phaseEvents.some((event) => event.event_type === 'phase_entered' && event.phase === 'assembling'),
    true
  );
});

test('pollAndFinalizeGeneration records a terminal failure event when provider generation fails', async () => {
  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const provider = {
    waitForResult: async () => ({
      state: 'failed',
      error: new Error('Provider failed'),
    }),
  };

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-fail',
      restaurant_id: 'restaurant-1',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: {
      id: 'generation-fail',
      provider: 'atlas_sedeo',
      external_task_id: 'atlas-task-fail',
      resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
      started_at: new Date().toISOString(),
      storyboard_plan: {
        generation_strategy: 'atlas_sedeo_single_task',
        total_duration_seconds: 9,
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3 },
          { shot_id: 'shot_2', target_duration_seconds: 3 },
          { shot_id: 'shot_3', target_duration_seconds: 3 },
        ],
      },
      provider_task_ids: [],
    },
    provider,
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, false);
  assert.equal(
    supabase.phaseEvents.some((event) => event.event_type === 'generation_failed'),
    true
  );
});

test('pollAndFinalizeGeneration keeps Replicate idle when Atlas primary succeeds', async () => {
  process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY = 'true';

  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const fetchCalls = [];

  global.fetch = mock.fn(async (url) => {
    fetchCalls.push(String(url));

    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-primary-success') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-primary-success',
            status: 'completed',
            outputs: ['https://atlas.example/atlas-primary-success.mp4'],
          },
        }),
      };
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-atlas-primary-success',
      restaurant_id: 'restaurant-1',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: createSingleTaskGeneration({
      id: 'generation-atlas-primary-success',
      provider: 'atlas_sedeo',
      external_task_id: 'atlas-primary-success',
      resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
      storyboard_plan: {
        prepared_input_path: 'restaurant-1/project-atlas-primary-success/start-frame-input.jpg',
      },
      provider_task_ids: [
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'atlas-primary-success',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
      ],
    }),
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.equal(fetchCalls.some((url) => url.includes('api.replicate.com')), false);
  const successUpdate = supabase.generationUpdates.find((entry) => entry.updates.status === 'succeeded');
  assert.equal(successUpdate.updates.provider, 'atlas_sedeo');
  assert.equal(successUpdate.updates.provider_task_ids[0].status, 'succeeded');
});

test('pollAndFinalizeGeneration starts Replicate fallback after a retryable Atlas poll failure and marks Atlas ignored when Replicate wins', async () => {
  process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY = 'true';

  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const fetchCalls = [];

  global.fetch = mock.fn(async (url, options = {}) => {
    fetchCalls.push(String(url));

    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-retryable') {
      return {
        ok: false,
        status: 503,
        text: async () => JSON.stringify({
          code: 503,
          message: 'temporary upstream timeout',
        }),
      };
    }

    if (url === 'https://api.replicate.com/v1/predictions') {
      const body = JSON.parse(String(options.body || '{}'));
      assert.equal(
        body.input.image,
        'https://signed.example/restaurant-1/project-atlas-retryable/start-frame-input.jpg'
      );
      return new Response(JSON.stringify({
        id: 'replicate-task-after-atlas-retryable',
        status: 'starting',
      }), { status: 201 });
    }

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-after-atlas-retryable') {
      return new Response(JSON.stringify({
        id: 'replicate-task-after-atlas-retryable',
        status: 'succeeded',
        output: 'https://replicate.delivery/atlas-retryable-win.mp4',
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-atlas-retryable',
      restaurant_id: 'restaurant-1',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: createSingleTaskGeneration({
      id: 'generation-atlas-retryable',
      provider: 'atlas_sedeo',
      external_task_id: 'atlas-task-retryable',
      resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
      storyboard_plan: {
        prepared_input_path: 'restaurant-1/project-atlas-retryable/start-frame-input.jpg',
      },
      provider_task_ids: [
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'atlas-task-retryable',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
      ],
    }),
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.equal(
    fetchCalls.filter((url) => url === 'https://api.replicate.com/v1/predictions').length,
    1
  );
  assert.equal(fetchCalls.some((url) => url.includes('api.atlascloud.ai') && url.includes('/cancel')), false);
  const successUpdate = supabase.generationUpdates.find((entry) => entry.updates.status === 'succeeded');
  assert.equal(successUpdate.updates.provider, 'replicate_seedance');
  assert.equal(successUpdate.updates.external_task_id, 'replicate-task-after-atlas-retryable');
  assert.equal(successUpdate.updates.provider_task_ids[0].status, 'ignored');
  assert.equal(successUpdate.updates.provider_task_ids[0].fallback_reason, 'replicate_seedance_won');
  assert.equal(successUpdate.updates.provider_task_ids[1].status, 'succeeded');
});

test('pollAndFinalizeGeneration starts Replicate fallback once when Atlas returns a terminal failed status', async () => {
  process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY = 'true';

  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const fetchCalls = [];

  global.fetch = mock.fn(async (url) => {
    fetchCalls.push(String(url));

    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-failed-primary') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-task-failed-primary',
            status: 'failed',
            outputs: [],
            error: 'Atlas failed',
          },
        }),
      };
    }

    if (url === 'https://api.replicate.com/v1/predictions') {
      return new Response(JSON.stringify({
        id: 'replicate-task-after-atlas-failed',
        status: 'starting',
      }), { status: 201 });
    }

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-after-atlas-failed') {
      return new Response(JSON.stringify({
        id: 'replicate-task-after-atlas-failed',
        status: 'succeeded',
        output: 'https://replicate.delivery/atlas-failed-win.mp4',
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-atlas-failed-primary',
      restaurant_id: 'restaurant-1',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: createSingleTaskGeneration({
      id: 'generation-atlas-failed-primary',
      provider: 'atlas_sedeo',
      external_task_id: 'atlas-task-failed-primary',
      resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
      storyboard_plan: {
        prepared_input_path: 'restaurant-1/project-atlas-failed-primary/start-frame-input.jpg',
      },
      provider_task_ids: [
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'atlas-task-failed-primary',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
      ],
    }),
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.equal(
    fetchCalls.filter((url) => url === 'https://api.replicate.com/v1/predictions').length,
    1
  );
  const successUpdate = supabase.generationUpdates.find((entry) => entry.updates.status === 'succeeded');
  assert.equal(successUpdate.updates.provider, 'replicate_seedance');
  assert.equal(successUpdate.updates.provider_task_ids[0].status, 'failed');
  assert.equal(successUpdate.updates.provider_task_ids[1].status, 'succeeded');
});

test('pollAndFinalizeGeneration starts Replicate fallback once when Atlas returns a timeout status', async () => {
  process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY = 'true';

  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const fetchCalls = [];

  global.fetch = mock.fn(async (url) => {
    fetchCalls.push(String(url));

    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-timeout-primary') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-task-timeout-primary',
            status: 'timeout',
            outputs: [],
            error: 'Atlas timed out',
          },
        }),
      };
    }

    if (url === 'https://api.replicate.com/v1/predictions') {
      return new Response(JSON.stringify({
        id: 'replicate-task-after-atlas-timeout',
        status: 'starting',
      }), { status: 201 });
    }

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-after-atlas-timeout') {
      return new Response(JSON.stringify({
        id: 'replicate-task-after-atlas-timeout',
        status: 'succeeded',
        output: 'https://replicate.delivery/atlas-timeout-win.mp4',
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-atlas-timeout-primary',
      restaurant_id: 'restaurant-1',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: createSingleTaskGeneration({
      id: 'generation-atlas-timeout-primary',
      provider: 'atlas_sedeo',
      external_task_id: 'atlas-task-timeout-primary',
      resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
      storyboard_plan: {
        prepared_input_path: 'restaurant-1/project-atlas-timeout-primary/start-frame-input.jpg',
      },
      provider_task_ids: [
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'atlas-task-timeout-primary',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
      ],
    }),
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.equal(
    fetchCalls.filter((url) => url === 'https://api.replicate.com/v1/predictions').length,
    1
  );
  const successUpdate = supabase.generationUpdates.find((entry) => entry.updates.status === 'succeeded');
  assert.equal(successUpdate.updates.provider, 'replicate_seedance');
  assert.equal(successUpdate.updates.provider_task_ids[0].status, 'timed_out');
  assert.equal(successUpdate.updates.provider_task_ids[1].status, 'succeeded');
});

test('pollAndFinalizeGeneration starts the Atlas hedge once after the Replicate soft timeout and finalizes the Atlas winner', async () => {
  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const nowMs = Date.parse('2026-04-06T12:03:00.000Z');
  Date.now = () => nowMs;
  const fetchCalls = [];

  global.fetch = mock.fn(async (url, options = {}) => {
    fetchCalls.push({ url, options });

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-1') {
      return new Response(JSON.stringify({
        id: 'replicate-task-1',
        status: 'processing',
      }), { status: 200 });
    }

    if (url === 'https://signed.example/restaurant-1/project-hedge/start-frame-input.jpg') {
      return {
        ok: true,
        status: 200,
        headers: {
          get(name) {
            return name === 'content-type' ? 'image/jpeg' : null;
          },
        },
        arrayBuffer: async () => new Uint8Array(Buffer.from('input-image')).buffer,
      };
    }

    if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: { url: 'https://atlas.example/uploaded/input.jpg' },
        }),
      };
    }

    if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-task-1',
            status: 'processing',
            outputs: [],
          },
        }),
      };
    }

    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-1') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-task-1',
            status: 'completed',
            outputs: ['https://atlas.example/final.mp4'],
          },
        }),
      };
    }

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-1/cancel') {
      return new Response(JSON.stringify({
        id: 'replicate-task-1',
        status: 'canceled',
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-hedge',
      restaurant_id: 'restaurant-1',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: {
      id: 'generation-hedge',
      provider: 'replicate_seedance',
      external_task_id: 'replicate-task-1',
      resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
      model_alias: 'seedance_latest',
      started_at: new Date(nowMs - 151000).toISOString(),
      storyboard_plan: {
        generation_strategy: 'seedance_single_task',
        total_duration_seconds: 9,
        prepared_input_path: 'restaurant-1/project-hedge/start-frame-input.jpg',
        single_task_submission: {
          prompt: 'Replicate storyboard prompt',
          duration_seconds: 9,
          aspect_ratio: '9:16',
          resolution: '720p',
          generate_audio: true,
        },
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3 },
          { shot_id: 'shot_2', target_duration_seconds: 3 },
          { shot_id: 'shot_3', target_duration_seconds: 3 },
        ],
      },
      provider_task_ids: [
        {
          provider: 'replicate_seedance',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'replicate-task-1',
          resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
          status: 'submitted',
          submitted_at: new Date(nowMs - 151000).toISOString(),
        },
      ],
    },
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.equal(
    fetchCalls.filter((entry) => entry.url === 'https://api.atlascloud.ai/api/v1/model/generateVideo').length,
    1
  );
  assert.equal(
    fetchCalls.some((entry) => entry.url === 'https://api.replicate.com/v1/predictions/replicate-task-1/cancel'),
    true
  );
  const successUpdate = supabase.generationUpdates.find((entry) => entry.updates.status === 'succeeded');
  assert.equal(successUpdate.updates.provider, 'atlas_sedeo');
  assert.equal(successUpdate.updates.external_task_id, 'atlas-task-1');
  assert.equal(successUpdate.updates.provider_task_ids.length, 2);
  assert.equal(successUpdate.updates.provider_task_ids[0].status, 'canceled');
  assert.equal(successUpdate.updates.provider_task_ids[1].status, 'succeeded');
});

test('pollAndFinalizeGeneration keeps Atlas fallback ignored when Replicate wins first', async () => {
  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();

  global.fetch = mock.fn(async (url) => {
    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-win') {
      return new Response(JSON.stringify({
        id: 'replicate-task-win',
        status: 'succeeded',
        output: 'https://replicate.delivery/final.mp4',
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-replicate-win',
      restaurant_id: 'restaurant-2',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: {
      id: 'generation-replicate-win',
      provider: 'replicate_seedance',
      external_task_id: 'replicate-task-win',
      resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
      model_alias: 'seedance_latest',
      started_at: new Date().toISOString(),
      storyboard_plan: {
        generation_strategy: 'seedance_single_task',
        total_duration_seconds: 9,
        prepared_input_path: 'restaurant-2/project-replicate-win/start-frame-input.jpg',
        single_task_submission: {
          prompt: 'Replicate storyboard prompt',
          duration_seconds: 9,
          aspect_ratio: '9:16',
          resolution: '720p',
          generate_audio: true,
        },
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3 },
          { shot_id: 'shot_2', target_duration_seconds: 3 },
          { shot_id: 'shot_3', target_duration_seconds: 3 },
        ],
      },
      provider_task_ids: [
        {
          provider: 'replicate_seedance',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'replicate-task-win',
          resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'fallback',
          attempt_index: 2,
          external_task_id: 'atlas-task-ignore',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
          fallback_reason: 'replicate_hedge_timeout',
        },
      ],
    },
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  const successUpdate = supabase.generationUpdates.find((entry) => entry.updates.status === 'succeeded');
  assert.equal(successUpdate.updates.provider, 'replicate_seedance');
  assert.equal(successUpdate.updates.external_task_id, 'replicate-task-win');
  assert.equal(successUpdate.updates.provider_task_ids[1].status, 'ignored');
});

test('pollAndFinalizeGeneration aggregates dual provider failures explicitly', async () => {
  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();

  global.fetch = mock.fn(async (url) => {
    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-fail') {
      return new Response(JSON.stringify({
        id: 'replicate-task-fail',
        status: 'failed',
        error: 'Replicate failed with E6716',
      }), { status: 200 });
    }

    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-fail') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-task-fail',
            status: 'failed',
            outputs: [],
            error: 'Atlas failed',
          },
        }),
      };
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-dual-fail',
      restaurant_id: 'restaurant-3',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: {
      id: 'generation-dual-fail',
      provider: 'replicate_seedance',
      external_task_id: 'replicate-task-fail',
      resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
      model_alias: 'seedance_latest',
      started_at: new Date().toISOString(),
      storyboard_plan: {
        generation_strategy: 'seedance_single_task',
        total_duration_seconds: 9,
        prepared_input_path: 'restaurant-3/project-dual-fail/start-frame-input.jpg',
        single_task_submission: {
          prompt: 'Replicate storyboard prompt',
          duration_seconds: 9,
          aspect_ratio: '9:16',
          resolution: '720p',
          generate_audio: true,
        },
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3 },
          { shot_id: 'shot_2', target_duration_seconds: 3 },
          { shot_id: 'shot_3', target_duration_seconds: 3 },
        ],
      },
      provider_task_ids: [
        {
          provider: 'replicate_seedance',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'replicate-task-fail',
          resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'fallback',
          attempt_index: 2,
          external_task_id: 'atlas-task-fail',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
          fallback_reason: 'replicate_hedge_timeout',
        },
      ],
    },
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, false);
  assert.equal(result.code, 'seedance_all_providers_failed');
  assert.match(result.message, /Primary provider Replicate/i);
  assert.match(result.message, /fallback provider AtlasCloud/i);
});

test('pollAndFinalizeGeneration reports provider-neutral dual failures when Atlas primary and Replicate fallback both fail', async () => {
  process.env.STUDIO_SEEDANCE_USE_ATLAS_PRIMARY = 'true';

  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();

  global.fetch = mock.fn(async (url) => {
    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-dual-fail') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-task-dual-fail',
            status: 'failed',
            outputs: [],
            error: 'Atlas failed',
          },
        }),
      };
    }

    if (url === 'https://api.replicate.com/v1/predictions') {
      return new Response(JSON.stringify({
        id: 'replicate-task-dual-fail',
        status: 'starting',
      }), { status: 201 });
    }

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-dual-fail') {
      return new Response(JSON.stringify({
        id: 'replicate-task-dual-fail',
        status: 'failed',
        error: 'Replicate fallback failed',
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-atlas-dual-fail',
      restaurant_id: 'restaurant-3',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: createSingleTaskGeneration({
      id: 'generation-atlas-dual-fail',
      provider: 'atlas_sedeo',
      external_task_id: 'atlas-task-dual-fail',
      resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
      storyboard_plan: {
        prepared_input_path: 'restaurant-3/project-atlas-dual-fail/start-frame-input.jpg',
      },
      provider_task_ids: [
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'atlas-task-dual-fail',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
      ],
    }),
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, false);
  assert.equal(result.code, 'seedance_all_providers_failed');
  assert.match(result.message, /Primary provider AtlasCloud/i);
  assert.match(result.message, /fallback provider Replicate/i);
});

test('pollAndFinalizeGeneration reuses an existing Atlas fallback attempt without submitting a duplicate hedge', async () => {
  const supabase = createPollingSupabase();
  const { helpers } = createPollingHelpers();
  const fetchCalls = [];

  global.fetch = mock.fn(async (url) => {
    fetchCalls.push(url);

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-processing') {
      return new Response(JSON.stringify({
        id: 'replicate-task-processing',
        status: 'processing',
      }), { status: 200 });
    }

    if (url === 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-existing') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: {
            id: 'atlas-task-existing',
            status: 'completed',
            outputs: ['https://atlas.example/final-existing.mp4'],
          },
        }),
      };
    }

    if (url === 'https://api.replicate.com/v1/predictions/replicate-task-processing/cancel') {
      return new Response(JSON.stringify({
        id: 'replicate-task-processing',
        status: 'canceled',
      }), { status: 200 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });

  const result = await __studioServiceTest.pollAndFinalizeGeneration({
    supabase,
    project: {
      id: 'project-resume',
      restaurant_id: 'restaurant-4',
      prompt: '{"template_id":"chef_hands_prep"}',
    },
    generation: {
      id: 'generation-resume',
      provider: 'replicate_seedance',
      external_task_id: 'replicate-task-processing',
      resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
      model_alias: 'seedance_latest',
      started_at: new Date().toISOString(),
      storyboard_plan: {
        generation_strategy: 'seedance_single_task',
        total_duration_seconds: 9,
        prepared_input_path: 'restaurant-4/project-resume/start-frame-input.jpg',
        single_task_submission: {
          prompt: 'Replicate storyboard prompt',
          duration_seconds: 9,
          aspect_ratio: '9:16',
          resolution: '720p',
          generate_audio: true,
        },
        shots: [
          { shot_id: 'shot_1', target_duration_seconds: 3 },
          { shot_id: 'shot_2', target_duration_seconds: 3 },
          { shot_id: 'shot_3', target_duration_seconds: 3 },
        ],
      },
      provider_task_ids: [
        {
          provider: 'replicate_seedance',
          attempt_kind: 'primary',
          attempt_index: 1,
          external_task_id: 'replicate-task-processing',
          resolved_model_id: 'bytedance/seedance-2.0:ver-seedance-1',
          status: 'processing',
          submitted_at: new Date().toISOString(),
        },
        {
          provider: 'atlas_sedeo',
          attempt_kind: 'fallback',
          attempt_index: 2,
          external_task_id: 'atlas-task-existing',
          resolved_model_id: 'bytedance/seedance-2.0/image-to-video',
          status: 'processing',
          submitted_at: new Date().toISOString(),
          fallback_reason: 'replicate_hedge_timeout',
        },
      ],
    },
    provider: {},
    helpers,
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(result.success, true);
  assert.equal(
    fetchCalls.filter((url) => url === 'https://api.atlascloud.ai/api/v1/model/generateVideo').length,
    0
  );
});
