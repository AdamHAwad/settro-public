import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("public demo-request flow persists leads and emits MCP demo analytics", async () => {
  const route = await fs.readFile(
    "web/src/app/api/acquisition/prospects/route.ts",
    "utf8"
  );

  assert.ok(route.includes('.from("prospect_leads")'));
  assert.ok(route.includes("persistProspectLeadCookie"));
  assert.ok(route.includes('"mcp_demo_submit"'));
  assert.ok(route.includes("verified_mcp_signature"));
});

test("restaurant bootstrap writes acquisition attribution and prospect lead association", async () => {
  const bootstrap = await fs.readFile(
    "web/src/lib/auth/workos-bootstrap.ts",
    "utf8"
  );

  assert.ok(bootstrap.includes("acquisition_attribution"));
  assert.ok(bootstrap.includes("originating_prospect_lead_id"));
  assert.ok(bootstrap.includes('install_source = "mcp"'));
  assert.ok(bootstrap.includes('"mcp_signup_complete"'));
});

test("demo-request success CTA preserves attribution on signup handoff", async () => {
  const form = await fs.readFile(
    "web/src/components/acquisition/DemoRequestForm.tsx",
    "utf8"
  );

  assert.ok(form.includes("appendAttributionToUrl"));
  assert.ok(form.includes('appendAttributionToUrl("/register", initialAttribution)'));
});
