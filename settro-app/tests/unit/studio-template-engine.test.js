import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildAtlasSedeoTaskInput,
  buildShotPromptPayload,
  buildRuntimePromptPayload,
  buildStoredPromptEnvelope,
  DEFAULT_STUDIO_TEMPLATE_ID,
  extractTemplateIdFromPrompt,
  getStoryboardDurationSeconds,
  listStudioTemplateSummaries,
  getStudioTemplate,
  renderProviderPromptFromPayload,
} from '../../src/services/studio-template-engine.js';

test('Studio template engine falls back to default template for invalid ids', () => {
  const template = getStudioTemplate('not-a-real-template');
  assert.equal(template.id, DEFAULT_STUDIO_TEMPLATE_ID);
});

test('Studio template engine stores and recovers template id from JSON envelope', () => {
  const prompt = buildStoredPromptEnvelope('wok_toss_motion');
  const recoveredTemplateId = extractTemplateIdFromPrompt(prompt);
  assert.equal(recoveredTemplateId, 'wok_toss_motion');
});

test('Studio runtime prompt payload enforces no-visible-face constraints', () => {
  const payload = buildRuntimePromptPayload({
    templateId: 'chef_hands_prep',
    restaurantName: 'Settro Kitchen',
    projectId: 'project-123',
  });

  assert.equal(payload.format_constraints.visible_faces, 'forbidden');
  assert.equal(payload.format_constraints.human_visibility, 'hands_or_forearms_only');
  assert.ok(
    payload.hard_safety_rules.some((rule) => String(rule).toLowerCase().includes('do not show human faces'))
  );
  assert.equal(payload.schema, 'settro.studio.prompt.v4');
});

test('Studio runtime prompt payload excludes caption/overlay fields and enforces anti-text negatives', () => {
  const payload = buildRuntimePromptPayload({
    templateId: 'steam_sizzle_closeup',
    restaurantName: 'Settro Kitchen',
    projectId: 'project-456',
  });

  assert.equal(payload.brand_context.call_to_action_caption, undefined);
  assert.equal(payload.brand_context.overlay_text_reference, undefined);
  assert.ok(
    payload.hard_safety_rules.some((rule) => String(rule).toLowerCase().includes('no readable letters'))
  );
  assert.ok(payload.negative_prompt.includes('text'));
  assert.ok(payload.negative_prompt.includes('watermark'));
  assert.equal(payload.prompt_recipe_version, 'appetite_v1');
  assert.equal(payload.psychology_objective, 'hunger_stimulation_and_dm_intent');
  assert.deepEqual(payload.evidence_priority, [
    'ready_to_eat',
    'consumption_simulation',
    'thermal_motion',
    'freshness_gloss',
    'vivid_realistic_color',
  ]);
  assert.ok(Array.isArray(payload.risk_flags));
  assert.ok(payload.risk_flags.length > 0);
});

test('All template storyboards sum to exactly 9 seconds', () => {
  const templates = listStudioTemplateSummaries();
  for (const template of templates) {
    const seconds = getStoryboardDurationSeconds(template.storyboard.shots);
    assert.equal(Number(seconds.toFixed(1)), 9.0);
  }
});

test('Shot prompt payload targets a single storyboard shot with strict textlessness', () => {
  const runtime = buildRuntimePromptPayload({
    templateId: 'wok_toss_motion',
    restaurantName: 'Settro Kitchen',
    projectId: 'project-789',
  });
  const shotPayload = buildShotPromptPayload({
    runtimePayload: runtime,
    shotIndex: 1,
    retryIndex: 0,
  });

  assert.equal(shotPayload.shot_index, 2);
  assert.equal(shotPayload.shot_count, 3);
  assert.equal(shotPayload.shot.textlessness_priority, 'strict');
});

test('Provider prompt rendering is compact and preserves hard no-text/no-face rules', () => {
  const runtime = buildRuntimePromptPayload({
    templateId: 'steam_sizzle_closeup',
    restaurantName: 'Settro Kitchen',
    projectId: 'project-999',
  });
  const shotPayload = buildShotPromptPayload({
    runtimePayload: runtime,
    shotIndex: 1,
    retryIndex: 0,
  });

  const prompt = renderProviderPromptFromPayload(shotPayload);
  const lower = prompt.toLowerCase();

  assert.ok(prompt.length <= 2500);
  assert.ok(lower.includes('no readable text'));
  assert.ok(lower.includes('no human faces'));
  assert.ok(lower.includes('shot: 2/3'));
});

test('Provider prompt rendering trims negatives to stay under configured limit', () => {
  const runtime = buildRuntimePromptPayload({
    templateId: 'wok_toss_motion',
    restaurantName: 'Settro Kitchen',
    projectId: 'project-1000',
  });
  const shotPayload = buildShotPromptPayload({
    runtimePayload: runtime,
    shotIndex: 2,
    retryIndex: 1,
  });

  const originalLimit = process.env.STUDIO_PROVIDER_PROMPT_MAX_CHARS;
  process.env.STUDIO_PROVIDER_PROMPT_MAX_CHARS = '450';
  try {
    const prompt = renderProviderPromptFromPayload(shotPayload);
    assert.ok(prompt.length <= 450);
    assert.ok(prompt.toLowerCase().includes('hard rules'));
  } finally {
    if (originalLimit == null) {
      delete process.env.STUDIO_PROVIDER_PROMPT_MAX_CHARS;
    } else {
      process.env.STUDIO_PROVIDER_PROMPT_MAX_CHARS = originalLimit;
    }
  }
});

test('Atlas Sedeo task input folds the full storyboard into one 9-second prompt', () => {
  const runtime = buildRuntimePromptPayload({
    templateId: 'steam_sizzle_closeup',
    restaurantName: 'Settro Kitchen',
    projectId: 'project-2000',
  });

  const taskInput = buildAtlasSedeoTaskInput({
    runtimePayload: runtime,
    retryIndex: 0,
  });

  assert.equal(taskInput.durationSeconds, 9);
  assert.equal(taskInput.aspectRatio, '9:16');
  assert.equal(taskInput.resolution, '720p');
  assert.equal(taskInput.generateAudio, true);
  assert.equal(taskInput.watermark, false);
  assert.ok(taskInput.prompt.length <= 2400);
  assert.ok(taskInput.prompt.toLowerCase().includes('no readable text'));
  assert.ok(taskInput.prompt.toLowerCase().includes('no faces'));
  assert.ok(taskInput.prompt.includes('Beat 1'));
  assert.ok(taskInput.prompt.includes('Beat 2'));
  assert.ok(taskInput.prompt.includes('Beat 3'));
});

test('Atlas prompt clamping preserves hard safety rules under retry and tight limits', () => {
  const runtime = buildRuntimePromptPayload({
    templateId: 'sauce_drizzle_finish',
    restaurantName: 'Settro Kitchen',
    projectId: 'project-tight-limits',
  });

  const taskInput = buildAtlasSedeoTaskInput({
    runtimePayload: runtime,
    retryIndex: 1,
    promptMaxChars: 260,
  });

  const mainLower = taskInput.prompt.toLowerCase();
  assert.ok(taskInput.prompt.length <= 260);
  assert.ok(mainLower.includes('no readable text'));
  assert.ok(mainLower.includes('no faces'));
  assert.ok(mainLower.includes('retry focus'));
});
