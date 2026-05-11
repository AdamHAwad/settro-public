import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';
import { KieVideoProvider } from '../../src/services/video-providers/kie-provider.js';

describe('Studio KIE Provider', () => {
  let originalEnv;
  let originalFetch;

  beforeEach(() => {
    originalEnv = { ...process.env };
    originalFetch = global.fetch;
    process.env.KIE_API_KEY = 'test-key';
    delete process.env.SEEDANCE_MODEL_ID;
    delete process.env.KLING_MODEL_ID;
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('falls back seedance_latest alias to Kling when Seedance model id is unavailable', () => {
    const provider = new KieVideoProvider();
    const resolved = provider.resolveModel('seedance_latest');

    assert.strictEqual(resolved.modelAlias, 'seedance_latest');
    assert.ok(
      resolved.resolvedModelId.includes('kling-3.0') ||
        resolved.resolvedModelId.includes('kling-2.6'),
      'Expected Seedance alias to resolve to Kling fallback model id'
    );
  });

  it('uses configured Seedance model id when provided', () => {
    process.env.SEEDANCE_MODEL_ID = 'seedance-2.0/image-to-video';
    const provider = new KieVideoProvider();
    const resolved = provider.resolveModel('seedance_latest');

    assert.strictEqual(resolved.resolvedModelId, 'seedance-2.0/image-to-video');
  });

  it('uses configured Kling model id for kling_latest alias', () => {
    process.env.KLING_MODEL_ID = 'kling-3.0/custom';
    const provider = new KieVideoProvider();
    const resolved = provider.resolveModel('kling_latest');

    assert.strictEqual(resolved.modelAlias, 'kling_latest');
    assert.strictEqual(resolved.resolvedModelId, 'kling-3.0/custom');
  });

  it('canonicalizes legacy Kling 3.0 image-to-video id to kling-3.0/video first', () => {
    process.env.KLING_MODEL_ID = 'kling-3.0/image-to-video';
    const provider = new KieVideoProvider();
    const candidates = provider.resolveModelCandidates('kling_latest');

    assert.strictEqual(candidates[0], 'kling-3.0/video');
    assert.ok(candidates.includes('kling-3.0/image-to-video'));
  });

  it('builds Kling 3.0 video payload with required mode and explicit single-shot', () => {
    process.env.KLING_MODEL_ID = 'kling-3.0/video';
    process.env.KLING_3_MODE = 'pro';
    const provider = new KieVideoProvider();
    const payload = provider.buildCreateTaskPayload({
      modelAlias: 'kling_latest',
      resolvedModelId: 'kling-3.0/video',
      prompt: 'test prompt',
      inputImageUrl: 'https://example.com/input.jpg',
      durationSeconds: 5,
      sound: false,
      aspectRatio: '9:16',
      negativePrompt: ['text', 'watermark'],
    });

    assert.strictEqual(payload.requestBody.input.mode, 'pro');
    assert.strictEqual(payload.requestBody.input.multi_shots, false);
    assert.strictEqual(payload.requestBody.input.aspect_ratio, '9:16');
    assert.strictEqual(payload.requestBody.input.duration, '5');
    assert.deepStrictEqual(payload.requestBody.input.image_urls, ['https://example.com/input.jpg']);
    assert.ok(!('negative_prompt' in payload.requestBody.input));
  });

  it('builds capability-aware payload with 9:16 and negative prompt for legacy kling image-to-video models', () => {
    process.env.KLING_MODEL_ID = 'kling-3.0/image-to-video';
    const provider = new KieVideoProvider();
    const payload = provider.buildCreateTaskPayload({
      modelAlias: 'kling_latest',
      resolvedModelId: 'kling-3.0/image-to-video',
      prompt: 'test prompt',
      inputImageUrl: 'https://example.com/input.jpg',
      durationSeconds: 5,
      sound: false,
      aspectRatio: '9:16',
      negativePrompt: ['text', 'watermark'],
    });

    assert.strictEqual(payload.requestBody.input.aspect_ratio, '9:16');
    assert.strictEqual(payload.requestBody.input.duration, '5');
    assert.strictEqual(payload.requestBody.input.negative_prompt, 'text, watermark');
    assert.deepStrictEqual(payload.requestBody.input.image_urls, ['https://example.com/input.jpg']);
  });

  it('builds Kling 3.0 native multi-shot payload with 3x3s shots', () => {
    process.env.KLING_MODEL_ID = 'kling-3.0/video';
    process.env.KLING_3_MODE = 'std';
    const provider = new KieVideoProvider();
    const payload = provider.buildCreateTaskPayload({
      modelAlias: 'kling_latest',
      resolvedModelId: 'kling-3.0/video',
      prompt: 'Main continuity prompt',
      inputImageUrl: 'https://example.com/input.jpg',
      durationSeconds: 9,
      sound: false,
      aspectRatio: '9:16',
      multiShots: true,
      multiPrompt: [
        { prompt: 'Shot one', duration: 3 },
        { prompt: 'Shot two', duration: 3 },
        { prompt: 'Shot three', duration: 3 },
      ],
    });

    assert.strictEqual(payload.requestBody.input.mode, 'std');
    assert.strictEqual(payload.requestBody.input.multi_shots, true);
    assert.strictEqual(payload.requestBody.input.sound, true);
    assert.strictEqual(payload.requestBody.input.duration, '9');
    assert.strictEqual(payload.requestBody.input.aspect_ratio, '9:16');
    assert.deepStrictEqual(payload.requestBody.input.image_urls, ['https://example.com/input.jpg']);
    assert.deepStrictEqual(payload.requestBody.input.multi_prompt, [
      { prompt: 'Shot one', duration: 3 },
      { prompt: 'Shot two', duration: 3 },
      { prompt: 'Shot three', duration: 3 },
    ]);
  });

  it('filters model candidates by required capabilities when requested', () => {
    process.env.KLING_MODEL_ID = 'kling-v2-5-turbo-image-to-video-pro';
    const provider = new KieVideoProvider();
    const candidates = provider.resolveModelCandidatesForRequest('kling_latest', {
      durationSeconds: 5,
      requiredCapabilities: {
        supportsNegativePrompt: true,
      },
    });

    assert.ok(candidates.length > 0);
    assert.ok(
      candidates.every((candidate) => provider.getModelCapabilities(candidate).supportsNegativePrompt),
      'Expected candidates to satisfy supportsNegativePrompt capability'
    );
  });

  it('retries with fallback model id when provider rejects configured model id', async () => {
    process.env.KLING_MODEL_ID = 'kling-3.0/image-to-video';
    const provider = new KieVideoProvider();
    const modelCandidates = provider.resolveModelCandidates('kling_latest');
    assert.ok(modelCandidates.length > 1, 'Expected multiple model candidates for fallback behavior');

    let callCount = 0;
    global.fetch = mock.fn(async (_url, options) => {
      callCount += 1;
      const body = JSON.parse(options.body);

      if (callCount === 1) {
        assert.strictEqual(body.model, modelCandidates[0]);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 422,
            msg: 'The model name you specified is not supported',
            data: null,
          }),
        };
      }

      assert.strictEqual(body.model, modelCandidates[1]);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: { taskId: 'task-123' },
        }),
      };
    });

    const result = await provider.createTask({
      modelAlias: 'kling_latest',
      prompt: 'test prompt',
      inputImageUrl: 'https://example.com/input.jpg',
      durationSeconds: 10,
      sound: false,
    });

    assert.strictEqual(callCount, 2);
    assert.strictEqual(result.externalTaskId, 'task-123');
    assert.strictEqual(result.resolvedModelId, modelCandidates[1]);
  });

  it('throws non-retryable error when all model candidates are unsupported', async () => {
    process.env.KLING_MODEL_ID = 'kling-3.0/image-to-video';
    const provider = new KieVideoProvider();

    global.fetch = mock.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        code: 422,
        msg: 'The model name you specified is not supported',
      }),
    }));

    await assert.rejects(
      async () => provider.createTask({
        modelAlias: 'kling_latest',
        prompt: 'test prompt',
        inputImageUrl: 'https://example.com/input.jpg',
        durationSeconds: 10,
        sound: false,
      }),
      (error) => error?.retryable === false && error?.code === 'kie_422'
    );
  });

  it('stops polling when the elapsed timeout budget is exhausted', async () => {
    const provider = new KieVideoProvider();
    let getTaskCalls = 0;

    provider.getTask = async () => {
      getTaskCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { state: 'processing', resultUrl: null, error: null };
    };

    const startedAt = Date.now();
    const result = await provider.waitForResult('task-123', {
      maxAttempts: 10,
      pollIntervalMs: 50,
      timeoutMs: 15,
    });

    assert.strictEqual(result.state, 'timed_out');
    assert.strictEqual(getTaskCalls, 1);
    assert.ok(Date.now() - startedAt < 100, 'Expected elapsed timeout budget to end polling quickly');
  });

  it('fails fast when task creation starts after the generation deadline', async () => {
    const provider = new KieVideoProvider();
    let fetchCalls = 0;

    global.fetch = async () => {
      fetchCalls += 1;
      throw new Error('fetch should not be called when deadline is already expired');
    };

    await assert.rejects(
      async () => provider.createTask({
        modelAlias: 'kling_latest',
        prompt: 'test prompt',
        inputImageUrl: 'https://example.com/input.jpg',
        durationSeconds: 10,
        sound: false,
        deadlineAt: Date.now() - 1,
      }),
      (error) => error?.retryable === true && error?.code === 'provider_timeout'
    );

    assert.strictEqual(fetchCalls, 0);
  });
});
