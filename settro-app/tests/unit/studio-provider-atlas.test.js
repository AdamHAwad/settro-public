import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  AtlasSedeoVideoProvider,
  ATLAS_PROVIDER_NAME,
} from '../../src/services/video-providers/atlas-sedeo-provider.js';

function createArrayBuffer(value) {
  return new Uint8Array(Buffer.from(value)).buffer;
}

describe('Studio Atlas Sedeo Provider', () => {
  let originalEnv;
  let originalFetch;

  function createTestLogger() {
    return {
      debug: mock.fn(() => {}),
      info: mock.fn(() => {}),
      warn: mock.fn(() => {}),
      error: mock.fn(() => {}),
    };
  }

  beforeEach(() => {
    originalEnv = { ...process.env };
    originalFetch = global.fetch;
    process.env.ATLASCLOUD_AUTH_TOKEN = 'atlas-token';
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('serializes uploadMedia and create task requests with Atlas API-key auth per the public Seedance 2.0 contract', async () => {
    const provider = new AtlasSedeoVideoProvider();
    const fetchCalls = [];

    global.fetch = mock.fn(async (url, options = {}) => {
      fetchCalls.push({ url, options });

      if (url === 'https://example.com/input.png') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/png' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        const file = options.body.get('file');
        assert.equal(options.headers.Authorization, 'Bearer apikey-atlas-token');
        assert.equal(options.headers['X-Account-ID'], undefined);
        assert.equal(file.name, 'input.png');
        assert.equal(file.type, 'image/png');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { url: 'https://atlas.example/uploaded/input.png' },
          }),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
        assert.equal(options.headers.Authorization, 'Bearer apikey-atlas-token');
        assert.equal(options.headers['X-Account-ID'], undefined);
        const body = JSON.parse(options.body);
        assert.deepEqual(body, {
          model: 'bytedance/seedance-2.0/image-to-video',
          image: 'https://atlas.example/uploaded/input.png',
          prompt: 'Atlas storyboard prompt',
          resolution: '1080p',
          ratio: '9:16',
          duration: 9,
          generate_audio: true,
          watermark: false,
          return_last_frame: false,
        });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'atlas-task-123',
            status: 'processing',
            outputs: [],
          }),
        };
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const task = await provider.createTask({
      modelAlias: 'kling_latest',
      prompt: 'Atlas storyboard prompt',
      inputImageUrl: 'https://example.com/input.png',
      durationSeconds: 9,
      aspectRatio: '9:16',
      resolution: '1080p',
      generateAudio: true,
    });

    assert.equal(task.provider, ATLAS_PROVIDER_NAME);
    assert.equal(task.externalTaskId, 'atlas-task-123');
    assert.equal(task.resolvedModelId, 'bytedance/seedance-2.0/image-to-video');
    assert.equal(fetchCalls.length, 3);
    assert.equal(fetchCalls[0].options.headers?.Authorization, undefined);
  });

  it('sends Atlas JWT auth with X-Account-ID when the account id is configured', async () => {
    process.env.ATLASCLOUD_AUTH_TOKEN = 'header.payload.signature';
    process.env.ATLASCLOUD_ACCOUNT_ID = 'acct_123';
    const provider = new AtlasSedeoVideoProvider();

    global.fetch = mock.fn(async (url, options = {}) => {
      if (url === 'https://example.com/input.jpg') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/jpeg' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        assert.equal(options.headers.Authorization, 'Bearer header.payload.signature');
        assert.equal(options.headers['X-Account-ID'], 'acct_123');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { url: 'https://atlas.example/uploaded/input.jpg' },
          }),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
        assert.equal(options.headers.Authorization, 'Bearer header.payload.signature');
        assert.equal(options.headers['X-Account-ID'], 'acct_123');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'atlas-task-jwt',
            status: 'processing',
            outputs: [],
          }),
        };
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const task = await provider.createTask({
      modelAlias: 'seedance_latest',
      prompt: 'Atlas storyboard prompt',
      inputImageUrl: 'https://example.com/input.jpg',
    });

    assert.equal(task.externalTaskId, 'atlas-task-jwt');
  });

  it('logs the Atlas createTask payload and skips submission when dry run mode is enabled', async () => {
    const testLogger = createTestLogger();
    const provider = new AtlasSedeoVideoProvider({ logger: testLogger });
    const fetchCalls = [];
    process.env.STUDIO_ATLAS_DRY_RUN = 'true';

    global.fetch = mock.fn(async (url, options = {}) => {
      fetchCalls.push({ url, options });

      if (url === 'https://example.com/input.png') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/png' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { url: 'https://atlas.example/uploaded/input.png' },
          }),
        };
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    await assert.rejects(
      () => provider.createTask({
        modelAlias: 'seedance_latest',
        prompt: '  Atlas storyboard prompt  ',
        inputImageUrl: 'https://example.com/input.png',
        durationSeconds: 9,
        aspectRatio: '9:16',
        generateAudio: true,
      }),
      (error) =>
        error?.retryable === false &&
        error?.code === 'atlas_dry_run_enabled' &&
        /dry run enabled/i.test(String(error?.message || ''))
    );

    assert.equal(fetchCalls.length, 2);
    assert.equal(testLogger.info.mock.callCount(), 1);
    const [message, meta] = testLogger.info.mock.calls[0].arguments;
    assert.match(message, /ATLAS_SEDEO_DRY_RUN/i);
    assert.equal(meta.phase, 'create_task_dry_run');
    assert.equal(meta.dryRunTag, 'ATLAS_SEDEO_DRY_RUN');
    assert.equal(meta.dryRunEnv, 'STUDIO_ATLAS_DRY_RUN');
    assert.equal(meta.requestedModelId, 'bytedance/seedance-2.0/image-to-video');
    assert.equal(meta.uploadedInputUrl, 'https://atlas.example/uploaded/input.png');
    assert.deepEqual(meta.requestBody, {
      model: 'bytedance/seedance-2.0/image-to-video',
      image: 'https://atlas.example/uploaded/input.png',
      prompt: 'Atlas storyboard prompt',
      resolution: '720p',
      ratio: '9:16',
      duration: 9,
      generate_audio: true,
      watermark: false,
      return_last_frame: false,
    });
  });

  it('maps processing and completed task states and prefers mp4 outputs from the prediction endpoint', async () => {
    const provider = new AtlasSedeoVideoProvider();
    let callCount = 0;

    global.fetch = mock.fn(async (url) => {
      assert.equal(url, 'https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-1');
      callCount += 1;
      if (callCount === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: 'atlas-task-1',
              status: 'processing',
              outputs: [],
            },
          }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            id: 'atlas-task-1',
            status: 'completed',
            outputs: [
              'https://atlas.example/preview.jpg',
              'https://atlas.example/final.mp4',
            ],
          },
        }),
      };
    });

    const processing = await provider.getTask('atlas-task-1');
    const completed = await provider.getTask('atlas-task-1');

    assert.deepEqual(processing, { state: 'processing', resultUrl: null, error: null });
    assert.deepEqual(completed, {
      state: 'succeeded',
      resultUrl: 'https://atlas.example/final.mp4',
      error: null,
    });
  });

  it('maps failed and timeout task states', async () => {
    const provider = new AtlasSedeoVideoProvider();
    let callCount = 0;

    global.fetch = mock.fn(async (url) => {
      callCount += 1;
      assert.equal(
        url,
        `https://api.atlascloud.ai/api/v1/model/prediction/atlas-task-${callCount + 1}`
      );
      if (callCount === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 500,
            message: 'generation failed',
            data: {
              id: 'atlas-task-2',
              status: 'failed',
              outputs: [],
              error: 'Atlas generation failed',
              error_code: 'generation_failed',
            },
          }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          message: '',
          data: {
            id: 'atlas-task-3',
            status: 'timeout',
            outputs: [],
            error: 'Atlas timed out',
          },
        }),
      };
    });

    const failed = await provider.getTask('atlas-task-2');
    const timedOut = await provider.getTask('atlas-task-3');

    assert.equal(failed.state, 'failed');
    assert.equal(failed.error.code, 'atlas_generation_failed');
    assert.equal(failed.error.retryable, false);

    assert.equal(timedOut.state, 'timed_out');
    assert.equal(timedOut.error.code, 'atlas_timeout');
    assert.equal(timedOut.error.retryable, true);
  });

  it('treats 429 and 5xx create failures as retryable', async () => {
    const provider = new AtlasSedeoVideoProvider();
    let callCount = 0;

    global.fetch = mock.fn(async (url) => {
      callCount += 1;

      if (url === 'https://example.com/input.jpg') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/jpeg' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            url: 'https://atlas.example/uploaded/input.jpg',
          }),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
        return {
          ok: false,
          status: 429,
          json: async () => ({
            code: 429,
            message: 'Rate limited',
          }),
        };
      }

      return {
        ok: false,
        status: 429,
        json: async () => ({
          code: 429,
          message: 'Rate limited',
        }),
      };
    });

    await assert.rejects(
      () => provider.createTask({
        modelAlias: 'seedance_latest',
        prompt: 'Retry me',
        inputImageUrl: 'https://example.com/input.jpg',
      }),
      (error) => error?.retryable === true && error?.code === 'atlas_429'
    );

    assert.equal(callCount, 3);
  });

  it('fails clearly when Atlas returns success without a task id', async () => {
    const provider = new AtlasSedeoVideoProvider();

    global.fetch = mock.fn(async (url) => {
      if (url === 'https://example.com/input.jpg') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/jpeg' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            url: 'https://atlas.example/uploaded/input.jpg',
          }),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            message: '',
            data: {
              status: 'processing',
              outputs: [],
            },
          }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          message: '',
          data: {
            status: 'processing',
            outputs: [],
          },
        }),
      };
    });

    await assert.rejects(
      () => provider.createTask({
        modelAlias: 'seedance_latest',
        prompt: 'Atlas storyboard prompt',
        inputImageUrl: 'https://example.com/input.jpg',
      }),
      (error) =>
        error?.retryable === false &&
        error?.code === 'atlas_missing_task_id' &&
        /without a task id/i.test(String(error?.message || ''))
    );
  });

  it('accepts nested success payloads when Atlas omits an explicit code field', async () => {
    const provider = new AtlasSedeoVideoProvider();

    global.fetch = mock.fn(async (url) => {
      if (url === 'https://example.com/input.jpg') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/jpeg' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            url: 'https://atlas.example/uploaded/input.jpg',
          }),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            message: 'success',
            data: {
              id: 'atlas-task-success-message',
              status: 'processing',
              outputs: [],
            },
          }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          message: 'success',
          data: {
            id: 'atlas-task-success-message',
            status: 'processing',
            outputs: [],
          },
        }),
      };
    });

    const task = await provider.createTask({
      modelAlias: 'seedance_latest',
      prompt: 'Atlas storyboard prompt',
      inputImageUrl: 'https://example.com/input.jpg',
    });

    assert.equal(task.externalTaskId, 'atlas-task-success-message');
    assert.equal(task.provider, ATLAS_PROVIDER_NAME);
  });

  it('accepts Atlas task creation when the HTTP status is wrong but the response envelope contains a task id', async () => {
    const testLogger = createTestLogger();
    const provider = new AtlasSedeoVideoProvider({ logger: testLogger });

    global.fetch = mock.fn(async (url) => {
      if (url === 'https://example.com/input.jpg') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/jpeg' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            url: 'https://atlas.example/uploaded/input.jpg',
          }),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
        return {
          ok: false,
          status: 502,
          json: async () => ({
            code: 200,
            message: 'success',
            data: {
              id: 'atlas-task-http-mismatch',
              status: 'processing',
              outputs: [],
            },
          }),
        };
      }

      return {
        ok: false,
        status: 502,
        json: async () => ({
          code: 200,
          message: 'success',
          data: {
            id: 'atlas-task-http-mismatch',
            status: 'processing',
            outputs: [],
          },
        }),
      };
    });

    const task = await provider.createTask({
      modelAlias: 'seedance_latest',
      prompt: 'Atlas storyboard prompt',
      inputImageUrl: 'https://example.com/input.jpg',
    });

    assert.equal(task.externalTaskId, 'atlas-task-http-mismatch');
    assert.equal(task.provider, ATLAS_PROVIDER_NAME);
    assert.equal(testLogger.warn.mock.callCount(), 1);
    const [message, meta] = testLogger.warn.mock.calls[0].arguments;
    assert.match(message, /createTask returned a success envelope with a non-2xx HTTP status/i);
    assert.equal(meta.phase, 'create_task');
    assert.equal(meta.httpStatus, 502);
    assert.equal(meta.httpOk, false);
    assert.equal(meta.responseCode, 200);
    assert.equal(meta.taskId, 'atlas-task-http-mismatch');
    assert.equal(meta.taskStatus, 'processing');
    assert.equal(meta.topLevelMessage, 'success');
    assert.deepEqual(meta.payloadKeys, ['id', 'outputs', 'status']);
  });

  it('fails clearly and logs diagnostics when Atlas getTask omits status from a success envelope', async () => {
    const testLogger = createTestLogger();
    const provider = new AtlasSedeoVideoProvider({ logger: testLogger });

    global.fetch = mock.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({
        code: 200,
        message: 'success',
        data: {
          id: 'atlas-task-missing-status',
          outputs: [],
        },
      }),
    }));

    await assert.rejects(
      () => provider.getTask('atlas-task-missing-status'),
      (error) =>
        error?.retryable === false &&
        error?.code === 'atlas_missing_task_status' &&
        /missing from a successful response/i.test(String(error?.message || ''))
    );

    assert.equal(testLogger.error.mock.callCount(), 1);
    const [message, meta] = testLogger.error.mock.calls[0].arguments;
    assert.match(message, /getTask response is missing a task status/i);
    assert.equal(meta.phase, 'get_task');
    assert.equal(meta.httpStatus, 502);
    assert.equal(meta.httpOk, false);
    assert.equal(meta.responseCode, 200);
    assert.equal(meta.taskId, 'atlas-task-missing-status');
    assert.equal(meta.taskStatus, null);
    assert.equal(meta.topLevelMessage, 'success');
    assert.deepEqual(meta.payloadKeys, ['id', 'outputs']);
  });

  it('accepts uploadMedia responses that return data.download_url', async () => {
    const provider = new AtlasSedeoVideoProvider();

    global.fetch = mock.fn(async (url) => {
      if (url === 'https://example.com/input.jpg') {
        return {
          ok: true,
          status: 200,
          headers: {
            get(name) {
              return name === 'content-type' ? 'image/jpeg' : null;
            },
          },
          arrayBuffer: async () => createArrayBuffer('input-image'),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/uploadMedia') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            message: 'success',
            data: {
              type: 'image',
              download_url: 'https://atlas.example/uploaded/from-download-url.jpg',
              filename: 'from-download-url.jpg',
              size: 12345,
            },
          }),
        };
      }

      if (url === 'https://api.atlascloud.ai/api/v1/model/generateVideo') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            message: '',
            data: {
              id: 'atlas-task-upload-download-url',
              status: 'processing',
              outputs: [],
            },
          }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          message: '',
          data: {
            id: 'atlas-task-upload-download-url',
            status: 'processing',
            outputs: [],
          },
        }),
      };
    });

    const task = await provider.createTask({
      modelAlias: 'seedance_latest',
      prompt: 'Atlas storyboard prompt',
      inputImageUrl: 'https://example.com/input.jpg',
    });

    assert.equal(task.externalTaskId, 'atlas-task-upload-download-url');
    assert.equal(task.provider, ATLAS_PROVIDER_NAME);
  });
});
