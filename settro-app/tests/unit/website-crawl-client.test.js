import test from "node:test";
import assert from "node:assert/strict";

const originalFetch = global.fetch;
const originalWindow = global.window;

test.afterEach(() => {
  global.fetch = originalFetch;
  global.window = originalWindow;
});

test("waitForWebsiteCrawlResult returns early for onboarding once six verified food candidates are available", async () => {
  const { waitForWebsiteCrawlResult } = await import(
    "../../web/src/lib/website-crawl-client.ts"
  );

  const runningPayload = {
    jobId: "crawl-1",
    status: "running",
    food_image_candidates: [
      "https://images.example.com/food-1.jpg",
      "https://images.example.com/food-2.jpg",
      "https://images.example.com/food-3.jpg",
      "https://images.example.com/food-4.jpg",
      "https://images.example.com/food-5.jpg",
      "https://images.example.com/food-6.jpg",
    ],
    progress: { phase: "rank" },
  };

  const succeededPayload = {
    jobId: "crawl-1",
    status: "succeeded",
    food_image_candidates: [
      ...runningPayload.food_image_candidates,
      "https://images.example.com/food-7.jpg",
    ],
  };

  const payloads = [runningPayload, succeededPayload];
  let fetchCallCount = 0;

  global.window = {
    setTimeout,
    clearTimeout,
  };
  global.fetch = async () => {
    const payload = payloads[Math.min(fetchCallCount, payloads.length - 1)];
    fetchCallCount += 1;
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => payload,
    };
  };

  const payload = await waitForWebsiteCrawlResult({
    jobId: "crawl-1",
    initialPollAfterMs: 1,
    minimumFoodCandidateCount: 6,
  });

  assert.equal(payload.status, "running");
  assert.deepEqual(payload.food_image_candidates, runningPayload.food_image_candidates);
  assert.equal(fetchCallCount, 1);
});

test("waitForWebsiteCrawlResult keeps default callers on terminal-only completion", async () => {
  const { waitForWebsiteCrawlResult } = await import(
    "../../web/src/lib/website-crawl-client.ts"
  );

  const payloads = [
    {
      jobId: "crawl-1",
      status: "running",
      food_image_candidates: [
        "https://images.example.com/food-1.jpg",
        "https://images.example.com/food-2.jpg",
        "https://images.example.com/food-3.jpg",
        "https://images.example.com/food-4.jpg",
        "https://images.example.com/food-5.jpg",
        "https://images.example.com/food-6.jpg",
      ],
      progress: { phase: "rank" },
    },
    {
      jobId: "crawl-1",
      status: "succeeded",
      food_image_candidates: [
        "https://images.example.com/food-1.jpg",
        "https://images.example.com/food-2.jpg",
        "https://images.example.com/food-3.jpg",
        "https://images.example.com/food-4.jpg",
        "https://images.example.com/food-5.jpg",
        "https://images.example.com/food-6.jpg",
        "https://images.example.com/food-7.jpg",
      ],
    },
  ];
  let fetchCallCount = 0;

  global.window = {
    setTimeout,
    clearTimeout,
  };
  global.fetch = async () => {
    const payload = payloads[Math.min(fetchCallCount, payloads.length - 1)];
    fetchCallCount += 1;
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => payload,
    };
  };

  const payload = await waitForWebsiteCrawlResult({
    jobId: "crawl-1",
    initialPollAfterMs: 1,
  });

  assert.equal(payload.status, "succeeded");
  assert.equal(fetchCallCount, 2);
});
