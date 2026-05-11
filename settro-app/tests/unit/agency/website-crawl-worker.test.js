import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

describe("Agency website crawl worker", () => {
  it("persists only verified food activation candidates and omits interior references", async () => {
    const content = await readFile("agency/src/website-crawl.js", "utf-8");

    assert.ok(
      content.includes("const finalVerifiedFoodCandidates = await collectVerifiedWebsiteCrawlCandidates("),
      "crawl persistence should collect a bounded AI-verified food gallery before serializing activation candidates"
    );
    assert.ok(
      content.includes("applyVerifiedFoodSelection("),
      "crawl persistence should replace raw food candidates with the AI-verified food gallery"
    );
    assert.ok(
      content.includes("minimumFoodCandidateCount: ONBOARDING_EARLY_UNLOCK_FOOD_CANDIDATE_COUNT"),
      "crawl persistence should start checkpointing once the first six verified food matches are available"
    );
    assert.ok(
      content.includes("await persistWebsiteCrawlActivationSnapshot("),
      "crawl persistence should flush partial activation snapshots while the job is still running"
    );
    assert.equal(
      content.includes("applyVerifiedInteriorSelection("),
      false,
      "crawl persistence should not promote or store interior references"
    );
    assert.equal(
      content.includes("interior_image_candidates: activation.interior_image_candidates"),
      false,
      "crawl persistence should not serialize interior activation candidates"
    );
  });

  it("builds checkpoint updates without unused SQL parameters", async () => {
    const content = await readFile("agency/src/website-crawl.js", "utf-8");

    assert.ok(
      content.includes("diagnostics_json = $1::jsonb"),
      "flush update should bind diagnostics as the first SQL parameter"
    );
    assert.ok(
      content.includes("const values = [JSON.stringify(diagnostics || {})];"),
      "flush update should not prepend an unused job id parameter"
    );
    assert.equal(
      content.includes("const values = [jobId, JSON.stringify(diagnostics || {})];"),
      false,
      "flush update should not keep an unused leading $1 parameter"
    );
    assert.ok(
      content.includes("WHERE id = $${values.length}"),
      "flush update should bind the job id once as the final WHERE parameter"
    );
  });

  it("claims queued and stale running jobs with skip-locked SQL", async () => {
    const content = await readFile("agency/src/website-crawl.js", "utf-8");

    assert.ok(
      content.includes("FOR UPDATE SKIP LOCKED"),
      "website crawl claim query should use FOR UPDATE SKIP LOCKED"
    );
    assert.ok(
      content.includes("status = 'queued'"),
      "claim query should pick queued jobs"
    );
    assert.ok(
      content.includes("status = 'running'"),
      "claim query should reclaim stale running jobs"
    );
    assert.ok(
      content.includes("attempt_count = w.attempt_count + 1"),
      "claim query should increment attempt_count when a worker claims a job"
    );
  });

  it("isolates each crawl run from Crawlee's shared default request queue", async () => {
    const [workerContent, queueContent] = await Promise.all([
      readFile("agency/src/website-crawl.js", "utf-8"),
      readFile("agency/src/crawlee-request-queue.js", "utf-8"),
    ]);

    assert.ok(
      workerContent.includes("createFreshWebsiteCrawlRequestQueue(job.id)"),
      "website crawl worker should create a fresh per-job request queue before crawling"
    );
    assert.ok(
      workerContent.includes("requestQueue,"),
      "PlaywrightCrawler should receive the isolated request queue explicitly"
    );
    assert.ok(
      workerContent.includes("await dropWebsiteCrawlRequestQueue(requestQueue);"),
      "worker should clean up the isolated queue after each crawl run"
    );
    assert.ok(
      queueContent.includes("await existingQueue.drop();"),
      "queue helper should drop any stale named queue before reusing a job id"
    );
  });

  it("handles retries, terminal failures, and explicit timeouts", async () => {
    const content = await readFile("agency/src/website-crawl.js", "utf-8");

    assert.ok(
      content.includes("const MAX_ATTEMPTS"),
      "worker should cap retry attempts"
    );
    assert.ok(
      content.includes("currentAttemptCount < MAX_ATTEMPTS"),
      "worker should requeue only before the retry cap is reached"
    );
    assert.ok(
      content.includes("status: 'queued'"),
      "worker retry path should requeue failed jobs"
    );
    assert.ok(
      content.includes("status: 'timed_out'"),
      "worker should persist timed_out status explicitly"
    );
    assert.ok(
      content.includes("status: 'failed'"),
      "worker should persist failed status once retries are exhausted"
    );
    assert.ok(
      content.includes("website_crawl_job_flush_failed"),
      "worker should log checkpoint persistence failures with an explicit event"
    );
    assert.ok(
      content.includes("website_crawl_job_timed_out"),
      "worker should emit a terminal timeout log with crawl phase context"
    );
  });

  it("keeps Stagehand bounded behind deterministic logo and food failure signals", async () => {
    const content = await readFile("agency/src/website-crawl.js", "utf-8");

    assert.ok(
      content.includes("const needsStagehand"),
      "worker should gate Stagehand behind deterministic extraction results"
    );
    assert.equal(
      content.includes("missing_interior"),
      false,
      "worker should not escalate based on missing interior candidates anymore"
    );
    assert.equal(
      content.includes("subthreshold_interior"),
      false,
      "worker should not escalate based on interior verification anymore"
    );
    assert.ok(
      content.includes("slice(0, 3)"),
      "worker should cap Stagehand escalation to three pages"
    );
    assert.ok(
      content.includes("Math.min(90_000"),
      "worker should enforce a 90-second Stagehand/job timeout cap"
    );
    assert.ok(
      content.includes("stagehand_deadline_exceeded"),
      "worker should stop Stagehand when the bounded runtime expires"
    );
  });

  it("wires website crawl polling into the agency worker loop and health snapshot", async () => {
    const content = await readFile("agency/src/index.js", "utf-8");

    assert.ok(
      content.includes("processWebsiteCrawlBatch"),
      "agency index should run website crawl batches in the worker loop"
    );
    assert.ok(
      content.includes("website_crawl_jobs"),
      "agency health payload should include website crawl job counts"
    );
  });
});
