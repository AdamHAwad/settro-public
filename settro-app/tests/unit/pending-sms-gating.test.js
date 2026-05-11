import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Pending SMS Gating', () => {
  it('blocks inbound SMS order processing while twilio_number_status is not active', async () => {
    const content = await readFile('src/lib/webhook-handlers.js', 'utf-8');

    assert.ok(
      content.includes("if (r.twilio_number_status !== 'active')"),
      'webhook handler should block inbound SMS while number is pending/inactive',
    );
    assert.ok(
      content.includes("reason: 'twilio_number_pending'"),
      'webhook handler should record explicit pending reason',
    );
  });

  it('blocks outbound SMS sending while twilio_number_status is not active', async () => {
    const smsContent = await readFile('src/services/sms.js', 'utf-8');
    const messagingContent = await readFile('src/services/messaging.js', 'utf-8');

    assert.ok(
      smsContent.includes("twilioNumberStatus !== 'active'"),
      'sms service should enforce active-status requirement',
    );
    assert.ok(
      messagingContent.includes("twilioNumberStatus !== 'active'"),
      'messaging service SMS path should enforce active-status requirement',
    );
    assert.ok(
      smsContent.includes('SMS sending is disabled while Twilio number status is'),
      'sms service should provide explicit pending-status error',
    );
  });

  it('keeps missed-call recovery disabled while number is pending', async () => {
    const voiceRoute = await readFile('src/routes/voice.js', 'utf-8');

    assert.ok(
      voiceRoute.includes("twilio_number_status !== 'active'"),
      'voice route should block missed-call SMS recovery while pending',
    );
  });
});

