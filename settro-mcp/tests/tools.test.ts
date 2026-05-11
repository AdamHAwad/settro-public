import test from "node:test";
import assert from "node:assert/strict";
import type { ServiceConfig, ToolExecutionContext } from "../src/types.js";
import {
  assessSocialOrderingReadiness,
  compareDirectOrderRecoveryOptions,
  estimateMissedCallLoss,
  generateSettroFitSummary,
} from "../src/tools.js";

function createConfig(): ServiceConfig {
  return {
    port: 3000,
    baseUrl: "http://localhost:3000",
    landingBaseUrl: "https://settro.net",
    appBaseUrl: "https://app.settro.net",
    attributionSecret: "test-secret",
    ga4MeasurementId: null,
    ga4ApiSecret: null,
    toolTimeoutMs: 3_000,
    redirectTtlSeconds: 1_800,
  };
}

function createContext(): ToolExecutionContext {
  return {
    config: createConfig(),
    now: new Date("2026-03-31T12:00:00.000Z"),
    requestLog: {
      requestId: "req-1",
      tool: null,
      runId: null,
      ipHash: "iphash",
      userAgentHash: "uahash",
      startedAt: Date.now(),
      status: "ok",
    },
    createRedirectLink: (_tool, routeId, placement) => ({
      route_id: routeId,
      cta_kind: routeId,
      placement,
      label: routeId,
      href: `http://localhost:3000/c/${routeId}-${placement}`,
    }),
  };
}

test("estimate_missed_call_loss uses the exact public calculator formula", () => {
  const result = estimateMissedCallLoss(
    {
      calls_per_week: 100,
    },
    createContext()
  );

  assert.equal(result.structuredContent.monthly_missed_calls, 173.2);
  assert.equal(result.structuredContent.monthly_loss_usd, 6062);
  assert.equal(result.structuredContent.annual_loss_usd, 72744);
  assert.equal(result.structuredContent.links[0].route_id, "demo_request");
  assert.equal(result.structuredContent.links[1].route_id, "missed_call_solution");
});

test("compare_direct_order_recovery_options marks unsupported POS as conditional", () => {
  const result = compareDirectOrderRecoveryOptions(
    {
      pos_system: "other",
      primary_channel: "mixed",
      wants_direct_orders: true,
    },
    createContext()
  );

  assert.equal(result.structuredContent.best_fit, "settro_direct_order_recovery");
  assert.equal(result.structuredContent.integration_confidence, "conditional");
  assert.equal(result.structuredContent.links[0].route_id, "missed_call_solution");
});

test("compare_direct_order_recovery_options prefers marketplace redirect when direct orders are not wanted", () => {
  const result = compareDirectOrderRecoveryOptions(
    {
      pos_system: "square",
      primary_channel: "instagram",
      wants_direct_orders: false,
    },
    createContext()
  );

  assert.equal(result.structuredContent.best_fit, "marketplace_redirect");
});

test("assess_social_ordering_readiness uses the exact 100-point rubric and tier thresholds", () => {
  const high = assessSocialOrderingReadiness(
    {
      pos_system: "square",
      has_instagram_business_account: true,
      has_facebook_page: true,
      publishes_promo_content_weekly: true,
      can_reply_to_messages_within_5_minutes: true,
      wants_direct_orders_without_marketplace_commission: true,
    },
    createContext()
  );

  const medium = assessSocialOrderingReadiness(
    {
      pos_system: "unknown",
      has_instagram_business_account: true,
      has_facebook_page: true,
      publishes_promo_content_weekly: false,
      can_reply_to_messages_within_5_minutes: true,
      wants_direct_orders_without_marketplace_commission: true,
    },
    createContext()
  );

  const low = assessSocialOrderingReadiness(
    {
      pos_system: "other",
      has_instagram_business_account: false,
      has_facebook_page: false,
      publishes_promo_content_weekly: false,
      can_reply_to_messages_within_5_minutes: false,
      wants_direct_orders_without_marketplace_commission: false,
    },
    createContext()
  );

  assert.equal(high.structuredContent.score, 100);
  assert.equal(high.structuredContent.tier, "high");
  assert.equal(high.structuredContent.links[0].route_id, "demo_request");
  assert.deepEqual(
    high.structuredContent.links.map((link) => link.route_id),
    ["demo_request", "social_solution"]
  );

  assert.equal(medium.structuredContent.score, 70);
  assert.equal(medium.structuredContent.tier, "medium");
  assert.equal(medium.structuredContent.links[0].route_id, "social_solution");
  assert.deepEqual(
    medium.structuredContent.links.map((link) => link.route_id),
    ["social_solution", "demo_request"]
  );

  assert.equal(low.structuredContent.score, 0);
  assert.equal(low.structuredContent.tier, "low");
  assert.equal(low.structuredContent.links[0].route_id, "playbook");
});

test("generate_settro_fit_summary enforces the other-POS override ceiling", () => {
  const result = generateSettroFitSummary(
    {
      pos_system: "other",
      missed_calls_problem: "high",
      social_ordering_interest: "high",
      needs_text_ordering: true,
      needs_instagram_or_facebook_ordering: true,
      wants_month_to_month_pricing: true,
    },
    createContext()
  );

  assert.equal(result.structuredContent.score, 70);
  assert.equal(result.structuredContent.verdict, "partial_fit");
});
