import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { buildStoredPromptEnvelope } from '../../src/services/studio-template-engine.js';
import { __studioServiceTest } from '../../src/services/studio-service.js';

function createMockSupabase() {
  let generationCounter = 0;
  const generations = new Map();
  const projectUpdates = [];
  const phaseEvents = [];

  return {
    generations,
    projectUpdates,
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
                  generationCounter += 1;
                  const data = {
                    id: `gen-${generationCounter}`,
                    ...payload,
                  };
                  generations.set(data.id, data);
                  return { data, error: null };
                },
              };
            },
          };
        },
        update(updates) {
          const filters = [];
          return {
            eq(column, value) {
              filters.push([column, value]);

              if (table === 'social_video_generations' && column === 'id') {
                const current = generations.get(value) || { id: value };
                generations.set(value, {
                  ...current,
                  ...updates,
                });
              }

              if (table === 'social_video_projects' && column === 'id') {
                projectUpdates.push({
                  id: value,
                  updates,
                  filters: [...filters],
                });
              }

              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
}

function createProject() {
  return {
    id: 'project-1',
    restaurant_id: 'restaurant-1',
    prompt: buildStoredPromptEnvelope('chef_hands_prep'),
    caption: '',
    overlay_text: 'Order now',
  };
}

function createAgentFirstProject() {
  const compiledPrompt = [
    'Create one 9.0s 9:16 vertical restaurant billion-dollar food commercial from the provided first-frame image.',
    'Optimization policy: user-intent-first creative direction with a direct-response conversion lock.',
    'Dish continuity lock: the same pepperoni pizza slice, same ingredients, same plating family, and same restaurant context across the full 9.0 seconds.',
    'Concept summary: Open on the slice, build through the cheese lift, and finish on a polished hero.',
    'Premium production target: billion-dollar food-ad polish, intentional cinematic framing, precise sensory detail, and addictive pacing.',
    'Moderate expansion only from the first-frame image. Keep all invented motion plausible for this dish and setting.',
    'Trend signals: sub-one-second hook; tight tactile angle progression.',
    'Beat map:',
    '0.0-0.8s: Hook with a scroll-stopping reveal of pepperoni pizza slice. Camera: extreme macro hero angle. Motion: snap into focus with immediate appetite payoff. Sensory goal: molten cheese detail. Conversion role: hook.',
    '0.8-9.0s: Resolve into a premium order-triggering hero hold for pepperoni pizza slice. Camera: tight premium hero push-in. Motion: settle into a stable premium hold. Sensory goal: final warmth, gloss, and craveability lock. Conversion role: Push direct online orders.',
    'Hard bans: no readable text, letters, numbers, logos, watermarks, subtitles, UI, packaging labels, or in-frame CTA text.',
    'Hard bans: no visible faces, eyes, or full heads. Hands, forearms, and mouths only when interacting with food.',
    'Do not drift into unrelated dishes, unsupported ingredients, or impossible food transformations.',
  ].join('\n');

  return {
    ...createProject(),
    creative_package: {
      optimization_policy: 'user-intent-first creative direction',
      selected_creative_mode: 'Punchy Fast',
      selected_creative_mode_id: 'punchy_fast',
      restaurant_context_summary: 'Adam\'s Pizza with a craveable fast-casual tone.',
      image_analysis: {
        subject_name: 'Pepperoni pizza slice',
        dish_type: 'Pepperoni pizza',
        visual_risks: ['text_artifacts'],
      },
      trend_signals: {
        signals: ['rapid hook in under one second', 'tight macro angle changes'],
      },
      question_answers: {
        creative_mode: 'Punchy Fast',
        business_objective: 'Push direct online orders',
      },
      concept_summary: 'Fast-cut pizza ad concept.',
      shot_plan: [
        {
          beat_id: 'beat_1',
          start_sec: 0,
          end_sec: 0.8,
          intent: 'Hook with cheese stretch',
          camera: 'extreme macro hero angle',
          motion: 'snap into focus with immediate appetite payoff',
          sensory_goal: 'molten cheese detail',
          conversion_role: 'hook',
        },
        {
          beat_id: 'beat_2',
          start_sec: 0.8,
          end_sec: 9,
          intent: 'Resolve into order-triggering pizza hero',
          camera: 'tight premium hero push-in',
          motion: 'settle into a stable premium hold',
          sensory_goal: 'glossy pepperoni finish',
          conversion_role: 'Push direct online orders',
        },
      ],
      seedance_planning_canon: {
        compiler_version: 'seedance_2_0_compiler_v8',
        planner_version: 'seedance_creative_director_v4',
        clip_mode: 'single_clip_image_to_video',
        first_frame_binding: 'Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting.',
        optimization_policy: 'user-intent-first creative direction with a direct-response conversion lock',
        creative_mode: 'Punchy Fast',
        restaurant_context: "Adam's Pizza is a pizza restaurant with a craveable fast-casual tone.",
        subject: {
          name: 'Pepperoni pizza slice',
          dish_type: 'Pepperoni pizza',
          plating_style: 'fast-casual pizza hero',
        },
        continuity_locks: [
          'Keep the same pepperoni pizza slice, ingredients, plating family, and restaurant setting continuous from the first frame through the finish.',
        ],
        realism_locks: [
          'Keep all food movement physically plausible and ingredient-true.',
        ],
        action_arc: {
          summary: 'Open on the slice, build through the cheese lift, and finish on a polished hero.',
          hook: 'Open on the slice already looking irresistible.',
          pacing: 'quick premium pacing',
          goal: 'Push direct online orders',
        },
        camera_language: 'Tight macro hook, tactile close proof, and premium hero resolve.',
        style_language: 'premium live-action restaurant realism, craveable fast-casual polish',
        production_target: 'premium commercial realism, director-level camera specificity, precise appetite detail, aggressive but disciplined pacing',
        expansion_policy: 'Moderate expansion only from the first-frame image. Keep all invented motion plausible for the dish and setting.',
        trend_informed_staging: ['sub-one-second hook', 'tight tactile angle progression'],
        brief: {
          optimization_policy: 'user-intent-first creative direction with a direct-response conversion lock',
          creative_mode: 'Punchy Fast',
          restaurant_context: "Adam's Pizza is a pizza restaurant with a craveable fast-casual tone.",
          business_objective: 'Push direct online orders',
          production_target: 'premium commercial realism, director-level camera specificity, precise appetite detail, aggressive but disciplined pacing',
          expansion_policy: 'Moderate expansion only from the first-frame image. keep all invented motion plausible for the dish and setting',
          trend_translation: ['sub-one-second hook', 'tight tactile angle progression'],
        },
        camera_plan: {
          opening: 'tight hero reveal',
          movement: 'controlled close-up move',
          finish: 'tight premium hero push-in',
          writing_policy: 'camera-visible surfaces stay clean and unlabeled',
        },
        style: {
          visual_finish: 'premium live-action restaurant realism, craveable fast-casual polish',
        },
        primary_motion_motif: 'cheese stretch',
        human_interaction_mode: 'hands_only',
        visible_cause_rule:
          'Any moving food beat must show the hand, utensil, heat, or mouth cause driving it.',
        motion_intensity: 'high',
        hard_locks: [
          'keep every visible surface clean and free of readable writing, logos, menus, captions, and UI',
          'keep the same dish, plating, props, and restaurant setting continuous from the first frame through the finish',
          'keep all food movement physically plausible and ingredient-true',
        ],
        beats: [
          {
            beat_id: 'beat_1',
            start_sec: 0.0,
            end_sec: 0.8,
            action: 'hook with cheese stretch',
            shot_type: 'macro hook',
            camera: 'extreme macro hero angle',
            motion: 'snap into focus with immediate appetite payoff',
            style: 'premium live-action restaurant realism',
            sensory_goal: 'molten cheese detail',
            audio_cue: 'first downbeat impact',
            continuity_note:
              'keep the same pepperoni pizza slice, same plating, and same restaurant context',
            actor_visibility: 'hands_only',
            visible_cause:
              'a visible hand or utensil in frame causes the cheese stretch',
            state_anchor:
              "same pepperoni pizza slice, same fast-casual pizza hero plating, same Adam's Pizza restaurant context",
            conversion_role: 'hook',
          },
          {
            beat_id: 'beat_2',
            start_sec: 0.8,
            end_sec: 9.0,
            action: 'Resolve into order-triggering pizza hero',
            shot_type: 'hero resolve',
            camera: 'tight premium hero push-in',
            motion: 'settle into a stable premium hold',
            style: 'premium live-action restaurant realism',
            sensory_goal: 'glossy pepperoni finish',
            audio_cue: 'resolved hit and short tail',
            continuity_note:
              'return to the same pepperoni pizza slice, same plating, and same restaurant context',
            actor_visibility: 'none',
            visible_cause:
              'camera movement only while the plated dish stays physically still',
            state_anchor:
              "same pepperoni pizza slice, same fast-casual pizza hero plating, same Adam's Pizza restaurant context",
            conversion_role: 'Push direct online orders',
          },
        ],
        end_state: 'finish on the same slice in a polished hero hold ready to order',
        audio: 'percussive bass hits with crisp transient accents; hit the first frame on the first downbeat, escalate with tight sync accents, and land the appetite payoff on a clean drop before the final resolve',
        audio_direction: 'percussive bass hits with crisp transient accents; hit the first frame on the first downbeat, escalate with tight sync accents, and land the appetite payoff on a clean drop before the final resolve',
        escalation_level: 1,
        render_strategy: 'agentic_production_brief',
        needs_clarification: false,
      },
      generation_package: {
        compiler_version: 'seedance_2_0_compiler_v8',
        planner_version: 'seedance_creative_director_v4',
        render_strategy: 'agentic_production_brief',
        main_prompt: compiledPrompt,
        negative_constraints: [
          'keep every visible surface clean and free of readable writing, logos, menus, captions, and UI',
        ],
        continuity_constraints: [
          'Use the provided first-frame image as the exact opening frame and preserve the same dish, plating, props, and restaurant setting.',
        ],
      },
      seedance_prompt: compiledPrompt,
      caption_draft: 'Pepperoni pizza built to stop the scroll.',
      overlay_headline_draft: 'Order direct tonight',
      overlay_supporting_draft: 'Pepperoni pizza • Punchy Fast',
      music_direction: 'percussive bass hits',
      ready_to_generate: true,
    },
  };
}

function createRestaurant() {
  return {
    id: 'restaurant-1',
    name: "Adam's Pizza",
  };
}

const START_FRAME_PROMPT = [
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

test('studio-service keeps the Seedance canon contract local to the API runtime', async () => {
  const source = await readFile(new URL('../../src/services/studio-service.js', import.meta.url), 'utf8');

  assert.equal(
    source.includes("../../web/src/lib/studio-seedance-compiler.js"),
    false,
    'studio-service should not depend on the web compiler module at runtime'
  );
  assert.ok(
    source.includes('CURRENT_STUDIO_AGENT_CANON_COMPILER_VERSION'),
    'studio-service should define the current Seedance canon contract locally'
  );
});

test('createGenerationTask pre-creates a generation row before provider submission errors bubble out', async () => {
  const supabase = createMockSupabase();
  const provider = {
    createTask: async () => {
      const error = new Error('Schema validation failed');
      error.code = 'replicate_422';
      error.statusCode = 422;
      error.retryable = false;
      throw error;
    },
    providerName: 'replicate_seedance',
    resolveModelCandidatesForRequest: () => ['bytedance/seedance-2.0:ver-seedance-1'],
    resolveModel: () => ({ resolvedModelId: 'bytedance/seedance-2.0:ver-seedance-1' }),
  };

  await assert.rejects(
    () => __studioServiceTest.createGenerationTask({
      supabase,
      project: createProject(),
      restaurant: createRestaurant(),
      modelAlias: 'kling_latest',
      provider,
      inputImageUrl: 'https://example.com/normalized-input.jpg',
      generationMetadataSupport: {
        all: true,
        providerTaskIds: true,
        storyboardPlan: true,
        qcReport: true,
      },
    }),
    (error) => error?.generationId === 'gen-1'
  );

  const generation = generationsAsList(supabase)[0];
  assert.equal(generation.status, 'submitted');
  assert.equal(generation.provider, 'replicate_seedance');
  assert.equal(generation.model_alias, 'seedance_latest');
  assert.equal(generation.resolved_model_id, 'bytedance/seedance-2.0:ver-seedance-1');
  assert.equal(generation.external_task_id, null);
  assert.equal(generation.storyboard_plan.generation_strategy, 'seedance_single_task');
  assert.equal(generation.storyboard_plan.current_phase, 'preparing_start_frame');
  assert.equal(supabase.projectUpdates.length > 0, true);
  assert.equal(supabase.phaseEvents.length, 1);
  assert.equal(supabase.phaseEvents[0].event_type, 'phase_entered');
  assert.equal(supabase.phaseEvents[0].phase, 'preparing_start_frame');
  assert.equal(supabase.phaseEvents[0].generation_strategy, 'seedance_single_task');
  assert.equal(supabase.phaseEvents[0].resolved_model_id, 'bytedance/seedance-2.0:ver-seedance-1');
});

test('createGenerationTask rejects stale Studio Agent canons instead of silently generating from them', async () => {
  const supabase = createMockSupabase();
  const provider = {
    createTask: async () => {
      throw new Error('provider should not be called for stale canons');
    },
    providerName: 'replicate_seedance',
    resolveModelCandidatesForRequest: () => ['bytedance/seedance-2.0:ver-seedance-1'],
    resolveModel: () => ({ resolvedModelId: 'bytedance/seedance-2.0:ver-seedance-1' }),
  };
  const staleProject = createAgentFirstProject();
  staleProject.creative_package.seedance_planning_canon.compiler_version = 'seedance_2_0_compiler_v2';
  staleProject.creative_package.generation_package.compiler_version = 'seedance_2_0_compiler_v2';

  await assert.rejects(
    () => __studioServiceTest.createGenerationTask({
      supabase,
      project: staleProject,
      restaurant: createRestaurant(),
      modelAlias: 'seedance_latest',
      provider,
      inputImageUrl: 'https://example.com/normalized-input.jpg',
      generationMetadataSupport: {
        all: true,
        providerTaskIds: true,
        storyboardPlan: true,
        qcReport: true,
      },
    }),
    (error) => error?.code === 'creative_package_compiler_stale'
  );
});

test('buildSeedanceSingleTaskInputFromCreativePackage keeps the compiled prompt unchanged except for the retry clause', () => {
  const creativePackage = createAgentFirstProject().creative_package;
  const basePrompt = creativePackage.generation_package.main_prompt;

  const firstAttempt = __studioServiceTest.buildSeedanceSingleTaskInputFromCreativePackage(
    creativePackage,
    0
  );
  const retryAttempt = __studioServiceTest.buildSeedanceSingleTaskInputFromCreativePackage(
    creativePackage,
    1
  );

  assert.equal(firstAttempt.prompt, basePrompt);
  assert.equal(
    retryAttempt.prompt,
    `${basePrompt}\nRetry focus: aggressively suppress any text-like glyphs, labels, packaging lettering, signage, UI, or face-like artifacts.`
  );
});

test('createGenerationTask submits one Replicate task and stores a single primary attempt record', async () => {
  const supabase = createMockSupabase();
  const providerCalls = [];
  const provider = {
    async createTask(options) {
      providerCalls.push(options);
      return {
        provider: 'replicate_seedance',
        externalTaskId: 'replicate-task-1',
        resolvedModelId: 'bytedance/seedance-2.0:ver-seedance-1',
      };
    },
    providerName: 'replicate_seedance',
    resolveModelCandidatesForRequest: () => ['bytedance/seedance-2.0:ver-seedance-1'],
    resolveModel: () => ({ resolvedModelId: 'bytedance/seedance-2.0:ver-seedance-1' }),
  };

  const result = await __studioServiceTest.createGenerationTask({
    supabase,
    project: createProject(),
    restaurant: createRestaurant(),
    modelAlias: 'kling_latest',
    provider,
    inputImageUrl: 'https://example.com/normalized-input.jpg',
    preparedInputPath: 'restaurant-1/project-1/start-frame-input.jpg',
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].modelAlias, 'seedance_latest');
  assert.equal(providerCalls[0].durationSeconds, 9);
  assert.equal(providerCalls[0].aspectRatio, '9:16');
  assert.equal(providerCalls[0].resolution, '720p');
  assert.equal(providerCalls[0].generateAudio, true);
  assert.match(providerCalls[0].prompt, /Beat 1/i);
  assert.match(providerCalls[0].prompt, /Beat 2/i);
  assert.match(providerCalls[0].prompt, /Beat 3/i);
  assert.equal(result.providerTaskIds.length, 1);
  assert.equal(result.storyboardPlan.generation_strategy, 'seedance_single_task');
  assert.equal(result.storyboardPlan.prepared_input_path, 'restaurant-1/project-1/start-frame-input.jpg');
  assert.match(result.storyboardPlan.single_task_submission.prompt, /Beat 1/i);
  assert.equal(
    result.providerTaskIds.every((task) => task.external_task_id === 'replicate-task-1'),
    true
  );
  assert.equal(result.providerTaskIds[0].provider, 'replicate_seedance');
  assert.equal(result.providerTaskIds[0].attempt_kind, 'primary');
  assert.equal(result.providerTaskIds[0].attempt_index, 1);
  assert.equal(typeof result.providerTaskIds[0].submitted_at, 'string');
  assert.equal(result.providerTaskIds[0].fallback_reason, null);

  const generation = generationsAsList(supabase)[0];
  assert.equal(generation.status, 'submitted');
  assert.equal(generation.provider, 'replicate_seedance');
  assert.equal(generation.model_alias, 'seedance_latest');
  assert.equal(generation.resolved_model_id, 'bytedance/seedance-2.0:ver-seedance-1');
  assert.equal(generation.external_task_id, 'replicate-task-1');
  assert.equal(generation.provider_task_ids.length, 1);
  assert.equal(generation.storyboard_plan.generation_strategy, 'seedance_single_task');
  assert.equal(generation.storyboard_plan.current_phase, 'preparing_start_frame');
  assert.equal(
    supabase.phaseEvents.filter((event) => event.event_type === 'phase_entered').length,
    1
  );
  assert.equal(supabase.phaseEvents[0].phase, 'preparing_start_frame');
});

test('createGenerationTask submits one Atlas task and stores a provider-neutral single-task payload', async () => {
  const supabase = createMockSupabase();
  const providerCalls = [];
  const provider = {
    async createTask(options) {
      providerCalls.push(options);
      return {
        provider: 'atlas_sedeo',
        externalTaskId: 'atlas-task-1',
        resolvedModelId: 'bytedance/seedance-2.0/image-to-video',
      };
    },
    providerName: 'atlas_sedeo',
    resolveModelCandidatesForRequest: () => ['bytedance/seedance-2.0/image-to-video'],
    resolveModel: () => ({ resolvedModelId: 'bytedance/seedance-2.0/image-to-video' }),
  };

  const result = await __studioServiceTest.createGenerationTask({
    supabase,
    project: createProject(),
    restaurant: createRestaurant(),
    modelAlias: 'kling_latest',
    provider,
    inputImageUrl: 'https://example.com/normalized-input.jpg',
    preparedInputPath: 'restaurant-1/project-1/start-frame-input.jpg',
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(providerCalls.length, 1);
  assert.equal(result.providerTaskIds.length, 1);
  assert.equal(result.providerTaskIds[0].provider, 'atlas_sedeo');
  assert.equal(result.providerTaskIds[0].attempt_kind, 'primary');
  assert.equal(result.providerTaskIds[0].attempt_index, 1);
  assert.equal(result.storyboardPlan.single_task_submission.duration_seconds, 9);
  assert.equal(result.storyboardPlan.single_task_submission.aspect_ratio, '9:16');
  assert.equal(result.storyboardPlan.single_task_submission.resolution, '720p');
  assert.equal(result.storyboardPlan.single_task_submission.generate_audio, true);
  assert.match(result.storyboardPlan.single_task_submission.prompt, /Beat 1/i);
  assert.equal('image' in result.storyboardPlan.single_task_submission, false);
  assert.equal('input_urls' in result.storyboardPlan.single_task_submission, false);

  const generation = generationsAsList(supabase)[0];
  assert.equal(generation.provider, 'atlas_sedeo');
  assert.equal(generation.external_task_id, 'atlas-task-1');
  assert.equal(generation.storyboard_plan.generation_strategy, 'seedance_single_task');
});

test('createGenerationTask falls back from an Atlas submit failure to Replicate', async () => {
  const supabase = createMockSupabase();
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  process.env = {
    ...originalEnv,
    STUDIO_REPLICATE_API_TOKEN: 'r8_test',
    STUDIO_REPLICATE_SEEDANCE_VERSION: 'ver-seedance-1',
    STUDIO_REPLICATE_WAIT_SECONDS: '10',
    STUDIO_REPLICATE_CANCEL_AFTER: '5m',
    STUDIO_REPLICATE_CREATE_RETRIES: '1',
    STUDIO_PROVIDER_TIMEOUT_MS: '15000',
  };

  global.fetch = async (url, options = {}) => {
    if (url === 'https://api.replicate.com/v1/predictions') {
      const body = JSON.parse(String(options.body || '{}'));
      assert.equal(body.version, 'ver-seedance-1');
      assert.equal(body.input.image, 'https://example.com/normalized-input.jpg');
      return new Response(JSON.stringify({
        id: 'replicate-fallback-task-1',
        status: 'starting',
      }), { status: 201 });
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const provider = {
    providerName: 'atlas_sedeo',
    resolveModelCandidatesForRequest: () => ['bytedance/seedance-2.0/image-to-video'],
    resolveModel: () => ({ resolvedModelId: 'bytedance/seedance-2.0/image-to-video' }),
    async createTask() {
      const error = new Error('Atlas upload timed out');
      error.code = 'provider_timeout';
      error.retryable = true;
      throw error;
    },
  };

  try {
    const result = await __studioServiceTest.createGenerationTask({
      supabase,
      project: createProject(),
      restaurant: createRestaurant(),
      modelAlias: 'seedance_latest',
      provider,
      inputImageUrl: 'https://example.com/normalized-input.jpg',
      preparedInputPath: 'restaurant-1/project-1/start-frame-input.jpg',
      generationMetadataSupport: {
        all: true,
        providerTaskIds: true,
        storyboardPlan: true,
        qcReport: true,
      },
    });

    assert.equal(result.providerTaskIds.length, 1);
    assert.equal(result.providerTaskIds[0].provider, 'replicate_seedance');
    assert.equal(result.providerTaskIds[0].attempt_kind, 'fallback');
    assert.equal(result.providerTaskIds[0].attempt_index, 2);
    assert.equal(result.providerTaskIds[0].fallback_reason, 'provider_timeout');
    assert.equal(result.storyboardPlan.single_task_submission.duration_seconds, 9);
    assert.equal(result.storyboardPlan.single_task_submission.aspect_ratio, '9:16');

    const generation = generationsAsList(supabase)[0];
    assert.equal(generation.id, 'gen-1');
    assert.equal(generation.provider, 'replicate_seedance');
    assert.equal(generation.external_task_id, 'replicate-fallback-task-1');
    assert.equal(generation.storyboard_plan.generation_strategy, 'seedance_single_task');
  } finally {
    process.env = originalEnv;
    global.fetch = originalFetch;
  }
});

test('createGenerationTask prefers a frozen Studio creative package over the legacy template payload', async () => {
  const supabase = createMockSupabase();
  const providerCalls = [];
  const provider = {
    async createTask(options) {
      providerCalls.push(options);
      return {
        provider: 'replicate_seedance',
        externalTaskId: 'replicate-task-agent-1',
        resolvedModelId: 'bytedance/seedance-2.0:ver-seedance-1',
      };
    },
    providerName: 'replicate_seedance',
    resolveModelCandidatesForRequest: () => ['bytedance/seedance-2.0:ver-seedance-1'],
    resolveModel: () => ({ resolvedModelId: 'bytedance/seedance-2.0:ver-seedance-1' }),
  };

  const result = await __studioServiceTest.createGenerationTask({
    supabase,
    project: createAgentFirstProject(),
    restaurant: createRestaurant(),
    modelAlias: 'seedance_latest',
    provider,
    inputImageUrl: 'https://example.com/normalized-input.jpg',
    generationMetadataSupport: {
      all: true,
      providerTaskIds: true,
      storyboardPlan: true,
      qcReport: true,
    },
  });

  assert.equal(providerCalls.length, 1);
  assert.match(providerCalls[0].prompt, /provided first-frame image/i);
  assert.match(providerCalls[0].prompt, /scroll-stopping reveal of pepperoni pizza slice/i);
  assert.doesNotMatch(
    providerCalls[0].prompt,
    /Honor this explicit user direction|Trend prior to use softly|Performance prior to use softly/i
  );
  assert.equal(providerCalls[0].durationSeconds, 9);
  assert.equal(result.storyboardPlan.generation_strategy, 'seedance_agent_package');
  assert.equal(result.providerTaskIds.length, 1);
});

test('createGenerationTask rejects agent projects that are missing the Seedance canon', async () => {
  const supabase = createMockSupabase();
  const project = createAgentFirstProject();
  delete project.creative_package.seedance_planning_canon;

  await assert.rejects(
    () => __studioServiceTest.createGenerationTask({
      supabase,
      project,
      restaurant: createRestaurant(),
      modelAlias: 'seedance_latest',
      provider: {
        providerName: 'replicate_seedance',
        resolveModelCandidatesForRequest: () => ['bytedance/seedance-2.0:ver-seedance-1'],
        resolveModel: () => ({ resolvedModelId: 'bytedance/seedance-2.0:ver-seedance-1' }),
        createTask: async () => {
          throw new Error('should not submit provider task');
        },
      },
      inputImageUrl: 'https://example.com/normalized-input.jpg',
      generationMetadataSupport: {
        all: true,
        providerTaskIds: true,
        storyboardPlan: true,
        qcReport: true,
      },
    }),
    (error) => error?.code === 'creative_package_canon_missing'
  );
});

test('prepareEnhancedStartFrameInputImageUrl stores the Nano Banana portrait output for generation', async () => {
  const calls = [];

  const signedUrl = await __studioServiceTest.prepareEnhancedStartFrameInputImageUrl(
    {},
    {
      id: 'project-1',
      restaurant_id: 'restaurant-1',
      input_image_path: 'restaurant-1/project-1/input.webp',
    },
    {
      downloadInputFn: async () => Buffer.from('original-input'),
      nanoBananaFn: async (options) => {
        calls.push({
          type: 'nano',
          inputImages: options.inputImages?.map((entry) => ({
            mimeType: entry.mimeType,
            bytes: entry.imageBuffer.length,
          })),
          prompt: options.prompt,
          aspectRatio: options.aspectRatio,
        });
        return {
          buffer: Buffer.from('enhanced-output'),
          contentType: 'image/png',
        };
      },
      uploadInputFn: async (_supabase, path, buffer, contentType) => {
        calls.push({
          type: 'upload',
          path,
          buffer: buffer.toString(),
          contentType,
        });
      },
      signInputFn: async (_supabase, path) => `https://example.com/${path}`,
      geminiConfig: { apiKey: 'test-key' },
    }
  );

  assert.equal(signedUrl, 'https://example.com/restaurant-1/project-1/start-frame-input.png');
  assert.deepEqual(calls[0], {
    type: 'nano',
    inputImages: [
      {
        mimeType: 'image/webp',
        bytes: Buffer.byteLength('original-input'),
      },
    ],
    prompt: START_FRAME_PROMPT,
    aspectRatio: '9:16',
  });
  assert.deepEqual(calls[1], {
    type: 'upload',
    path: 'restaurant-1/project-1/start-frame-input.png',
    buffer: 'enhanced-output',
    contentType: 'image/png',
  });
});

test('prepareEnhancedStartFrameInputImageUrl normalizes oversized Nano Banana output before upload', async () => {
  const oversizedPngBuffer = Buffer.alloc((10 * 1024 * 1024) + 1, 7);
  const calls = [];

  const signedUrl = await __studioServiceTest.prepareEnhancedStartFrameInputImageUrl(
    {},
    {
      id: 'project-1',
      restaurant_id: 'restaurant-1',
      input_image_path: 'restaurant-1/project-1/input.webp',
    },
    {
      downloadInputFn: async () => Buffer.from('original-input'),
      nanoBananaFn: async () => ({
        buffer: oversizedPngBuffer,
        contentType: 'image/png',
      }),
      normalizePreparedInputFn: async (buffer, spec) => {
        calls.push({
          type: 'normalize',
          inputBytes: buffer.length,
          width: spec.width,
          height: spec.height,
        });
        return Buffer.from('normalized-jpeg');
      },
      uploadInputFn: async (_supabase, path, buffer, contentType) => {
        calls.push({
          type: 'upload',
          path,
          buffer: buffer.toString(),
          bytes: buffer.length,
          contentType,
        });
        assert.ok(buffer.length <= 10 * 1024 * 1024);
      },
      signInputFn: async (_supabase, path) => `https://example.com/${path}`,
      geminiConfig: { apiKey: 'test-key' },
    }
  );

  assert.equal(signedUrl, 'https://example.com/restaurant-1/project-1/start-frame-input.jpg');
  assert.deepEqual(calls, [
    {
      type: 'normalize',
      inputBytes: oversizedPngBuffer.length,
      width: 1080,
      height: 1920,
    },
    {
      type: 'upload',
      path: 'restaurant-1/project-1/start-frame-input.jpg',
      buffer: 'normalized-jpeg',
      bytes: Buffer.byteLength('normalized-jpeg'),
      contentType: 'image/jpeg',
    },
  ]);
});

test('prepareEnhancedStartFrameInputImageUrl ignores stored interior references and sends only the primary Nano Banana image', async () => {
  let seenInputImages = null;

  await __studioServiceTest.prepareEnhancedStartFrameInputImageUrl(
    {},
    {
      id: 'project-1',
      restaurant_id: 'restaurant-1',
      input_image_path: 'restaurant-1/project-1/input.jpg',
      interior_image_path: 'restaurant-1/project-1/interior.jpg',
    },
    {
      downloadInputFn: async (_supabase, _bucket, path) =>
        path.includes('interior') ? Buffer.from('interior-reference') : Buffer.from('primary-input'),
      nanoBananaFn: async (options) => {
        seenInputImages = options.inputImages?.map((entry) => ({
          mimeType: entry.mimeType,
          bytes: entry.imageBuffer.length,
        })) || null;
        return {
          buffer: Buffer.from('enhanced-output'),
          contentType: 'image/png',
        };
      },
      uploadInputFn: async () => {},
      signInputFn: async (_supabase, path) => `https://example.com/${path}`,
      geminiConfig: { apiKey: 'test-key', maxTotalInputBytes: 18 * 1024 * 1024 },
    }
  );

  assert.deepEqual(seenInputImages, [
    {
      mimeType: 'image/jpeg',
      bytes: Buffer.byteLength('primary-input'),
    },
  ]);
});

test('prepareEnhancedStartFrameInputImageUrl surfaces an explicit failure when Nano Banana cannot prepare the start frame', async () => {
  const originalError = new Error('rate limited');
  originalError.retryable = true;
  originalError.statusCode = 429;

  await assert.rejects(
    () =>
      __studioServiceTest.prepareEnhancedStartFrameInputImageUrl(
        {},
        {
          id: 'project-1',
          restaurant_id: 'restaurant-1',
          input_image_path: 'restaurant-1/project-1/input.jpg',
        },
        {
          downloadInputFn: async () => Buffer.from('original-input'),
          nanoBananaFn: async () => {
            throw originalError;
          },
          geminiConfig: { apiKey: 'test-key' },
        }
      ),
    (error) => {
      assert.equal(error.code, 'start_frame_prepare_failed');
      assert.equal(error.retryable, true);
      assert.equal(error.statusCode, 429);
      assert.match(error.message, /Failed to prepare Nano Banana start frame image: rate limited/);
      return true;
    }
  );
});

test('prepareEnhancedStartFrameInputImageUrl uses the built-in studio input downloader when no override is provided', async () => {
  const storageCalls = [];
  const signedUrlCalls = [];
  const uploadedAssets = [];

  const signedUrl = await __studioServiceTest.prepareEnhancedStartFrameInputImageUrl(
    {
      storage: {
        from(bucket) {
          return {
            async createSignedUrl(path, expiresIn) {
              signedUrlCalls.push({ bucket, path, expiresIn });
              return {
                data: { signedUrl: `https://signed.example/${path}` },
                error: null,
              };
            },
            async upload(path, buffer, options) {
              uploadedAssets.push({
                bucket,
                path,
                buffer: buffer.toString(),
                contentType: options.contentType,
                upsert: options.upsert,
              });
              return { error: null };
            },
          };
        },
      },
    },
    {
      id: 'project-1',
      restaurant_id: 'restaurant-1',
      input_image_path: 'restaurant-1/project-1/input.jpg',
    },
    {
      fetchFn: async (url) => {
        storageCalls.push(url);
        return {
          ok: true,
          async arrayBuffer() {
            return Buffer.from('original-input');
          },
        };
      },
      nanoBananaFn: async () => ({
        buffer: Buffer.from('enhanced-output'),
        contentType: 'image/png',
      }),
      signInputFn: async (_supabase, path) => `https://example.com/${path}`,
      geminiConfig: { apiKey: 'test-key' },
    }
  );

  assert.equal(
    signedUrl,
    'https://example.com/restaurant-1/project-1/start-frame-input.png'
  );
  assert.deepEqual(signedUrlCalls, [
    {
      bucket: 'studio-inputs',
      path: 'restaurant-1/project-1/input.jpg',
      expiresIn: 60 * 60,
    },
  ]);
  assert.deepEqual(storageCalls, ['https://signed.example/restaurant-1/project-1/input.jpg']);
  assert.deepEqual(uploadedAssets, [
    {
      bucket: 'studio-inputs',
      path: 'restaurant-1/project-1/start-frame-input.png',
      buffer: 'enhanced-output',
      contentType: 'image/png',
      upsert: true,
    },
  ]);
});

function generationsAsList(supabase) {
  return [...supabase.generations.values()];
}
