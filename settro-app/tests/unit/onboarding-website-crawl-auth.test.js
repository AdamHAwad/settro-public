import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { pathToFileURL } from "node:url";

async function loadWebsiteCrawlRouter() {
  const moduleUrl = new URL(
    `./src/routes/onboarding-website-crawl.js?cacheBust=${Date.now()}_${Math.random()}`,
    pathToFileURL(`${process.cwd()}/`)
  );
  const mod = await import(moduleUrl.href);
  return mod.default;
}

test("website crawl routes fail closed when INTERNAL_API_KEY is missing", async () => {
  const original = process.env.INTERNAL_API_KEY;
  delete process.env.INTERNAL_API_KEY;

  try {
    const router = await loadWebsiteCrawlRouter();
    const app = express();
    app.use(express.json());
    app.use("/onboarding", router);

    const response = await request(app)
      .post("/onboarding/website-crawl/start")
      .send({});

    assert.equal(response.status, 503);
    assert.equal(response.body.error, "Website crawl endpoint unavailable");
  } finally {
    if (typeof original === "string") {
      process.env.INTERNAL_API_KEY = original;
    } else {
      delete process.env.INTERNAL_API_KEY;
    }
  }
});

test("website crawl routes reject requests without the configured INTERNAL_API_KEY", async () => {
  const original = process.env.INTERNAL_API_KEY;
  process.env.INTERNAL_API_KEY = "settro-onboarding-secret";

  try {
    const router = await loadWebsiteCrawlRouter();
    const app = express();
    app.use(express.json());
    app.use("/onboarding", router);

    const [startResponse, statusResponse, latestResponse] = await Promise.all([
      request(app).post("/onboarding/website-crawl/start").send({}),
      request(app).get("/onboarding/website-crawl/status/job_123"),
      request(app).get("/onboarding/website-crawl/latest?restaurantId=rest_123"),
    ]);

    assert.equal(startResponse.status, 401);
    assert.equal(startResponse.body.error, "Unauthorized");
    assert.equal(statusResponse.status, 401);
    assert.equal(statusResponse.body.error, "Unauthorized");
    assert.equal(latestResponse.status, 401);
    assert.equal(latestResponse.body.error, "Unauthorized");
  } finally {
    if (typeof original === "string") {
      process.env.INTERNAL_API_KEY = original;
    } else {
      delete process.env.INTERNAL_API_KEY;
    }
  }
});
