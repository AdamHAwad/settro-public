import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.js";
import type { ServiceConfig } from "../src/types.js";
import { encodeRedirectToken } from "../src/redirect-token.js";

function createConfig(): ServiceConfig {
  return {
    port: 0,
    baseUrl: "http://127.0.0.1:0",
    landingBaseUrl: "https://settro.net",
    appBaseUrl: "https://app.settro.net",
    attributionSecret: "test-secret",
    ga4MeasurementId: null,
    ga4ApiSecret: null,
    toolTimeoutMs: 3_000,
    redirectTtlSeconds: 1_800,
  };
}

const servers: Array<{ close: () => void }> = [];

afterEach(() => {
  while (servers.length > 0) {
    const server = servers.pop();
    server?.close();
  }
});

async function startServer() {
  const config = createConfig();
  const app = createApp(config);
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  servers.push(server);
  const address = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${address.port}`;
  config.baseUrl = origin;
  return { origin, config: { ...config, baseUrl: origin } };
}

function mcpHeaders() {
  return {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-03-26",
  };
}

function activeRedirectWindow() {
  const issuedAt = new Date(Date.now() - 60_000);
  const expiresAt = new Date(Date.now() + 30 * 60_000);
  return {
    issued_at: issuedAt.toISOString(),
    expires_at: expiresAt.toISOString(),
  };
}

test("healthz and server metadata endpoints are live", async () => {
  const { origin } = await startServer();

  const health = await fetch(`${origin}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  const metadata = await fetch(`${origin}/server.json`);
  assert.equal(metadata.status, 200);
  const parsed = await metadata.json();
  assert.equal(parsed.name, "net.settro/sales-team");
  assert.ok(parsed.description.length <= 100);
  assert.equal(parsed.remotes[0].type, "streamable-http");
});

test("MCP tools/list returns the public four-tool surface", async () => {
  const { origin } = await startServer();

  const response = await fetch(`${origin}/mcp`, {
    method: "POST",
    headers: mcpHeaders(),
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    }),
  });

  assert.equal(response.status, 200);
  const payload = await response.json();
  const tools = payload.result?.tools ?? [];
  assert.equal(tools.length, 4);
  assert.deepEqual(
    tools.map((tool: { name: string }) => tool.name).sort(),
    [
      "assess_social_ordering_readiness",
      "compare_direct_order_recovery_options",
      "estimate_missed_call_loss",
      "generate_settro_fit_summary",
    ]
  );
});

test("MCP tools/call returns content, structuredContent, and signed click links", async () => {
  const { origin } = await startServer();

  const response = await fetch(`${origin}/mcp`, {
    method: "POST",
    headers: mcpHeaders(),
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "estimate_missed_call_loss",
        arguments: {
          calls_per_week: 100,
        },
      },
    }),
  });

  assert.equal(response.status, 200);
  const payload = await response.json();
  const result = payload.result;
  assert.equal(typeof result.content[0].text, "string");
  assert.equal(result.structuredContent.answer_version, "v1");
  assert.match(result.structuredContent.run_id, /^[0-9a-f-]{36}$/i);
  assert.equal(result.structuredContent.links[0].href.startsWith(`${origin}/c/`), true);
});

test("invalid tool inputs return a readable validation error", async () => {
  const { origin } = await startServer();

  const response = await fetch(`${origin}/mcp`, {
    method: "POST",
    headers: mcpHeaders(),
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "estimate_missed_call_loss",
        arguments: {
          calls_per_week: 0,
        },
      },
    }),
  });

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.result?.isError, true);
  assert.match(
    payload.result?.content?.[0]?.text || "",
    /Input validation error|Too small/i
  );
});

test("signed redirects append verified MCP attribution parameters", async () => {
  const { origin, config } = await startServer();
  const window = activeRedirectWindow();
  const token = encodeRedirectToken(
    {
      tool: "estimate_missed_call_loss",
      run_id: "018f20ff-8e22-7d55-b35e-4ddfdbb12345",
      route_id: "calculator",
      cta_kind: "calculator",
      issued_at: window.issued_at,
      expires_at: window.expires_at,
    },
    config.attributionSecret
  );

  const response = await fetch(`${origin}/c/${token}`, {
    redirect: "manual",
  });
  const location = response.headers.get("location");

  assert.equal(response.status, 302);
  assert.ok(location);
  assert.match(location || "", /utm_source=mcp/);
  assert.match(location || "", /mcp_tool=estimate_missed_call_loss/);
  assert.match(location || "", /mcp_sig=/);
});

test("tampered or expired redirect tokens fail closed with no redirect", async () => {
  const { origin, config } = await startServer();
  const window = activeRedirectWindow();
  const validToken = encodeRedirectToken(
    {
      tool: "generate_settro_fit_summary",
      run_id: "018f20ff-8e22-7d55-b35e-4ddfdbb12345",
      route_id: "demo_request",
      cta_kind: "demo_request",
      issued_at: window.issued_at,
      expires_at: window.expires_at,
    },
    config.attributionSecret
  );
  const expiredToken = encodeRedirectToken(
    {
      tool: "generate_settro_fit_summary",
      run_id: "018f20ff-8e22-7d55-b35e-4ddfdbb12345",
      route_id: "demo_request",
      cta_kind: "demo_request",
      issued_at: "2020-03-31T10:00:00.000Z",
      expires_at: "2020-03-31T10:30:00.000Z",
    },
    config.attributionSecret
  );

  const tampered = await fetch(`${origin}/c/not-a-real-token`, {
    redirect: "manual",
  });
  const expired = await fetch(`${origin}/c/${expiredToken}`, {
    redirect: "manual",
  });

  assert.equal(tampered.status, 400);
  assert.equal(tampered.headers.get("location"), null);
  assert.equal(expired.status, 400);
  assert.equal(expired.headers.get("location"), null);
});

test("redirect tokens cannot resolve arbitrary URLs", async () => {
  const { origin, config } = await startServer();
  const window = activeRedirectWindow();
  const token = encodeRedirectToken(
    {
      tool: "estimate_missed_call_loss",
      run_id: "018f20ff-8e22-7d55-b35e-4ddfdbb12345",
      route_id: "https://evil.example" as never,
      cta_kind: "calculator",
      issued_at: window.issued_at,
      expires_at: window.expires_at,
    },
    config.attributionSecret
  );

  const response = await fetch(`${origin}/c/${token}`, {
    redirect: "manual",
  });

  assert.equal(response.status, 400);
  assert.equal(response.headers.get("location"), null);
});
