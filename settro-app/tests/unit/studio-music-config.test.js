import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('Studio-only music and logo routes are explicitly decommissioned with 410 responses', async () => {
  const [musicTrending, musicSearch, musicTrack, logoUpload, logoRescan] = await Promise.all([
    fs.readFile('web/src/app/api/studio/music/trending/route.ts', 'utf8'),
    fs.readFile('web/src/app/api/studio/music/search/route.ts', 'utf8'),
    fs.readFile('web/src/app/api/studio/music/track/[id]/route.ts', 'utf8'),
    fs.readFile('web/src/app/api/studio/brand-logo/upload/route.ts', 'utf8'),
    fs.readFile('web/src/app/api/studio/brand-logo/rescan/route.ts', 'utf8'),
  ]);

  for (const source of [musicTrending, musicSearch, musicTrack, logoUpload, logoRescan]) {
    assert.ok(source.includes('studio_feature_removed'));
    assert.ok(source.includes('status: 410'));
  }
});

test('Studio publish flow no longer resolves Openverse music before queueing publish', async () => {
  const [publishRoute, publishService] = await Promise.all([
    fs.readFile('web/src/app/api/studio/projects/[id]/publish/route.ts', 'utf8'),
    fs.readFile('src/services/studio-service.js', 'utf8'),
  ]);

  assert.equal(publishRoute.includes('getOpenverseTrackById'), false);
  assert.equal(publishRoute.includes('normalizeStudioMusicConfig'), false);
  assert.equal(publishRoute.includes('musicPayload'), false);
  assert.equal(publishRoute.includes('captionAttributionLine'), false);
  assert.equal(publishRoute.includes('music: musicPayload'), false);

  assert.equal(publishService.includes('mixMusicIntoVideoBuffer'), false);
  assert.equal(publishService.includes('music_snapshot'), false);
  assert.equal(publishService.includes('openverse'), false);
});
