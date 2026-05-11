import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { assertSafePublicUrl } from './brand-logo-service.js';

const execFileAsync = promisify(execFile);

const VIDEO_MASTER = Object.freeze({
  width: 1080,
  height: 1920,
  fps: 30,
});

const OVERLAY_OUTPUT_ENCODING = Object.freeze({
  preset: 'medium',
  crf: '18',
});
const OUTPUT_AUDIO_ENCODING = Object.freeze({
  codec: 'aac',
  bitrate: '192k',
  sampleRate: '48000',
});
const MUSIC_FETCH_TIMEOUT_MS = Number.parseInt(process.env.STUDIO_MUSIC_FETCH_TIMEOUT_MS || '10000', 10);
const MUSIC_MAX_AUDIO_BYTES = Number.parseInt(process.env.STUDIO_MUSIC_MAX_AUDIO_BYTES || '52428800', 10);
const ALLOWED_AUDIO_CONTENT_TYPES = [
  'audio/',
  'video/ogg',
  'application/octet-stream',
];

const OVERLAY_DEFAULTS = {
  position: 'bottom-center',
  fontSize: 18,
  textColor: '#111111',
  backgroundColor: '#ffffff',
  backgroundOpacity: 0.96,
  maxWidthPercent: 46,
  paddingX: 22,
  paddingY: 14,
  bottomOffset: 128,
};

const LEGACY_OVERLAY_DEFAULTS = Object.freeze({
  textColor: '#ffffff',
  backgroundColor: '#000000',
  backgroundOpacity: 0.55,
  maxWidthPercent: 88,
  paddingX: 28,
  paddingY: 16,
  bottomOffset: 120,
});

const ALLOWED_POSITIONS = new Set(['bottom-center', 'center', 'top-center']);
const OVERLAY_LINE_HEIGHT_MULTIPLIER = 1.08;
const OVERLAY_CHAR_WIDTH_MULTIPLIER = 0.58;
const OVERLAY_FONT_WEIGHT_FAMILY = 'DejaVu Sans:style=Bold';
const OVERLAY_RENDER_MIN_FONT = 1;
const OVERLAY_RENDER_MAX_FONT = 96;
const OVERLAY_BUBBLE_RADIUS = 16;
const OVERLAY_TAIL_RADIUS = 8;
const OVERLAY_TAIL_WIDTH = 66;
const OVERLAY_TAIL_HEIGHT = 12;
const OVERLAY_TAIL_OVERLAP = 2;

function getFfmpegExecutable() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

function getFfprobeExecutable() {
  return process.env.FFPROBE_PATH || 'ffprobe';
}

