import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("website crawl routes stay off the backend public onboarding limiter", async () => {
  const indexSource = await fs.readFile("src/index.js", "utf-8");

  assert.match(indexSource, /app\.use\('\/onboarding',\s*onboardingWebsiteCrawlRoutes\);/);
  assert.match(indexSource, /app\.use\('\/onboarding',\s*publicLimiter,\s*onboardingRoutes\);/);
});

test("web website crawl routes keep status and latest local to the web service", async () => {
  const [startRoute, statusRoute, latestRoute] = await Promise.all([
    fs.readFile("web/src/app/api/onboarding/website-crawl/start/route.ts", "utf-8"),
    fs.readFile("web/src/app/api/onboarding/website-crawl/status/[jobId]/route.ts", "utf-8"),
    fs.readFile("web/src/app/api/onboarding/website-crawl/latest/route.ts", "utf-8"),
  ]);

  assert.ok(startRoute.includes('"x-internal-api-key"'));
  assert.ok(startRoute.includes("Missing INTERNAL_API_KEY"));
  assert.ok(statusRoute.includes("serializeWebsiteCrawlJob"));
  assert.ok(!statusRoute.includes("/onboarding/website-crawl/status/"));
  assert.ok(latestRoute.includes("serializeWebsiteCrawlJob"));
  assert.ok(!latestRoute.includes("/onboarding/website-crawl/latest?restaurantId="));
});

test("native website crawl polling keeps explicit retry-after handling for status polling", async () => {
  const apiClient = await fs.readFile(
    "../settro-mobile/SettroStudioMobile/Services/SettroAPIClient.swift",
    "utf-8"
  );

  assert.ok(apiClient.includes("retryAfterSeconds"));
  assert.ok(apiClient.includes("statusCode == 429"));
  assert.ok(apiClient.includes("nextWebsiteCrawlPollDelayMs"));
});
