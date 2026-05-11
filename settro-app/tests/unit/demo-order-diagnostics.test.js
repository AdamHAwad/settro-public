import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("demo order flow keeps structured diagnostics around request, cart build, and outbound send", async () => {
  const [
    demoRouteSource,
    orderOrchestratorSource,
    customerMessagingSource,
    channelSendSource,
  ] =
    await Promise.all([
      fs.readFile("src/routes/demo.js", "utf8"),
      fs.readFile("src/services/order-orchestrator.js", "utf8"),
      fs.readFile("src/services/customer-messaging.js", "utf8"),
      fs.readFile("src/services/state-machine/channel-send.js", "utf8"),
    ]);

  assert.match(
    demoRouteSource,
    /\[Demo\] Clover demo message processed/,
    "the demo route should log the final state-machine result for each demo message"
  );

  assert.match(
    orderOrchestratorSource,
    /cart ready; sending customer confirmation/,
    "the cart builder should log the cart-ready to outbound-send boundary"
  );

  assert.match(
    customerMessagingSource,
    /Allowing demo SMS send without configured sender/,
    "customer messaging should log when the demo path bypasses the normal SMS sender requirement"
  );

  assert.match(
    channelSendSource,
    /Routing outbound message to channel/,
    "channel routing should log the final handoff into SMS or social delivery"
  );
});