function normalizeSeconds(value, fallback = 10) {
  const parsed = Number.parseFloat(String(value ?? ''));
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseFraction(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (!raw.includes('/')) {
    const numeric = Number(raw);
    return Number.isFinite(numeric) ? numeric : null;
  }
  const [left, right] = raw.split('/');
  const numerator = Number(left);
  const denominator = Number(right);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return null;
  return numerator / denominator;
}

function ensureRange(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

function normalizePercentList(samplePercents = [20, 50, 80]) {
  const values = Array.isArray(samplePercents) ? samplePercents : [];
  const normalized = values
    .map((value) => ensureRange(value, 1, 99, null))
    .filter((value) => value != null);
  if (normalized.length === 0) {
    return [20, 50, 80];
  }
  return [...new Set(normalized)];
}

function looksLikeReadableText(value) {
  const text = String(value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return false;
  const compact = text.replace(/[^a-zA-Z0-9]/g, '');
  if (compact.length < 4) return false;
  if (/^(.)\1+$/.test(compact)) return false;
  return /[a-zA-Z]{2,}|\d{3,}/.test(compact);
}

export function isOcrFilterUnavailableError(error) {
  const combined = [
    error?.message,
    error?.stderr,
    error?.stdout,
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();

  if (!combined) return false;

  return (
    (combined.includes('no such filter') && combined.includes('ocr')) ||
    (combined.includes('error initializing filter') && combined.includes('ocr')) ||
    (combined.includes('filter not found') && combined.includes('ocr')) ||
    (combined.includes('ocr') && combined.includes('tesseract'))
  );
}

async function runFfmpeg(args) {
  const ffmpegExecutable = getFfmpegExecutable();
  try {
    const result = await execFileAsync(ffmpegExecutable, args, {
      maxBuffer: 10 * 1024 * 1024,
    });
    return result;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `ffmpeg executable not found. Install ffmpeg or set FFMPEG_PATH (current: ${ffmpegExecutable}).`
      );
    }
    throw error;
  }
}

async function downloadMusicBuffer(musicUrl) {
  const safeUrl = await assertSafePublicUrl(musicUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MUSIC_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(safeUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'SettroStudio/1.0',
        Accept: 'audio/*,application/octet-stream;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
    });

    if (!response.ok) {
      throw new Error(`Music download failed (${response.status})`);
    }

    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !ALLOWED_AUDIO_CONTENT_TYPES.some((prefix) => contentType.startsWith(prefix))
    ) {
      throw new Error(`Unsupported music content type: ${contentType}`);
    }

    const contentLength = Number.parseInt(
      String(response.headers.get('content-length') || ''),
      10
    );
    if (Number.isFinite(contentLength) && contentLength > MUSIC_MAX_AUDIO_BYTES) {
      throw new Error('Music file exceeds size limit');
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length) {
      throw new Error('Music file is empty');
    }
    if (buffer.length > MUSIC_MAX_AUDIO_BYTES) {
      throw new Error('Music file exceeds size limit');
    }

    return buffer;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`Music download timed out after ${MUSIC_FETCH_TIMEOUT_MS}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function runFfprobe(args) {
  const ffprobeExecutable = getFfprobeExecutable();
  try {
    const result = await execFileAsync(ffprobeExecutable, args, {
      maxBuffer: 10 * 1024 * 1024,
    });
    return result;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `ffprobe executable not found. Install ffprobe or set FFPROBE_PATH (current: ${ffprobeExecutable}).`
      );
    }
    throw error;
  }
}

async function ensureDir(filePath) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

async function withTmpDir(prefix, callback) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    return await callback(tmpDir);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

function getVerticalPadFilter({ width, height, fps }) {
  return [
    `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
    `fps=${fps}`,
    'setsar=1',
  ].join(',');
}

function getVerticalImageCanvasFilter({ width, height }) {
  return (
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=25:3[bg];` +
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg];` +
    `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[vout]`
  );
}

function getOutputAudioArgs({ preserveAudio = false, shortest = false } = {}) {
  if (!preserveAudio) {
    return ['-an'];
  }

  const args = [
    '-map',
    '0:a?',
    '-c:a',
    OUTPUT_AUDIO_ENCODING.codec,
    '-b:a',
    OUTPUT_AUDIO_ENCODING.bitrate,
    '-ar',
    OUTPUT_AUDIO_ENCODING.sampleRate,
  ];

  if (shortest) {
    args.push('-shortest');
  }

  return args;
}

export function getVideoMasterSpec() {
  return { ...VIDEO_MASTER };
}

export function getDefaultOverlayStyle() {
  return { ...OVERLAY_DEFAULTS };
}

function isLegacyOverlayStyle(style) {
  if (!style || typeof style !== 'object') {
    return false;
  }

  return (
    String(style.textColor || '').toLowerCase() === LEGACY_OVERLAY_DEFAULTS.textColor &&
    String(style.backgroundColor || '').toLowerCase() === LEGACY_OVERLAY_DEFAULTS.backgroundColor &&
    Number(style.backgroundOpacity) === LEGACY_OVERLAY_DEFAULTS.backgroundOpacity &&
    Number(style.maxWidthPercent) === LEGACY_OVERLAY_DEFAULTS.maxWidthPercent &&
    Number(style.paddingX) === LEGACY_OVERLAY_DEFAULTS.paddingX &&
    Number(style.paddingY) === LEGACY_OVERLAY_DEFAULTS.paddingY &&
    Number(style.bottomOffset) === LEGACY_OVERLAY_DEFAULTS.bottomOffset
  );
}

export function sanitizeOverlayText(rawText) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    throw new Error('Overlay text is required');
  }
  if (text.length > 100) {
    throw new Error('Overlay text is too long (max 100 chars)');
  }
  return text;
}

