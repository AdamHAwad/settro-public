import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('Studio project routes include channel connection snapshot fields', async () => {
  const listRoute = await fs.readFile('web/src/app/api/studio/projects/route.ts', 'utf8');
  const projectRoute = await fs.readFile('web/src/app/api/studio/projects/[id]/route.ts', 'utf8');
  const sharedRoute = await fs.readFile('web/src/app/api/studio/_shared.ts', 'utf8');

  assert.ok(listRoute.includes('getStudioChannelConnections'));
  assert.ok(projectRoute.includes('getStudioChannelConnections'));
  assert.ok(sharedRoute.includes('channel_connections'));
  assert.ok(sharedRoute.includes('generation_progress'));
  assert.ok(sharedRoute.includes('buildStudioProjectResponse'));
});

test('Studio generate and publish routes expose additive error code contract', async () => {
  const generateRoute = await fs.readFile('web/src/app/api/studio/projects/[id]/generate/route.ts', 'utf8');
  const publishRoute = await fs.readFile('web/src/app/api/studio/projects/[id]/publish/route.ts', 'utf8');

  assert.ok(generateRoute.includes('code:'));
  assert.ok(publishRoute.includes('code:'));
  assert.ok(publishRoute.includes('channel_not_connected'));
  assert.equal(publishRoute.includes('overlayImageDataUrl'), false);
  assert.equal(publishRoute.includes('publishVariant'), false);
  assert.equal(publishRoute.includes('getOpenverseTrackById'), false);
});

test('Studio project routes remove music and banner/logo enhancement contract handling', async () => {
  const listRoute = await fs.readFile('web/src/app/api/studio/projects/route.ts', 'utf8');
  const projectRoute = await fs.readFile('web/src/app/api/studio/projects/[id]/route.ts', 'utf8');
  const sharedRoute = await fs.readFile('web/src/app/api/studio/_shared.ts', 'utf8');

  assert.ok(projectRoute.includes('updates.selected_channels = channels'));
  assert.ok(projectRoute.includes('rawChannels.length > 0 && channels.length === 0'));
  assert.ok(projectRoute.includes('buildStudioProjectResponse'));
  assert.equal(listRoute.includes('music_config'), false);
  assert.equal(projectRoute.includes('music_config'), false);
  assert.equal(projectRoute.includes('validateStudioOverlayTemplateInput'), false);
  assert.equal(projectRoute.includes('validateStudioMusicConfigInput'), false);
  assert.equal(projectRoute.includes('getOpenverseTrackById'), false);
  assert.equal(sharedRoute.includes('getStudioBrandLogoSnapshot'), false);
  assert.equal(sharedRoute.includes('normalizeStudioMusicConfig'), false);
  assert.equal(sharedRoute.includes('validateStudioMusicConfigInput'), false);
});

test('Studio project routes expose cached website candidates for automatic source imports', async () => {
  const listRoute = await fs.readFile('web/src/app/api/studio/projects/route.ts', 'utf8');
  const projectRoute = await fs.readFile('web/src/app/api/studio/projects/[id]/route.ts', 'utf8');
  const sharedRoute = await fs.readFile('web/src/app/api/studio/_shared.ts', 'utf8');

  assert.ok(listRoute.includes('getStudioWebsiteImportState'));
  assert.ok(projectRoute.includes('getStudioWebsiteImportState'));
  assert.ok(listRoute.includes('loadGenerationProgressByGenerationId'));
  assert.ok(projectRoute.includes('loadGenerationProgressByGenerationId'));
  assert.ok(sharedRoute.includes('website_url'));
  assert.ok(sharedRoute.includes('website_candidates'));
  assert.ok(sharedRoute.includes('website_scan_summary'));
  assert.equal(sharedRoute.includes('interior_image_url'), false);
  assert.ok(sharedRoute.includes('ensureStudioProjectWebsiteDefaults'));
  assert.ok(listRoute.includes('ensureStudioProjectWebsiteDefaults'));
  assert.ok(projectRoute.includes('ensureStudioProjectWebsiteDefaults'));
});

test("Studio project routes support explicit rename and delete project management", async () => {
  const [projectRoute, displayHelper, templateHelper] = await Promise.all([
    fs.readFile("web/src/app/api/studio/projects/[id]/route.ts", "utf8"),
    fs.readFile("web/src/lib/studio-project-display.js", "utf8"),
    fs.readFile("web/src/lib/studio-templates.ts", "utf8"),
  ]);

  assert.ok(projectRoute.includes("body.title !== undefined"));
  assert.ok(projectRoute.includes("updates.prompt"));
  assert.ok(projectRoute.includes("updateStoredPromptEnvelopeProjectTitle"));
  assert.ok(projectRoute.includes("export async function DELETE"));
  assert.ok(projectRoute.includes(".from(\"social_video_projects\")"));
  assert.ok(projectRoute.includes(".delete()"));
  assert.ok(displayHelper.includes("project_title"));
  assert.ok(templateHelper.includes("updateStoredPromptEnvelopeProjectTitle"));
});
