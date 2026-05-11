import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyReplicateProviderError,
  isFallbackEligibleReplicateError,
  REPLICATE_PROVIDER_NAME,
  ReplicateSeedanceVideoProvider,
} from '../../src/services/video-providers/replicate-seedance-provider.js';

describe('Studio Replicate Seedance Provider', () => {
  let originalEnv;
  let originalFetch;

  beforeEach(() => {
    originalEnv = { ...process.env };
    originalFetch = global.fetch;
    process.env.STUDIO_REPLICATE_API_TOKEN = 'r8_test';
    process.env.STUDIO_REPLICATE_SEEDANCE_VERSION = 'ver-seedance-1';
    process.env.STUDIO_REPLICATE_WAIT_SECONDS = '10';
    process.env.STUDIO_REPLICATE_CANCEL_AFTER = '5m';
    process.env.STUDIO_REPLICATE_CREATE_RETRIES = '1';
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('serializes createTask requests against the pinned Replicate version', async () => {
    const provider = new ReplicateSeedanceVideoProvider();
    const calls = [];

    global.fetch = mock.fn(async (url, options = {}) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({
        id: 'pred-1',
        status: 'starting',
      }), { status: 200 });
    });

    const task = await provider.createTask({
      modelAlias: 'seedance_latest',
      prompt: 'Replicate storyboard prompt',
      inputImageUrl: 'https://example.com/input.png',
      durationSeconds: 9,
      aspectRatio: '9:16',
      resolution: '720p',
      generateAudio: true,
    });

    assert.equal(task.provider, REPLICATE_PROVIDER_NAME);
    assert.equal(task.externalTaskId, 'pred-1');
    assert.equal(task.resolvedModelId, 'bytedance/seedance-2.0:ver-seedance-1');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.replicate.com/v1/predictions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer r8_test');
    assert.equal(calls[0].options.headers.Prefer, 'wait=10');
    assert.equal(calls[0].options.headers['Cancel-After'], '5m');
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      version: 'ver-seedance-1',
      input: {
        prompt: 'Replicate storyboard prompt',
        image: 'https://example.com/input.png',
        duration: 9,
        aspect_ratio: '9:16',
        resolution: '720p',
        generate_audio: true,
      },
    });
  });

  it('maps processing, success, missing output, and cancel operations', async () => {
    const provider = new ReplicateSeedanceVideoProvider();
    const calls = [];

    global.fetch = mock.fn(async (url) => {
      calls.push(url);

      if (url.endsWith('/predictions/pred-processing')) {
        return new Response(JSON.stringify({
          id: 'pred-processing',
          status: 'processing',
        }), { status: 200 });
      }

      if (url.endsWith('/predictions/pred-success')) {
        return new Response(JSON.stringify({
          id: 'pred-success',
          status: 'succeeded',
          output: 'https://replicate.delivery/final.mp4',
        }), { status: 200 });
      }

      if (url.endsWith('/predictions/pred-missing-output')) {
        return new Response(JSON.stringify({
          id: 'pred-missing-output',
          status: 'succeeded',
          output: null,
        }), { status: 200 });
      }

      if (url.endsWith('/predictions/pred-success/cancel')) {
        return new Response(JSON.stringify({
          id: 'pred-success',
          status: 'canceled',
        }), { status: 200 });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    assert.deepEqual(await provider.getTask('pred-processing'), {
      state: 'processing',
      resultUrl: null,
      error: null,
    });
    assert.deepEqual(await provider.getTask('pred-success'), {
      state: 'succeeded',
      resultUrl: 'https://replicate.delivery/final.mp4',
      error: null,
    });
    assert.deepEqual(await provider.getTask('pred-missing-output'), {
      state: 'failed',
      resultUrl: null,
      error: {
        code: 'replicate_missing_output',
        message: 'Replicate prediction succeeded without an output URL',
        retryable: true,
        fallbackEligible: true,
      },
    });

    await provider.cancelTask('pred-success');
    assert.equal(
      calls.includes('https://api.replicate.com/v1/predictions/pred-success/cancel'),
      true
    );
  });

  it('fails fast when the API token or version is missing', () => {
    delete process.env.STUDIO_REPLICATE_API_TOKEN;
    delete process.env.REPLICATE_API_TOKEN;

    assert.throws(
      () => new ReplicateSeedanceVideoProvider(),
      (error) => error?.code === 'missing_provider_key'
    );

    process.env.STUDIO_REPLICATE_API_TOKEN = 'r8_test';
    delete process.env.STUDIO_REPLICATE_SEEDANCE_VERSION;

    assert.throws(
      () => new ReplicateSeedanceVideoProvider(),
      (error) => error?.code === 'missing_seedance_version'
    );
  });

  it('classifies retryable and non-retryable Replicate errors explicitly', () => {
    const retryable = classifyReplicateProviderError({
      statusCode: 429,
      message: 'try again later',
    });
    const nonRetryable = classifyReplicateProviderError({
      statusCode: 422,
      message: 'validation failed',
    });

    assert.equal(retryable.retryable, true);
    assert.equal(retryable.fallbackEligible, true);
    assert.equal(retryable.code, 'replicate_429');
    assert.equal(nonRetryable.retryable, false);
    assert.equal(nonRetryable.fallbackEligible, false);
    assert.equal(nonRetryable.code, 'replicate_422');
  });

  it('does not mark 400/422 validation failures as Atlas-fallback eligible', () => {
    assert.equal(
      isFallbackEligibleReplicateError({
        statusCode: 400,
        message: 'bad request',
      }),
      false
    );
    assert.equal(
      isFallbackEligibleReplicateError({
        statusCode: 422,
        message: 'schema validation failed',
      }),
      false
    );
    assert.equal(
      isFallbackEligibleReplicateError({
        message: 'Provider failed with E6716',
        retryable: true,
      }),
      true
    );
  });
});