export function normalizeOverlayStyle(inputStyle = {}) {
  const candidate = (inputStyle && typeof inputStyle === 'object') ? inputStyle : {};
  const effectiveInput = isLegacyOverlayStyle(candidate) ? OVERLAY_DEFAULTS : candidate;
  const merged = {
    ...OVERLAY_DEFAULTS,
    ...(effectiveInput || {}),
  };

  if (!ALLOWED_POSITIONS.has(String(merged.position))) {
    throw new Error('Overlay position is invalid');
  }

  const fontSize = Number(merged.fontSize);
  if (!Number.isFinite(fontSize) || fontSize < 1 || fontSize > 96) {
    throw new Error('Overlay fontSize must be between 1 and 96');
  }

  const backgroundOpacity = Number(merged.backgroundOpacity);
  if (!Number.isFinite(backgroundOpacity) || backgroundOpacity < 0 || backgroundOpacity > 1) {
    throw new Error('Overlay backgroundOpacity must be between 0 and 1');
  }

  const maxWidthPercent = Number(merged.maxWidthPercent);
  if (!Number.isFinite(maxWidthPercent) || maxWidthPercent < 40 || maxWidthPercent > 95) {
    throw new Error('Overlay maxWidthPercent must be between 40 and 95');
  }

  const bottomOffset = Number(merged.bottomOffset);
  if (!Number.isFinite(bottomOffset) || bottomOffset < 32 || bottomOffset > 280) {
    throw new Error('Overlay bottomOffset must be between 32 and 280');
  }

  return {
    position: merged.position,
    fontSize,
    // Enforce one visual treatment so published output always matches Studio preview.
    textColor: OVERLAY_DEFAULTS.textColor,
    backgroundColor: OVERLAY_DEFAULTS.backgroundColor,
    backgroundOpacity: OVERLAY_DEFAULTS.backgroundOpacity,
    maxWidthPercent: OVERLAY_DEFAULTS.maxWidthPercent,
    paddingX: OVERLAY_DEFAULTS.paddingX,
    paddingY: OVERLAY_DEFAULTS.paddingY,
    bottomOffset,
  };
}

function escapeDrawTextValue(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%');
}

function escapeFilterPath(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

function getRenderFontSize(style) {
  return Math.max(
    OVERLAY_RENDER_MIN_FONT,
    Math.min(OVERLAY_RENDER_MAX_FONT, Math.round(style.fontSize))
  );
}

function wrapOverlayTextToLines(text, style, renderFontSize, maxContentWidthPx = null) {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) {
    return [''];
  }

  const maxWidthPx = Number.isFinite(maxContentWidthPx)
    ? Number(maxContentWidthPx)
    : (Math.floor(VIDEO_MASTER.width * (style.maxWidthPercent / 100)) - (style.paddingX * 2));
  const approxCharsPerLine = Math.max(
    10,
    Math.floor(maxWidthPx / Math.max(1, renderFontSize * OVERLAY_CHAR_WIDTH_MULTIPLIER))
  );

  const lines = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (candidate.length <= approxCharsPerLine) {
      currentLine = candidate;
      continue;
    }
    if (currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      lines.push(word.slice(0, approxCharsPerLine));
      currentLine = word.slice(approxCharsPerLine);
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.slice(0, 3);
}

function getBubbleTopY(position, boxHeight, bottomOffset) {
  if (position === 'top-center') {
    return Math.floor(VIDEO_MASTER.height * 0.08);
  }
  if (position === 'center') {
    return Math.floor((VIDEO_MASTER.height - boxHeight) / 2);
  }
  return VIDEO_MASTER.height - Math.floor(bottomOffset) - boxHeight;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseHexColor(color) {
  const cleaned = String(color || '').trim().replace(/^#/, '');
  const hex = cleaned.length === 3
    ? cleaned.split('').map((char) => `${char}${char}`).join('')
    : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return { r: 255, g: 255, b: 255 };
  }
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

function setPixel(rgba, width, x, y, color, alpha) {
  if (x < 0 || y < 0) return;
  if (x >= width) return;
  const index = ((y * width) + x) * 4;
  if (index < 0 || index + 3 >= rgba.length) return;
  rgba[index] = color.r;
  rgba[index + 1] = color.g;
  rgba[index + 2] = color.b;
  rgba[index + 3] = alpha;
}

function fillRoundedRect(rgba, canvasWidth, canvasHeight, rect, radius, color, alpha) {
  const left = Math.max(0, Math.floor(rect.x));
  const top = Math.max(0, Math.floor(rect.y));
  const right = Math.min(canvasWidth, Math.ceil(rect.x + rect.width));
  const bottom = Math.min(canvasHeight, Math.ceil(rect.y + rect.height));
  const r = Math.max(0, Math.min(radius, Math.floor(Math.min(rect.width, rect.height) / 2)));

  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const innerLeft = rect.x + r;
      const innerRight = rect.x + rect.width - r;
      const innerTop = rect.y + r;
      const innerBottom = rect.y + rect.height - r;
      const dx = px < innerLeft ? innerLeft - px : (px > innerRight ? px - innerRight : 0);
      const dy = py < innerTop ? innerTop - py : (py > innerBottom ? py - innerBottom : 0);
      if ((dx * dx) + (dy * dy) <= (r * r)) {
        setPixel(rgba, canvasWidth, x, y, color, alpha);
      }
    }
  }
}

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
}

