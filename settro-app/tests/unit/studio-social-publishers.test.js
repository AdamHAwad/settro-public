import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { publishInstagramReel } from '../../src/services/social-publishers/instagram-publisher.js';
import { publishFacebookReel } from '../../src/services/social-publishers/facebook-publisher.js';

function jsonResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    async json() {
      return payload;
    },
    async text() {
      return JSON.stringify(payload);
    },
  };
}

describe('Studio Social Publishers', () => {
  let originalFetch;
  let originalEnv;

  beforeEach(() => {
    originalFetch = global.fetch;
    originalEnv = { ...process.env };
    process.env.STUDIO_INSTAGRAM_POLL_INTERVAL_MS = '0';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = originalEnv;
  });

  it('publishes Instagram reels after IN_PROGRESS -> FINISHED container states', async () => {
    const calls = [];
    const queue = [
      jsonResponse({ id: 'creation_1' }),
      jsonResponse({ status_code: 'IN_PROGRESS' }),
      jsonResponse({ status_code: 'FINISHED' }),
      jsonResponse({ id: 'ig_post_1' }),
      jsonResponse({ permalink: 'https://instagram.com/reel/ig_post_1/' }),
    ];

    global.fetch = async (url, options = {}) => {
      calls.push({ url, options });
      const next = queue.shift();
      if (!next) throw new Error('Unexpected fetch call');
      return next;
    };

    const result = await publishInstagramReel({
      instagramAccountId: 'ig_123',
      accessToken: 'token',
      videoUrl: 'https://cdn.example.com/video.mp4',
      caption: 'DM to order',
    });

    assert.strictEqual(result.postId, 'ig_post_1');
    assert.strictEqual(result.permalink, 'https://instagram.com/reel/ig_post_1/');
    assert.strictEqual(calls.length, 5);
  });

  it('fails Instagram publish on ERROR container status', async () => {
    const queue = [
      jsonResponse({ id: 'creation_2' }),
      jsonResponse({ status_code: 'ERROR' }),
    ];

    global.fetch = async () => {
      const next = queue.shift();
      if (!next) throw new Error('Unexpected fetch call');
      return next;
    };

    await assert.rejects(
      () =>
        publishInstagramReel({
          instagramAccountId: 'ig_123',
          accessToken: 'token',
          videoUrl: 'https://cdn.example.com/video.mp4',
          caption: 'DM to order',
        }),
      /container failed/
    );
  });

  it('uses graph.instagram.com + Bearer auth for native Instagram tokens', async () => {
    const calls = [];
    const queue = [
      jsonResponse({ id: 'creation_native_1' }),
      jsonResponse({ status_code: 'FINISHED' }),
      jsonResponse({ id: 'ig_post_native_1' }),
      jsonResponse({ permalink: 'https://instagram.com/reel/ig_post_native_1/' }),
    ];

    global.fetch = async (url, options = {}) => {
      calls.push({ url, options });
      const next = queue.shift();
      if (!next) throw new Error('Unexpected fetch call');
      return next;
    };

    const nativeToken = 'IGQVJnativeTokenExample';
    const result = await publishInstagramReel({
      instagramAccountId: 'ig_native_123',
      accessToken: nativeToken,
      videoUrl: 'https://cdn.example.com/video.mp4',
      caption: 'DM to order',
    });

    assert.strictEqual(result.postId, 'ig_post_native_1');
    assert.strictEqual(
      result.permalink,
      'https://instagram.com/reel/ig_post_native_1/'
    );
    assert.match(String(calls[0].url), /^https:\/\/graph\.instagram\.com\//);
    assert.strictEqual(calls[0].options.headers.Authorization, `Bearer ${nativeToken}`);
    assert.ok(!String(calls[0].url).includes('access_token='));
  });

  it('treats IGAA-prefixed token as native Instagram token', async () => {
    const calls = [];
    const queue = [
      jsonResponse({ id: 'creation_native_2' }),
      jsonResponse({ status_code: 'FINISHED' }),
      jsonResponse({ id: 'ig_post_native_2' }),
      jsonResponse({ permalink: 'https://instagram.com/reel/ig_post_native_2/' }),
    ];

    global.fetch = async (url, options = {}) => {
      calls.push({ url, options });
      const next = queue.shift();
      if (!next) throw new Error('Unexpected fetch call');
      return next;
    };

    const nativeToken = 'IGAAXnExampleToken';
    const result = await publishInstagramReel({
      instagramAccountId: 'ig_native_456',
      accessToken: nativeToken,
      videoUrl: 'https://cdn.example.com/video.mp4',
      caption: 'DM to order',
    });

    assert.strictEqual(result.postId, 'ig_post_native_2');
    assert.strictEqual(
      result.permalink,
      'https://instagram.com/reel/ig_post_native_2/'
    );
    assert.match(String(calls[0].url), /^https:\/\/graph\.instagram\.com\//);
    assert.strictEqual(calls[0].options.headers.Authorization, `Bearer ${nativeToken}`);
  });

  it('publishes Facebook reels through start/upload/finish phases', async () => {
    const queue = [
      jsonResponse({ video_id: 'fb_vid_1', upload_url: 'https://upload.example.com' }),
      jsonResponse({ success: true }),
      jsonResponse({ post_id: 'fb_post_1' }),
      jsonResponse({ permalink_url: 'https://facebook.com/reel/fb_post_1' }),
    ];

    global.fetch = async () => {
      const next = queue.shift();
      if (!next) throw new Error('Unexpected fetch call');
      return next;
    };

    const result = await publishFacebookReel({
      facebookPageId: 'page_123',
      accessToken: 'token',
      videoUrl: 'https://cdn.example.com/video.mp4',
      caption: 'DM to order',
    });

    assert.strictEqual(result.mediaId, 'fb_vid_1');
    assert.strictEqual(result.postId, 'fb_post_1');
    assert.strictEqual(result.permalink, 'https://facebook.com/reel/fb_post_1');
  });

  it('returns actionable connection error when Facebook is not connected', async () => {
    await assert.rejects(
      () =>
        publishFacebookReel({
          facebookPageId: '',
          accessToken: '',
          videoUrl: 'https://cdn.example.com/video.mp4',
          caption: 'DM to order',
        }),
      /Facebook is not connected/
    );
  });
});
