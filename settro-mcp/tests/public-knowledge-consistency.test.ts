import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  DEFAULT_AVERAGE_ORDER_VALUE_USD,
  DEFAULT_MISSED_CALL_RATE_PERCENT,
  ROUTE_MAP,
  STARTING_AT_USD,
  WEEKS_PER_MONTH,
} from "../src/public-knowledge.js";

test("curated pricing and calculator defaults match the public repo truth", async () => {
  const calculator = await readFile(
    new URL("../../settro-landing/frontend/src/pages/Calculator.tsx", import.meta.url),
    "utf8"
  );
  const appUtils = await readFile(
    new URL("../../settro-app/web/src/lib/utils.ts", import.meta.url),
    "utf8"
  );

  assert.ok(calculator.includes(`useState(100)`));
  assert.ok(calculator.includes(`useState(${DEFAULT_AVERAGE_ORDER_VALUE_USD})`));
  assert.ok(calculator.includes(`useState(${DEFAULT_MISSED_CALL_RATE_PERCENT})`));
  assert.ok(calculator.includes(`* ${WEEKS_PER_MONTH}`));
  assert.ok(appUtils.includes(`minimal: ${STARTING_AT_USD}`));
});

test("curated destination routes match current public landing and app paths", async () => {
  const seoManifest = await readFile(
    new URL("../../settro-landing/frontend/src/seo/seoManifest.json", import.meta.url),
    "utf8"
  );

  assert.ok(seoManifest.includes(`"path": "${ROUTE_MAP.calculator.path}"`));
  assert.ok(seoManifest.includes(`"path": "${ROUTE_MAP.square_solution.path}"`));
  assert.ok(seoManifest.includes(`"path": "${ROUTE_MAP.clover_solution.path}"`));
  assert.ok(seoManifest.includes(`"path": "${ROUTE_MAP.social_solution.path}"`));
  assert.ok(seoManifest.includes(`"path": "${ROUTE_MAP.playbook.path}"`));
  assert.equal(ROUTE_MAP.demo_request.path, "/demo-request");
});

test("service source does not import Supabase or customer data clients", async () => {
  const sourceFiles = [
    "../src/app.ts",
    "../src/config.ts",
    "../src/ga4.ts",
    "../src/logger.ts",
    "../src/mcp-server.ts",
    "../src/public-knowledge.ts",
    "../src/rate-limit.ts",
    "../src/redirect-token.ts",
    "../src/tools.ts",
  ];

  for (const file of sourceFiles) {
    const content = await readFile(new URL(file, import.meta.url), "utf8");
    assert.equal(content.includes("@supabase/"), false, `${file} must not import Supabase`);
    assert.equal(content.includes("SUPABASE_SERVICE_ROLE_KEY"), false, `${file} must not reference service-role env vars`);
    assert.equal(content.includes("createAdminClient"), false, `${file} must not import admin data clients`);
  }
});
