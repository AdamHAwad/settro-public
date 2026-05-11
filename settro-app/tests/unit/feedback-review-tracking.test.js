import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("web feedback route creates tracked google review links instead of returning direct links", async () => {
  const route = await fs.readFile(
    "web/src/app/api/feedback/[orderId]/route.ts",
    "utf8"
  );

  assert.ok(route.includes('import { getBackendApiBaseUrl } from "@/lib/runtime-urls"'));
  assert.ok(route.includes('import crypto from "node:crypto"'));
  assert.ok(route.includes('function generateReviewToken(): string'));
  assert.ok(route.includes('crypto.randomBytes(24).toString("base64url")'));
  assert.ok(route.includes("google_place_id"));
  assert.ok(route.includes('platform: "google"'));
  assert.ok(route.includes("token,"));
  assert.ok(route.includes('status: "sent"'));
  assert.ok(route.includes('url: `${getBackendApiBaseUrl()}/review/${reviewRequest.token}`'));
});

test("dashboard google review metric remains click-based, separate from feedback ratings", async () => {
  const queries = await fs.readFile(
    "web/src/lib/dashboard/query-loaders.ts",
    "utf8"
  );

  assert.ok(queries.includes('.from("review_requests")'));
  assert.ok(queries.includes('.eq("platform", "google")'));
  assert.ok(queries.includes('.not("clicked_at", "is", null)'));
  assert.ok(!queries.includes('.from("order_feedback").select("rating")'));
});

test("review redirect route marks review requests clicked only when the tracked link is opened", async () => {
  const reviewRoute = await fs.readFile("src/routes/review.js", "utf8");

  assert.ok(reviewRoute.includes("GET /review/:token"));
  assert.ok(reviewRoute.includes("WHERE token = $1"));
  assert.ok(reviewRoute.includes("if (!rr.clicked_at)"));
  assert.ok(reviewRoute.includes("SET clicked_at = NOW(), status = 'clicked'"));
  assert.ok(reviewRoute.includes("return res.redirect(302, reviewUrl)"));
});
