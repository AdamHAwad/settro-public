import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import {
  buildAcquisitionSnapshot,
  verifyMcpAttributionFields,
} from "../../web/src/lib/acquisition/server.js";
import { mergeFirstTouch } from "../../web/src/lib/acquisition/shared.js";

function sign(fields, secret) {
  const payload = Object.entries(fields)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return createHmac("sha256", secret).update(payload).digest("base64url");
}

test("mergeFirstTouch preserves an existing MCP first touch when later generic traffic arrives", () => {
  const existing = {
    utm_source: "mcp",
    utm_medium: "remote_server",
    utm_campaign: "mcp_estimate_missed_call_loss",
    utm_content: "demo_request",
    mcp_server: "settro_sales_team",
    mcp_tool: "estimate_missed_call_loss",
    mcp_run_id: "run_123",
    mcp_cta: "demo_request",
    mcp_sig: "sig",
  };
  const incoming = {
    utm_source: "google",
    utm_medium: "cpc",
    utm_campaign: "brand",
  };

  assert.deepEqual(mergeFirstTouch(existing, incoming), existing);
});

test("mergeFirstTouch upgrades generic first touch to MCP when a verified-shaped MCP click arrives later", () => {
  const existing = {
    utm_source: "google",
    utm_medium: "cpc",
    utm_campaign: "brand",
  };
  const incoming = {
    utm_source: "mcp",
    utm_medium: "remote_server",
    utm_campaign: "mcp_generate_settro_fit_summary",
    utm_content: "demo_request",
    mcp_server: "settro_sales_team",
    mcp_tool: "generate_settro_fit_summary",
    mcp_run_id: "run_456",
    mcp_cta: "demo_request",
    mcp_sig: "sig",
  };

  assert.deepEqual(mergeFirstTouch(existing, incoming), incoming);
});

test("verified MCP attribution snapshots only trust a matching signature", () => {
  const secret = "test-secret";
  const signedFields = {
    utm_source: "mcp",
    utm_medium: "remote_server",
    utm_campaign: "mcp_estimate_missed_call_loss",
    utm_content: "demo_request",
    mcp_server: "settro_sales_team",
    mcp_tool: "estimate_missed_call_loss",
    mcp_run_id: "run_789",
    mcp_cta: "demo_request",
  };

  const valid = {
    ...signedFields,
    mcp_sig: sign(signedFields, secret),
  };
  const invalid = {
    ...valid,
    mcp_cta: "calculator",
  };

  assert.equal(verifyMcpAttributionFields(valid, secret), true);
  assert.equal(verifyMcpAttributionFields(invalid, secret), false);

  const snapshot = buildAcquisitionSnapshot(valid, secret, new Date("2026-03-31T12:00:00.000Z"));
  assert.equal(snapshot?.verifiedMcpSignature, true);
  assert.equal(snapshot?.sourcePrimary, "mcp");
  assert.equal(snapshot?.sourceDetail, "estimate_missed_call_loss:demo_request");
});