const PNG_CRC_TABLE = makeCrcTable();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = PNG_CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function rgbaToPngBuffer(width, height, rgba) {
  const stride = (width * 4) + 1;
  const raw = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function getOverlayLayout(text, style) {
  const renderFontSize = getRenderFontSize(style);
  const lineSpacing = Math.max(6, Math.round(renderFontSize * 0.22));
  const lineHeight = Math.max(1, Math.round(renderFontSize * OVERLAY_LINE_HEIGHT_MULTIPLIER));
  const maxWidthPx = Math.floor(VIDEO_MASTER.width * (style.maxWidthPercent / 100));
  const bubbleWidth = clamp(maxWidthPx, 320, VIDEO_MASTER.width - 64);
  const maxContentWidth = bubbleWidth - (style.paddingX * 2);
  const lines = wrapOverlayTextToLines(text, style, renderFontSize, maxContentWidth);

  const contentHeight = (lines.length * lineHeight) + (Math.max(0, lines.length - 1) * lineSpacing);
  const bubbleHeight = contentHeight + (style.paddingY * 2);
  const bubbleTotalHeight = bubbleHeight + OVERLAY_TAIL_HEIGHT - OVERLAY_TAIL_OVERLAP;
  const rawTopY = getBubbleTopY(style.position, bubbleTotalHeight, style.bottomOffset);
  const bubbleTopY = clamp(rawTopY, 24, VIDEO_MASTER.height - bubbleTotalHeight - 24);
  const bubbleLeftX = Math.round((VIDEO_MASTER.width - bubbleWidth) / 2);
  const textY = bubbleTopY + style.paddingY;
  const tailXWithinBubble = Math.round((bubbleWidth - OVERLAY_TAIL_WIDTH) / 2);
  const tailYWithinBubble = bubbleHeight - OVERLAY_TAIL_OVERLAP;

  return {
    lines,
    renderFontSize,
    lineSpacing,
    bubbleWidth,
    bubbleHeight,
    bubbleTotalHeight,
    bubbleLeftX,
    bubbleTopY,
    textY,
    tailXWithinBubble,
    tailYWithinBubble,
  };
}

function createBubbleOverlayPngBuffer(style, layout) {
  const width = layout.bubbleWidth;
  const height = layout.bubbleTotalHeight;
  const rgba = Buffer.alloc(width * height * 4);
  const color = parseHexColor(style.backgroundColor);
  const alpha = clamp(Math.round(style.backgroundOpacity * 255), 0, 255);

  fillRoundedRect(
    rgba,
    width,
    height,
    { x: 0, y: 0, width, height: layout.bubbleHeight },
    OVERLAY_BUBBLE_RADIUS,
    color,
    alpha
  );

  fillRoundedRect(
    rgba,
    width,
    height,
    {
      x: layout.tailXWithinBubble,
      y: layout.tailYWithinBubble,
      width: OVERLAY_TAIL_WIDTH,
      height: OVERLAY_TAIL_HEIGHT,
    },
    OVERLAY_TAIL_RADIUS,
    color,
    alpha
  );

  return rgbaToPngBuffer(width, height, rgba);
}

function buildOverlayFilterGraph(style, layout, textFilePath) {
  const escapedTextFile = escapeFilterPath(textFilePath);
  const fontFamily = escapeDrawTextValue(OVERLAY_FONT_WEIGHT_FAMILY);
  return (
    `[0:v]scale=${VIDEO_MASTER.width}:${VIDEO_MASTER.height}:force_original_aspect_ratio=decrease,` +
    `pad=${VIDEO_MASTER.width}:${VIDEO_MASTER.height}:(ow-iw)/2:(oh-ih)/2,setsar=1[base];` +
    `[base][1:v]overlay=${layout.bubbleLeftX}:${layout.bubbleTopY}:format=auto[v1];` +
    `[v1]drawtext=textfile='${escapedTextFile}'` +
    ':reload=0' +
    `:font='${fontFamily}'` +
    `:fontcolor=${style.textColor}` +
    `:fontsize=${layout.renderFontSize}` +
    ':x=(w-text_w)/2' +
    `:y=${layout.textY}` +
    `:line_spacing=${layout.lineSpacing}` +
    ':shadowcolor=black@0.28:shadowx=1:shadowy=2:fix_bounds=1[vout]'
  );
}

function buildImageOverlayFilterGraph() {
  return (
    `[0:v]${getVerticalPadFilter({
      width: VIDEO_MASTER.width,
      height: VIDEO_MASTER.height,
      fps: VIDEO_MASTER.fps,
    })}[base];` +
    `[1:v]scale=${VIDEO_MASTER.width}:${VIDEO_MASTER.height}:flags=lanczos,format=rgba[overlay];` +
    '[base][overlay]overlay=0:0:format=auto[vout]'
  );
}

export async function probeVideoFile(inputPath) {
  const { stdout } = await runFfprobe([
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    inputPath,
  ]);
  const payload = JSON.parse(stdout || '{}');
  const streams = Array.isArray(payload.streams) ? payload.streams : [];
  const videoStream = streams.find((stream) => String(stream.codec_type) === 'video') || {};
  const audioStream = streams.find((stream) => String(stream.codec_type) === 'audio') || null;
  const formatDuration = Number(payload?.format?.duration);
  const streamDuration = Number(videoStream?.duration);

  return {
    width: Number(videoStream.width) || null,
    height: Number(videoStream.height) || null,
    fps: parseFraction(videoStream.avg_frame_rate || videoStream.r_frame_rate) || null,
    hasAudio: Boolean(audioStream),
    durationSeconds: Number.isFinite(streamDuration)
      ? streamDuration
      : (Number.isFinite(formatDuration) ? formatDuration : null),
  };
}

export async function probeVideoBuffer(inputBuffer) {
  return withTmpDir('settro-probe-', async (tmpDir) => {
    const inputPath = path.join(tmpDir, 'input.mp4');
    await fs.writeFile(inputPath, inputBuffer);
    return probeVideoFile(inputPath);
  });
}

export async function normalizeImageBufferToVertical(inputBuffer, options = {}) {
  const width = Number(options.width) || VIDEO_MASTER.width;
  const height = Number(options.height) || VIDEO_MASTER.height;

  return withTmpDir('settro-image-vertical-', async (tmpDir) => {
    const inputPath = path.join(tmpDir, 'input.jpg');
    const outputPath = path.join(tmpDir, 'output.jpg');
    await fs.writeFile(inputPath, inputBuffer);

    await runFfmpeg([
      '-y',
      '-i',
      inputPath,
      '-filter_complex',
      getVerticalImageCanvasFilter({ width, height }),
      '-map',
      '[vout]',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      outputPath,
    ]);

    return fs.readFile(outputPath);
  });
}

export async function normalizeVideoBufferToVertical(inputBuffer, options = {}) {
  const width = Number(options.width) || VIDEO_MASTER.width;
  const height = Number(options.height) || VIDEO_MASTER.height;
  const fps = Number(options.fps) || VIDEO_MASTER.fps;
  const preserveAudio = Boolean(options.preserveAudio);

  return withTmpDir('settro-video-vertical-', async (tmpDir) => {
    const inputPath = path.join(tmpDir, 'input.mp4');
    const outputPath = path.join(tmpDir, 'output.mp4');
    await fs.writeFile(inputPath, inputBuffer);

    await runFfmpeg([
      '-y',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
      '-vf',
      getVerticalPadFilter({ width, height, fps }),
      '-r',
      String(fps),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '22',
      '-pix_fmt',
      'yuv420p',
      ...getOutputAudioArgs({ preserveAudio, shortest: preserveAudio }),
      outputPath,
    ]);

    return fs.readFile(outputPath);
  });
}

export async function trimVideoBuffer(inputBuffer, durationSeconds, options = {}) {
  const fps = Number(options.fps) || VIDEO_MASTER.fps;
  const duration = normalizeSeconds(durationSeconds, 5);
  const preserveAudio = Boolean(options.preserveAudio);

  return withTmpDir('settro-video-trim-', async (tmpDir) => {
    const inputPath = path.join(tmpDir, 'input.mp4');
    const outputPath = path.join(tmpDir, 'output.mp4');
    await fs.writeFile(inputPath, inputBuffer);

    const ffmpegArgs = [
      '-y',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
      '-vf',
      `fps=${fps},trim=duration=${duration.toFixed(3)},setpts=PTS-STARTPTS`,
    ];

    if (preserveAudio) {
      ffmpegArgs.push(
        '-af',
        `atrim=duration=${duration.toFixed(3)},asetpts=PTS-STARTPTS`
      );
    }

    ffmpegArgs.push(
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '22',
      '-pix_fmt',
      'yuv420p',
      ...getOutputAudioArgs({ preserveAudio, shortest: preserveAudio }),
      outputPath,
    );

    await runFfmpeg(ffmpegArgs);

    return fs.readFile(outputPath);
  });
}

function normalizeTransition(transition) {
  const type = String(transition?.type || 'hard_cut').trim().toLowerCase();
  const durationMs = Number(transition?.duration_ms ?? 0);
  if (type === 'dissolve' && Number.isFinite(durationMs) && durationMs > 0) {
    return {
      type: 'dissolve',
      durationSeconds: Math.max(0.03, Math.min(0.2, durationMs / 1000)),
    };
  }
  return {
    type: 'hard_cut',
    durationSeconds: 0.001,
  };
}

function buildXfadeFilterGraph(segments, transitions, totalDurationSeconds, fps, width, height) {
  const lines = [];
  for (let index = 0; index < segments.length; index += 1) {
    lines.push(`[${index}:v]setpts=PTS-STARTPTS[v${index}]`);
  }

  let cumulativeDuration = normalizeSeconds(segments[0].durationSeconds, 3);
  let currentLabel = 'v0';

  for (let index = 1; index < segments.length; index += 1) {
    const transition = normalizeTransition(transitions[index - 1]);
    const nextLabel = `v${index}`;
    const outputLabel = `x${index}`;
    const transitionDuration = transition.durationSeconds;
    const offset = Math.max(0, cumulativeDuration - transitionDuration);
    lines.push(
      `[${currentLabel}][${nextLabel}]xfade=transition=fade:duration=${transitionDuration.toFixed(3)}:offset=${offset.toFixed(3)}[${outputLabel}]`
    );
    cumulativeDuration += normalizeSeconds(segments[index].durationSeconds, 3) - transitionDuration;
    currentLabel = outputLabel;
  }

  lines.push(
    `[${currentLabel}]fps=${fps},scale=${width}:${height},setsar=1,trim=duration=${normalizeSeconds(totalDurationSeconds, 10).toFixed(3)},setpts=PTS-STARTPTS[vout]`
  );

  return lines.join(';');
}

export async function stitchVideoSegments({
  segments,
  transitions = [],
  totalDurationSeconds = 10,
  width = VIDEO_MASTER.width,
  height = VIDEO_MASTER.height,
  fps = VIDEO_MASTER.fps,
}) {
  const safeSegments = Array.isArray(segments) ? segments : [];
  if (safeSegments.length === 0) {
    throw new Error('No segments provided for stitch');
  }
  if (safeSegments.length === 1) {
    return safeSegments[0].buffer;
  }

  return withTmpDir('settro-video-stitch-', async (tmpDir) => {
    const inputPaths = [];
    for (let index = 0; index < safeSegments.length; index += 1) {
      const inputPath = path.join(tmpDir, `segment-${index + 1}.mp4`);
      await fs.writeFile(inputPath, safeSegments[index].buffer);
      inputPaths.push(inputPath);
    }

    const outputPath = path.join(tmpDir, 'stitched.mp4');
    const filterGraph = buildXfadeFilterGraph(
      safeSegments,
      transitions,
      totalDurationSeconds,
      fps,
      width,
      height,
    );

    const ffmpegArgs = ['-y'];
    for (const inputPath of inputPaths) {
      ffmpegArgs.push('-i', inputPath);
    }
    ffmpegArgs.push(
      '-filter_complex',
      filterGraph,
      '-map',
      '[vout]',
      '-an',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '22',
      '-pix_fmt',
      'yuv420p',
      outputPath,
    );

    await runFfmpeg(ffmpegArgs);
    return fs.readFile(outputPath);
  });
}

async function detectTextAtTimestamp(inputPath, timeSeconds) {
  const clamped = Math.max(0, Number(timeSeconds) || 0);
  const { stdout, stderr } = await runFfmpeg([
    '-hide_banner',
    '-nostdin',
    '-ss',
    clamped.toFixed(3),
    '-i',
    inputPath,
    '-frames:v',
    '1',
    '-vf',
    'ocr,metadata=mode=print:key=lavfi.ocr.text:file=-',
    '-f',
    'null',
    '-',
  ]);

  const combined = `${stdout || ''}\n${stderr || ''}`;
  const lines = combined
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const textLines = lines
    .filter((line) => line.includes('lavfi.ocr.text='))
    .map((line) => line.split('lavfi.ocr.text=')[1] || '')
    .map((line) => line.replace(/^["']|["']$/g, '').trim())
    .filter(Boolean);

  const detectedText = textLines.join(' ').trim();
  return detectedText;
}

export async function detectTextArtifactsInVideoBuffer({
  inputBuffer,
  shotId = 'shot',
  shotIndex = 1,
  samplePercents = [20, 50, 80],
}) {
  return withTmpDir('settro-video-text-qa-', async (tmpDir) => {
    const inputPath = path.join(tmpDir, 'input.mp4');
    await fs.writeFile(inputPath, inputBuffer);

    const probe = await probeVideoFile(inputPath);
    const durationSeconds = normalizeSeconds(probe.durationSeconds, 5);
    const percents = normalizePercentList(samplePercents);

    const samples = [];
    let detected = false;

    for (const percent of percents) {
      const timeSeconds = Math.max(0, Math.min(durationSeconds - 0.05, durationSeconds * (percent / 100)));
      try {
        const detectedText = await detectTextAtTimestamp(inputPath, timeSeconds);
        const readableTextDetected = looksLikeReadableText(detectedText);
        if (readableTextDetected) {
          detected = true;
        }

        samples.push({
          shot_id: shotId,
          shot_index: shotIndex,
          sample_percent: percent,
          time_seconds: Number(timeSeconds.toFixed(3)),
          detected_text: detectedText,
          readable_text_detected: readableTextDetected,
        });
      } catch (error) {
        if (!isOcrFilterUnavailableError(error)) {
          throw error;
        }

        samples.push({
          shot_id: shotId,
          shot_index: shotIndex,
          sample_percent: percent,
          time_seconds: Number(timeSeconds.toFixed(3)),
          detected_text: '',
          readable_text_detected: false,
          qa_skipped: true,
          skip_reason: 'ocr_filter_unavailable',
        });

        return {
          detected: false,
          samples,
          qaSkipped: true,
          skipReason: 'ocr_filter_unavailable',
        };
      }
    }

    return {
      detected,
      samples,
      qaSkipped: false,
      skipReason: null,
    };
  });
}

export async function composeOverlayVideo({
  inputPath,
  outputPath,
  overlayText,
  overlayStyle,
  overlayImageBuffer = null,
  preserveAudio = false,
}) {
  const hasOverlayImage = Buffer.isBuffer(overlayImageBuffer) && overlayImageBuffer.length > 0;
  const text = hasOverlayImage ? '' : sanitizeOverlayText(overlayText);
  const style = normalizeOverlayStyle(overlayStyle);
  const layout = hasOverlayImage ? null : getOverlayLayout(text, style);

  await ensureDir(outputPath);
  const bubblePath = hasOverlayImage
    ? path.join(path.dirname(outputPath), `overlay-captured-${Date.now()}.png`)
    : path.join(path.dirname(outputPath), `overlay-bubble-${Date.now()}.png`);
  const textFilePath = hasOverlayImage
    ? null
    : path.join(path.dirname(outputPath), `overlay-text-${Date.now()}.txt`);

  if (hasOverlayImage) {
    await fs.writeFile(bubblePath, overlayImageBuffer);
  } else {
    const bubbleBuffer = createBubbleOverlayPngBuffer(style, layout);
    await fs.writeFile(bubblePath, bubbleBuffer);
    await fs.writeFile(textFilePath, `${layout.lines.join('\n')}\n`, 'utf8');
  }

  try {
    const filterGraph = hasOverlayImage
      ? buildImageOverlayFilterGraph()
      : buildOverlayFilterGraph(style, layout, textFilePath);

    await runFfmpeg([
      '-y',
      '-i',
      inputPath,
      '-i',
      bubblePath,
      '-filter_complex',
      filterGraph,
      '-map',
      '[vout]',
      '-c:v',
      'libx264',
      '-preset',
      OVERLAY_OUTPUT_ENCODING.preset,
      '-crf',
      OVERLAY_OUTPUT_ENCODING.crf,
      '-r',
      String(VIDEO_MASTER.fps),
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      ...getOutputAudioArgs({ preserveAudio, shortest: preserveAudio }),
      outputPath,
    ]);
  } finally {
    await fs.rm(bubblePath, { force: true });
    if (textFilePath) {
      await fs.rm(textFilePath, { force: true });
    }
  }

  return outputPath;
}

export async function composeOverlayVideoFromBuffer({
  inputBuffer,
  overlayText,
  overlayStyle,
  overlayImageBuffer = null,
  preserveAudio = false,
}) {
  return withTmpDir('settro-overlay-', async (tmpDir) => {
    const inputPath = path.join(tmpDir, 'input.mp4');
    const outputPath = path.join(tmpDir, 'output.mp4');
    await fs.writeFile(inputPath, inputBuffer);
    await composeOverlayVideo({
      inputPath,
      outputPath,
      overlayText,
      overlayStyle,
      overlayImageBuffer,
      preserveAudio,
    });
    return fs.readFile(outputPath);
  });
}

export async function mixMusicIntoVideoBuffer({
  videoBuffer,
  musicUrl,
  volume = 0.28,
  startMs = 0,
}) {
  if (!Buffer.isBuffer(videoBuffer) || videoBuffer.length === 0) {
    throw new Error('Video buffer is required for music mix');
  }

  const resolvedMusicUrl = String(musicUrl || '').trim();
  if (!resolvedMusicUrl) {
    throw new Error('Music URL is required for music mix');
  }

  const clampedVolume = Number.isFinite(Number(volume))
    ? Math.min(1.0, Math.max(0.05, Number(volume)))
    : 0.28;
  const clampedStartMs = Number.isFinite(Number(startMs))
    ? Math.max(0, Number(startMs))
    : 0;

  const probe = await probeVideoBuffer(videoBuffer);
  const durationSeconds = Math.max(0.1, normalizeSeconds(probe.durationSeconds, 9));
  const startSeconds = Math.min(
    Math.max(0, clampedStartMs / 1000),
    Math.max(0, durationSeconds - 0.05)
  );
  const fadeDuration = Math.min(0.35, durationSeconds / 2);
  const fadeOutStart = Math.max(0, durationSeconds - fadeDuration);
  const musicBuffer = await downloadMusicBuffer(resolvedMusicUrl);

  return withTmpDir('settro-music-mix-', async (tmpDir) => {
    const videoPath = path.join(tmpDir, 'video.mp4');
    const audioPath = path.join(tmpDir, 'music.bin');
    const outputPath = path.join(tmpDir, 'output.mp4');
    await fs.writeFile(videoPath, videoBuffer);
    await fs.writeFile(audioPath, musicBuffer);

    const filterGraph = [
      `[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo`,
      `atrim=start=${startSeconds.toFixed(3)}:duration=${durationSeconds.toFixed(3)}`,
      'asetpts=PTS-STARTPTS',
      `volume=${clampedVolume.toFixed(3)}`,
      `afade=t=in:st=0:d=${fadeDuration.toFixed(3)}`,
      `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeDuration.toFixed(3)}[musicout]`,
    ].join(',');

    await runFfmpeg([
      '-y',
      '-i',
      videoPath,
      '-stream_loop',
      '-1',
      '-i',
      audioPath,
      '-filter_complex',
      filterGraph,
      '-map',
      '0:v:0',
      '-map',
      '[musicout]',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-shortest',
      '-movflags',
      '+faststart',
      outputPath,
    ]);

    return fs.readFile(outputPath);
  });
}
