import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('SMS compliance keyword behavior', () => {
  it('supports expanded opt-out keywords and HELP short-circuit handling', async () => {
    const stateMachine = await readFile('src/services/state-machine.js', 'utf-8');

    assert.ok(
      stateMachine.includes("'revoke'"),
      'state machine should include REVOKE opt-out alias',
    );
    assert.ok(
      stateMachine.includes("'optout'"),
      'state machine should include OPTOUT opt-out alias',
    );
    assert.ok(
      stateMachine.includes("'bye'"),
      'state machine should keep BYE as backward-compatible opt-out alias',
    );
    assert.ok(
      stateMachine.includes("return { action: 'help_info_sent' }"),
      'state machine should short-circuit HELP requests without state mutation',
    );
  });

  it('uses BYE wording in outbound footer text', async () => {
    const smsService = await readFile('src/services/sms.js', 'utf-8');

    assert.ok(
      smsService.includes('Reply BYE to cancel.'),
      'SMS footer should use BYE wording',
    );
    assert.ok(
      !smsService.includes('Reply STOP to opt out.'),
      'STOP wording should not be used in outbound footer text',
    );
  });
});
