import test from "node:test";
import assert from "node:assert/strict";
import { Ga4Client } from "../src/ga4.js";

test("GA4 failures never throw back into callers", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("boom");
  }) as typeof fetch;

  const client = new Ga4Client({
    measurementId: "G-TEST",
    apiSecret: "secret",
  });

  await assert.doesNotReject(() =>
    client.sendEvent("mcp_tool_call", { mcp_tool: "estimate_missed_call_loss" }, "seed")
  );

  globalThis.fetch = originalFetch;
});
