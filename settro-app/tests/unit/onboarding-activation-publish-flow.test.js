import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("onboarding step 4 centers social selection checkboxes within each channel row", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/ActivationPublishStep.tsx",
    "utf8"
  );

  assert.ok(source.includes('className="flex items-center gap-4"'));
  assert.equal(source.includes('className="mt-1 flex cursor-pointer items-center"'), false);
});

test("onboarding step 4 previews and publishes the raw generated video without overlay or logo gating", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/ActivationPublishStep.tsx",
    "utf8"
  );

  assert.ok(source.includes("const projectId = activation.activation_studio_project_id;"));
  assert.ok(source.includes("normalizeVideoIdentity"));
  assert.ok(source.includes("latestIncomingVideoUrlRef"));
  assert.ok(source.includes("`/api/studio/projects/${projectId}/publish`"));
  assert.ok(source.includes("channels: selectedTargets"));
  assert.equal(source.includes("publishVariant"), false);
  assert.ok(source.includes("<video"));
  assert.equal(source.includes("OverlayTemplatePreview"), false);
  assert.equal(source.includes("captureOverlayAsset"), false);
  assert.equal(source.includes("Brand logo status"), false);
  assert.equal(source.includes("!logoReady"), false);
});

test("studio publish path is raw-only and no longer branches through overlay or music preprocessing", async () => {
  const [publishRoute, publishService] = await Promise.all([
    fs.readFile("web/src/app/api/studio/projects/[id]/publish/route.ts", "utf8"),
    fs.readFile("src/services/studio-service.js", "utf8"),
  ]);

  assert.equal(publishRoute.includes("publishVariant"), false);
  assert.equal(publishRoute.includes("overlayImageDataUrl"), false);
  assert.equal(publishRoute.includes("getOpenverseTrackById"), false);

  assert.equal(publishService.includes("normalizePublishVariant"), false);
  assert.equal(publishService.includes("renderWithOverlay"), false);
  assert.equal(publishService.includes("overlayImageDataUrl"), false);
  assert.equal(publishService.includes("mixMusicIntoVideoBuffer"), false);
  assert.equal(publishService.includes("music_snapshot"), false);
});
