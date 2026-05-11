import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  normalizeWebsiteCrawlPurpose,
  normalizeWebsiteCrawlRootUrl,
  normalizeWebsiteCrawlUrl,
  serializeWebsiteCrawlJob,
} from "../../src/services/website-crawl-jobs.js";

describe("website crawl job service", () => {
  it("normalizes purpose and website URLs for a shared crawl root", () => {
    assert.equal(
      normalizeWebsiteCrawlPurpose(" Studio Refresh "),
      "studio_refresh"
    );
    assert.equal(
      normalizeWebsiteCrawlUrl("harborhearth.example/menu#top"),
      "https://harborhearth.example/menu"
    );
    assert.equal(
      normalizeWebsiteCrawlRootUrl("harborhearth.example"),
      "https://harborhearth.example/"
    );
  });

  it("serializes running jobs with progress plus any partial result payload fields, and succeeded jobs with result payload fields", () => {
    const running = serializeWebsiteCrawlJob({
      id: "job_running",
      status: "running",
      started_at: "2026-04-07T12:00:00.000Z",
      diagnostics_json: JSON.stringify({
        progress: {
          phase: "render",
          pages_crawled: 3,
        },
      }),
      result_json: JSON.stringify({
        brandData: {
          activation: {
            food_image_candidates: [
              "https://images.example.com/partial-food.jpg",
            ],
          },
        },
        food_image_candidates: [
          "https://images.example.com/partial-food.jpg",
        ],
        image_scan_summary: {
          provider: "crawlee_playwright_v1",
          food_candidate_count: 1,
        },
      }),
      error_code: null,
      error_message: null,
    });
    const succeeded = serializeWebsiteCrawlJob({
      id: "job_done",
      status: "succeeded",
      started_at: "2026-04-07T12:00:00.000Z",
      diagnostics_json: JSON.stringify({ progress: { phase: "persist" } }),
      result_json: JSON.stringify({
        brandData: { businessName: "Harbor Hearth" },
        food_image_candidates: ["https://images.example.com/food.jpg"],
        fallback_image_candidates: [],
        image_scan_summary: { provider: "crawlee_playwright_v1" },
        logoUrl: "https://images.example.com/logo.png",
        heroImages: ["https://images.example.com/food.jpg"],
      }),
      error_code: null,
      error_message: null,
    });

    assert.deepEqual(running.progress, {
      phase: "render",
      pages_crawled: 3,
    });
    assert.deepEqual(running.food_image_candidates, [
      "https://images.example.com/partial-food.jpg",
    ]);
    assert.equal(
      running.brandData.activation.food_image_candidates[0],
      "https://images.example.com/partial-food.jpg"
    );
    assert.equal(succeeded.brandData.businessName, "Harbor Hearth");
    assert.equal(succeeded.logoUrl, "https://images.example.com/logo.png");
  });

  it("reuses recent non-force jobs instead of enqueuing duplicate scans", async () => {
    const content = await readFile("src/services/website-crawl-jobs.js", "utf-8");

    assert.ok(
      content.includes("if (!force)"),
      "website crawl enqueue should short-circuit duplicate non-force scans"
    );
    assert.ok(
      content.includes("reusableOnly: true"),
      "website crawl enqueue should reuse queued/running/succeeded jobs for the same root URL"
    );
    assert.ok(
      content.includes("WEBSITE_CRAWL_RESULT_TTL_HOURS"),
      "latest-job lookup should apply the crawl result TTL"
    );
  });

  it("repoints requested_by_user_id to app_users for WorkOS-backed crawl requests", async () => {
    const content = await readFile(
      "supabase/migrations/20260407235500_fix_website_crawl_jobs_requested_by_user_fkey.sql",
      "utf-8"
    );

    assert.ok(content.includes("website_crawl_jobs_requested_by_user_id_fkey"));
    assert.ok(content.includes("DROP CONSTRAINT IF EXISTS"));
    assert.ok(content.includes("REFERENCES public.app_users(id)"));
  });
});
