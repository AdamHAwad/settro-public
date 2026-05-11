import { describe, it } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import {
  composeOverlayVideoFromBuffer,
  normalizeVideoBufferToVertical,
  probeVideoBuffer,
  normalizeOverlayStyle,
  sanitizeOverlayText,
  getDefaultOverlayStyle,
  isOcrFilterUnavailableError,
  trimVideoBuffer,
} from '../../src/services/video-overlay.js';

function ensureFfmpegAvailable(t) {
  try {
    execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync(process.env.FFPROBE_PATH || 'ffprobe', ['-version'], { stdio: 'ignore' });
  } catch {
    t.skip('ffmpeg/ffprobe not available in test environment');
    return false;
  }

  return true;
}

function createTestVideoBuffer({
  width = 1080,
  height = 1920,
  durationSeconds = 1,
  withAudio = false,
} = {}) {
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `color=c=black:s=${width}x${height}:d=${durationSeconds}`,
  ];

  if (withAudio) {
    args.push(
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=1000:sample_rate=48000:duration=${durationSeconds}`,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0'
    );
  } else {
    args.push('-an');
  }

  args.push(
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    'frag_keyframe+empty_moov'
  );

  if (withAudio) {
    args.push(
      '-c:a',
      'aac',
      '-b:a',
      '128k'
    );
  }

  args.push(
    '-f',
    'mp4',
    'pipe:1'
  );

  return Buffer.from(execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', args));
}

describe('Studio Overlay Validation', () => {
  it('rejects empty overlay text', () => {
    assert.throws(
      () => sanitizeOverlayText('   '),
      /Overlay text is required/
    );
  });

  it('rejects overlong overlay text', () => {
    assert.throws(
      () => sanitizeOverlayText('x'.repeat(101)),
      /Overlay text is too long/
    );
  });

  it('rejects invalid overlay style bounds', () => {
    const base = getDefaultOverlayStyle();

    assert.throws(
      () => normalizeOverlayStyle({ ...base, position: 'left-center' }),
      /Overlay position is invalid/
    );

    assert.throws(
      () => normalizeOverlayStyle({ ...base, fontSize: 0 }),
      /Overlay fontSize must be between 1 and 96/
    );

    assert.throws(
      () => normalizeOverlayStyle({ ...base, backgroundOpacity: 2 }),
      /Overlay backgroundOpacity must be between 0 and 1/
    );
  });

  it('normalizes valid overlay style', () => {
    const defaults = getDefaultOverlayStyle();
    const style = normalizeOverlayStyle({
      position: 'bottom-center',
      fontSize: 60,
      backgroundOpacity: 0.4,
      maxWidthPercent: 90,
    });

    assert.strictEqual(style.position, 'bottom-center');
    assert.strictEqual(style.fontSize, 60);
    assert.strictEqual(style.backgroundOpacity, defaults.backgroundOpacity);
    assert.strictEqual(style.maxWidthPercent, defaults.maxWidthPercent);
    assert.strictEqual(style.backgroundColor, defaults.backgroundColor);
    assert.strictEqual(style.textColor, defaults.textColor);
    assert.strictEqual(style.paddingX, defaults.paddingX);
    assert.strictEqual(style.paddingY, defaults.paddingY);
  });

  it('normalizes generated video buffer to exact 1080x1920 when ffmpeg is available', async (t) => {
    if (!ensureFfmpegAvailable(t)) return;

    const sourceBuffer = createTestVideoBuffer({
      width: 1280,
      height: 720,
    });

    const normalized = await normalizeVideoBufferToVertical(sourceBuffer, {
      width: 1080,
      height: 1920,
      fps: 30,
    });
    const probe = await probeVideoBuffer(normalized);

    assert.strictEqual(probe.width, 1080);
    assert.strictEqual(probe.height, 1920);
  });

  it('composes overlay video without drawbox text_h expression failures', async (t) => {
    if (!ensureFfmpegAvailable(t)) return;

    const sourceBuffer = createTestVideoBuffer();

    const overlayed = await composeOverlayVideoFromBuffer({
      inputBuffer: sourceBuffer,
      overlayText: 'DM to order',
      overlayStyle: getDefaultOverlayStyle(),
    });

    const probe = await probeVideoBuffer(overlayed);
    assert.strictEqual(probe.width, 1080);
    assert.strictEqual(probe.height, 1920);
  });

  it('composes overlay video from a pre-rendered PNG overlay asset', async (t) => {
    if (!ensureFfmpegAvailable(t)) return;

    const sourceBuffer = createTestVideoBuffer();

    const overlayImageBuffer = Buffer.from(
      execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=white:s=1080x1920:d=1',
        '-frames:v',
        '1',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        'pipe:1',
      ])
    );

    const overlayed = await composeOverlayVideoFromBuffer({
      inputBuffer: sourceBuffer,
      overlayText: 'DM to order',
      overlayStyle: getDefaultOverlayStyle(),
      overlayImageBuffer,
    });

    const probe = await probeVideoBuffer(overlayed);
    assert.strictEqual(probe.width, 1080);
    assert.strictEqual(probe.height, 1920);
  });

  it('detects OCR filter unavailable errors for graceful QA fallback', () => {
    const unsupported = new Error("No such filter: 'ocr'");
    unsupported.stderr = "Error initializing filter 'ocr'";

    const unrelated = new Error('Failed to download generated video');
    unrelated.stderr = 'HTTP 500 upstream';

    assert.strictEqual(isOcrFilterUnavailableError(unsupported), true);
    assert.strictEqual(isOcrFilterUnavailableError(unrelated), false);
  });

  it('preserves audio when normalizing and trimming Atlas output', async (t) => {
    if (!ensureFfmpegAvailable(t)) return;

    const sourceBuffer = createTestVideoBuffer({
      width: 1280,
      height: 720,
      durationSeconds: 1.25,
      withAudio: true,
    });

    const normalized = await normalizeVideoBufferToVertical(sourceBuffer, {
      width: 1080,
      height: 1920,
      fps: 30,
      preserveAudio: true,
    });
    const trimmed = await trimVideoBuffer(normalized, 1, {
      fps: 30,
      preserveAudio: true,
    });
    const probe = await probeVideoBuffer(trimmed);

    assert.strictEqual(probe.width, 1080);
    assert.strictEqual(probe.height, 1920);
    assert.strictEqual(probe.hasAudio, true);
  });

  it('preserves audio when composing an overlay video for publish', async (t) => {
    if (!ensureFfmpegAvailable(t)) return;

    const sourceBuffer = createTestVideoBuffer({
      durationSeconds: 1.1,
      withAudio: true,
    });

    const overlayed = await composeOverlayVideoFromBuffer({
      inputBuffer: sourceBuffer,
      overlayText: 'DM to order',
      overlayStyle: getDefaultOverlayStyle(),
      preserveAudio: true,
    });
    const probe = await probeVideoBuffer(overlayed);

    assert.strictEqual(probe.width, 1080);
    assert.strictEqual(probe.height, 1920);
    assert.strictEqual(probe.hasAudio, true);
  });
});
