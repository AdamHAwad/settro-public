import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Greeting Flow Parity', () => {
  it('keeps SMS GREETING flow in WAITING_GREETING_YN until customer responds', async () => {
    const content = await readFile('src/services/state-machine.js', 'utf-8');
    const match = content.match(/async function startGreetingFlow\([\s\S]*?\n}\n/);

    assert.ok(match, 'startGreetingFlow should exist');
    const body = match[0];

    assert.ok(
      body.includes("await transitionState(conversation.id, 'WAITING_GREETING_YN');"),
      'SMS greeting flow should transition to WAITING_GREETING_YN'
    );
    assert.ok(
      !body.includes("await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');"),
      'SMS greeting flow should not skip directly to WAITING_FULFILLMENT_CHOICE'
    );
    assert.ok(
      !body.includes('return startAIOrderFlow('),
      'SMS greeting flow should not jump directly into AI order flow'
    );
  });

  it('routes WAITING_GREETING_YN through the unified greeting handler for SMS', async () => {
    const content = await readFile('src/services/state-machine/handlers/core.js', 'utf-8');

    assert.ok(
      content.includes('handleGreetingResponseUnified'),
      'Core handlers should depend on handleGreetingResponseUnified'
    );
    assert.ok(
      content.includes('WAITING_GREETING_YN'),
      'Core handlers should define WAITING_GREETING_YN'
    );
  });

  it('keeps greeting response logic channel-agnostic', async () => {
    const content = await readFile('src/services/state-machine.js', 'utf-8');

    assert.ok(
      content.includes('async function handleGreetingResponseUnified('),
      'state machine should define a unified greeting response handler'
    );
    assert.ok(
      content.includes('sendToChannel(channelCtx'),
      'unified greeting handler should send channel-agnostic responses'
    );
    assert.ok(
      content.includes('startPickupOrderFromGreeting'),
      'unified greeting handler should share pickup flow logic across channels'
    );
  });
});
