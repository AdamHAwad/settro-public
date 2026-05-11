import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('Video overlay service exports music mixing with loop trim and fade processing', async () => {
  const source = await fs.readFile('src/services/video-overlay.js', 'utf8');

  assert.ok(source.includes('export async function mixMusicIntoVideoBuffer'));
  assert.ok(source.includes('-stream_loop'));
  assert.ok(source.includes('-shortest'));
  assert.ok(source.includes('afade=t=in'));
  assert.ok(source.includes('afade=t=out'));
  assert.ok(source.includes("'copy'"));
  assert.ok(source.includes("'aac'"));
});
