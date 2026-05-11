import test from "node:test";
import assert from "node:assert/strict";
import { serializeWebsiteCrawlJob } from "../../src/services/website-crawl-jobs.js";

test("website crawl success payload keeps onboarding and studio activation fields additive", () => {
  const job = {
    id: "job_123",
    status: "succeeded",
    started_at: "2026-04-07T12:00:00.000Z",
    error_code: null,
    error_message: null,
    diagnostics_json: JSON.stringify({
      progress: { phase: "persist" },
      output: { food_candidate_count: 2 },
    }),
    result_json: JSON.stringify({
      brandData: {
        businessName: "Harbor Hearth",
        activation: {
          food_image_candidates: [
            "https://images.example.com/food.jpg",
          ],
          fallback_image_candidates: [
            "https://images.example.com/room.jpg",
          ],
          image_scan_summary: {
            provider: "crawlee_playwright_v1",
            food_candidate_count: 1,
          },
        },
        crawl_meta: {
          provider: "crawlee_playwright",
          website_crawl_job_id: "job_123",
        },
      },
      food_image_candidates: ["https://images.example.com/food.jpg"],
      fallback_image_candidates: ["https://images.example.com/room.jpg"],
      image_scan_summary: {
        provider: "crawlee_playwright_v1",
        food_candidate_count: 1,
      },
      logoUrl: "https://images.example.com/logo.png",
      heroImages: ["https://images.example.com/food.jpg"],
      website_url: "https://harborhearth.example/",
      brand_logo_status: "ready",
    }),
  };

  const payload = serializeWebsiteCrawlJob(job);

  assert.equal(payload.jobId, "job_123");
  assert.equal(payload.status, "succeeded");
  assert.equal(payload.brandData.businessName, "Harbor Hearth");
  assert.deepEqual(payload.food_image_candidates, [
    "https://images.example.com/food.jpg",
  ]);
  assert.deepEqual(payload.fallback_image_candidates, [
    "https://images.example.com/room.jpg",
  ]);
  assert.deepEqual(payload.image_scan_summary, {
    provider: "crawlee_playwright_v1",
    food_candidate_count: 1,
  });
  assert.equal(payload.logoUrl, "https://images.example.com/logo.png");
  assert.deepEqual(payload.heroImages, [
    "https://images.example.com/food.jpg",
  ]);
  assert.equal(payload.brandData.crawl_meta.provider, "crawlee_playwright");
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      payload.brandData.activation,
      "default_interior_image_url"
    ),
    false
  );
});
