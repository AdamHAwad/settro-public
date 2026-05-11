import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";

describe("Studio mobile project payload contracts", () => {
  it("keeps the shared project response builder aligned with the native app model", async () => {
    const source = await fs.readFile(
      "web/src/app/api/studio/_shared.ts",
      "utf-8"
    );

    assert.ok(source.includes("agent_messages:"));
    assert.ok(source.includes("last_generation:"));
    assert.ok(source.includes("generation_progress:"));
    assert.ok(source.includes("publications:"));
    assert.ok(source.includes("input_image_url:"));
    assert.equal(source.includes("interior_image_url:"), false);
    assert.ok(source.includes("preview_video_url:"));
    assert.ok(source.includes("website_candidates:"));
    assert.ok(source.includes("website_scan_summary:"));
    assert.ok(source.includes("channel_connections:"));
    assert.ok(source.includes("creative_package:"));
    assert.ok(source.includes("source_context_snapshot:"));
    assert.ok(source.includes("ensureStudioProjectWebsiteDefaults"));
  });

  it("uses the shared project response builder for both project list and detail routes", async () => {
    const listRoute = await fs.readFile(
      "web/src/app/api/studio/projects/route.ts",
      "utf-8"
    );
    const detailRoute = await fs.readFile(
      "web/src/app/api/studio/projects/[id]/route.ts",
      "utf-8"
    );

    assert.ok(listRoute.includes("buildStudioProjectResponse"));
    assert.ok(listRoute.includes("ensureStudioProjectWebsiteDefaults"));
    assert.ok(listRoute.includes("loadGenerationProgressByGenerationId"));
    assert.ok(listRoute.includes("loadProjectRelations"));
    assert.ok(listRoute.includes("loadProjectAgentMessages"));
    assert.ok(detailRoute.includes("buildStudioProjectResponse"));
    assert.ok(detailRoute.includes("ensureStudioProjectWebsiteDefaults"));
    assert.ok(detailRoute.includes("loadGenerationProgressByGenerationId"));
    assert.ok(detailRoute.includes("loadProjectRelations"));
    assert.ok(detailRoute.includes("loadProjectAgentMessages"));
  });

  it("keeps the publish route explicit about disconnected channel gating for native clients", async () => {
    const publishRoute = await fs.readFile(
      "web/src/app/api/studio/projects/[id]/publish/route.ts",
      "utf-8"
    );

    assert.ok(publishRoute.includes('code: "channel_not_connected"'));
    assert.ok(publishRoute.includes("channel_connections: channelConnections"));
    assert.ok(publishRoute.includes('status: "queued"'));
    assert.ok(publishRoute.includes('code: "publish_queued"'));
  });

  it("keeps the signed upload preparation route aligned with the native media upload flow", async () => {
    const uploadRoute = await fs.readFile(
      "web/src/app/api/studio/projects/[id]/input-upload-url/route.ts",
      "utf-8"
    );

    assert.ok(uploadRoute.includes("createSignedUploadUrl"));
    assert.ok(uploadRoute.includes("entry_image_source: \"studio_upload\""));
    assert.ok(uploadRoute.includes("path: inputImagePath"));
    assert.ok(uploadRoute.includes("signedUrl: signedUpload.signedUrl"));
  });

  it("keeps project rename and delete available through the shared project route used by native", async () => {
    const detailRoute = await fs.readFile(
      "web/src/app/api/studio/projects/[id]/route.ts",
      "utf-8"
    );

    assert.ok(detailRoute.includes("body.title !== undefined"));
    assert.ok(detailRoute.includes("updateStoredPromptEnvelopeProjectTitle"));
    assert.ok(detailRoute.includes("export async function DELETE"));
    assert.ok(detailRoute.includes(".from(\"social_video_projects\")"));
    assert.ok(detailRoute.includes(".delete()"));
  });

  it("keeps explicit website crawl start/status/latest routes available for shared web and native polling", async () => {
    const [startRoute, statusRoute, latestRoute] = await Promise.all([
      fs.readFile(
        "web/src/app/api/onboarding/website-crawl/start/route.ts",
        "utf-8"
      ),
      fs.readFile(
        "web/src/app/api/onboarding/website-crawl/status/[jobId]/route.ts",
        "utf-8"
      ),
      fs.readFile(
        "web/src/app/api/onboarding/website-crawl/latest/route.ts",
        "utf-8"
      ),
    ]);

    assert.ok(startRoute.includes("getAuthorizedRestaurantMembershipForUser"));
    assert.ok(startRoute.includes("/onboarding/website-crawl/start"));
    assert.ok(startRoute.includes("requestedByUserId"));
    assert.ok(startRoute.includes('"x-internal-api-key"'));
    assert.ok(statusRoute.includes('.from("website_crawl_jobs")'));
    assert.ok(statusRoute.includes("serializeWebsiteCrawlJob"));
    assert.ok(!statusRoute.includes("/onboarding/website-crawl/status/"));
    assert.ok(latestRoute.includes('neq("status", "cancelled")'));
    assert.ok(latestRoute.includes("serializeWebsiteCrawlJob"));
    assert.ok(!latestRoute.includes("/onboarding/website-crawl/latest?restaurantId="));
  });

  it("moves the native website refresh client to the async crawl start/status polling contract", async () => {
    const [apiClient, appModel, scrapeAliasRoute] = await Promise.all([
      fs.readFile(
        "../settro-mobile/SettroStudioMobile/Services/SettroAPIClient.swift",
        "utf-8"
      ),
      fs.readFile(
        "../settro-mobile/SettroStudioMobile/App/AppModel.swift",
        "utf-8"
      ),
      fs.readFile(
        "web/src/app/api/onboarding/scrape-website/route.ts",
        "utf-8"
      ),
    ]);

    assert.ok(apiClient.includes("/api/onboarding/website-crawl/start"));
    assert.ok(apiClient.includes("/api/onboarding/website-crawl/status/"));
    assert.ok(apiClient.includes("retryAfterSeconds"));
    assert.ok(apiClient.includes("nextWebsiteCrawlPollDelayMs"));
    assert.ok(apiClient.includes("Task.sleep(for: .milliseconds("));
    assert.ok(appModel.includes('purpose: "activation_assets"'));
    assert.ok(appModel.includes('purpose: "studio_refresh"'));
    assert.ok(appModel.includes("force: true"));
    assert.ok(scrapeAliasRoute.includes("/onboarding/website-crawl/start"));
  });

  it("keeps native onboarding food uploads on a durable app-hosted image route", async () => {
    const [apiClient, appModel, uploadRoute, helper] = await Promise.all([
      fs.readFile(
        "../settro-mobile/SettroStudioMobile/Services/SettroAPIClient.swift",
        "utf-8"
      ),
      fs.readFile(
        "../settro-mobile/SettroStudioMobile/App/AppModel.swift",
        "utf-8"
      ),
      fs.readFile(
        "web/src/app/api/mobile/onboarding/activation/image/route.ts",
        "utf-8"
      ),
      fs.readFile(
        "web/src/lib/onboarding-activation-image.ts",
        "utf-8"
      ),
    ]);

    assert.ok(apiClient.includes("/api/mobile/onboarding/activation/image"));
    assert.ok(appModel.includes("uploadOnboardingActivationImage"));
    assert.ok(uploadRoute.includes("normalizeProjectImportImage"));
    assert.ok(helper.includes("/api/mobile/onboarding/activation/image/"));
  });

  it("keeps Studio website imports limited to primary image targets for native clients", async () => {
    const [apiClient, appModel, route] = await Promise.all([
      fs.readFile(
        "../settro-mobile/SettroStudioMobile/Services/SettroAPIClient.swift",
        "utf-8"
      ),
      fs.readFile(
        "../settro-mobile/SettroStudioMobile/App/AppModel.swift",
        "utf-8"
      ),
      fs.readFile(
        "web/src/app/api/studio/projects/[id]/website-import/route.ts",
        "utf-8"
      ),
    ]);

    assert.ok(apiClient.includes("target: String"));
    assert.equal(appModel.includes('target == "interior"'), false);
    assert.ok(route.includes("normalizeImportTarget"));
    assert.ok(route.includes('normalized === "primary"'));
    assert.equal(route.includes("interior_image_path"), false);
  });
});
