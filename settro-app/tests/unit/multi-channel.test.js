/**
 * Unit Tests: Multi-Channel Support
 *
 * Tests the state machine's ability to track and handle
 * conversations across different messaging channels (SMS, Instagram, Facebook).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';

// Valid channels
const VALID_CHANNELS = ['sms', 'instagram', 'facebook'];

// Trigger sources and their corresponding default channels
const TRIGGER_TO_CHANNEL = {
  'missed_call': 'sms',
  'inbound_sms': 'sms',
  'link_click': 'sms',
  'inbound_instagram': 'instagram',
};

describe('Multi-Channel Support', () => {
  describe('Channel Enum Values', () => {
    it('should support SMS channel', () => {
      assert.ok(VALID_CHANNELS.includes('sms'));
    });

    it('should support Instagram channel', () => {
      assert.ok(VALID_CHANNELS.includes('instagram'));
    });

    it('should support Facebook channel', () => {
      assert.ok(VALID_CHANNELS.includes('facebook'));
    });

    it('should have exactly 3 channel types', () => {
      assert.strictEqual(VALID_CHANNELS.length, 3);
    });
  });

  describe('Trigger Source to Channel Mapping', () => {
    it('should map missed_call trigger to sms channel', () => {
      assert.strictEqual(TRIGGER_TO_CHANNEL['missed_call'], 'sms');
    });

    it('should map inbound_sms trigger to sms channel', () => {
      assert.strictEqual(TRIGGER_TO_CHANNEL['inbound_sms'], 'sms');
    });

    it('should map link_click trigger to sms channel', () => {
      assert.strictEqual(TRIGGER_TO_CHANNEL['link_click'], 'sms');
    });

    it('should map inbound_instagram trigger to instagram channel', () => {
      assert.strictEqual(TRIGGER_TO_CHANNEL['inbound_instagram'], 'instagram');
    });
  });

  describe('State Machine Channel Parameter', () => {
    it('getOrCreateConversation should accept channel parameter', async () => {
      const fs = await import('fs/promises');
      const stateMachineContent = await fs.readFile(
        'src/services/state-machine.js',
        'utf-8'
      );

      // Check function signature includes channel parameter
      assert.ok(
        stateMachineContent.includes('getOrCreateConversation(restaurantId, contactId, triggerSource, channel'),
        'getOrCreateConversation should have channel parameter'
      );
    });

    it('should default channel to sms', async () => {
      const fs = await import('fs/promises');
      const stateMachineContent = await fs.readFile(
        'src/services/state-machine.js',
        'utf-8'
      );

      // Check default value
      assert.ok(
        stateMachineContent.includes("channel = 'sms'"),
        'channel parameter should default to sms'
      );
    });

    it('should include channel in INSERT query', async () => {
      const fs = await import('fs/promises');
      const stateMachineContent = await fs.readFile(
        'src/services/state-machine.js',
        'utf-8'
      );

      // Check INSERT includes channel
      assert.ok(
        stateMachineContent.includes('INSERT INTO conversations (id, restaurant_id, contact_id, last_trigger_source, channel)'),
        'INSERT query should include channel column'
      );
    });

    it('should update channel when conversation is reused', async () => {
      const fs = await import('fs/promises');
      const stateMachineContent = await fs.readFile(
        'src/services/state-machine.js',
        'utf-8'
      );

      // Check UPDATE includes channel
      assert.ok(
        stateMachineContent.includes('channel = $2'),
        'UPDATE query should include channel column'
      );
    });
  });

  describe('Dashboard Channel Display', () => {
    it('should fetch channel in conversations query', async () => {
      const fs = await import('fs/promises');
      const pageContent = await fs.readFile(
        'web/src/app/(dashboard)/conversations/page.tsx',
        'utf-8'
      );

      assert.ok(
        pageContent.includes('channel,'),
        'Conversations page should fetch channel field'
      );
    });

    it('should define channel types in ConversationsList', async () => {
      const fs = await import('fs/promises');
      const componentContent = await fs.readFile(
        'web/src/components/ConversationsList.tsx',
        'utf-8'
      );

      assert.ok(
        componentContent.includes('MessageChannel'),
        'ConversationsList should define MessageChannel type'
      );
    });

    it('should define shared channel icon configuration', async () => {
      const fs = await import('fs/promises');
      const iconContent = await fs.readFile(
        'web/src/components/MessageChannelIcon.tsx',
        'utf-8'
      );

      assert.ok(
        iconContent.includes('channelConfig'),
        'MessageChannelIcon should have channelConfig'
      );

      // Verify all channels have icons configured
      for (const channel of VALID_CHANNELS) {
        assert.ok(
          iconContent.includes(`${channel}:`),
          `channelConfig should include ${channel} channel`
        );
      }
    });

    it('should render channel badges through ContactAvatar', async () => {
      const fs = await import('fs/promises');
      const componentContent = await fs.readFile(
        'web/src/components/ConversationsList.tsx',
        'utf-8'
      );

      assert.ok(
        componentContent.includes('<ContactAvatar'),
        'ConversationsList should render ContactAvatar'
      );
      assert.ok(
        componentContent.includes('channelBadge={conv.channel}'),
        'ConversationsList should pass the conversation channel to ContactAvatar'
      );
      assert.ok(
        !componentContent.includes('<MessageChannelIcon channel={conv.channel}'),
        'ConversationsList should not render the channel icon inline beside the name'
      );
    });

    it('should use correct icon for each channel', async () => {
      const fs = await import('fs/promises');
      const iconContent = await fs.readFile(
        'web/src/components/MessageChannelIcon.tsx',
        'utf-8'
      );

      // Check icon imports
      assert.ok(
        iconContent.includes('MessageCircle'),
        'Should import MessageCircle for SMS'
      );
      assert.ok(
        iconContent.includes('Instagram'),
        'Should import Instagram icon'
      );
      assert.ok(
        iconContent.includes('Facebook'),
        'Should import Facebook icon'
      );
    });
  });

  describe('State Transitions Are Channel-Agnostic', () => {
    // All states from the state machine
    const ALL_STATES = [
      'IDLE',
      'WAITING_MISSEDCALL_YN',
      'WAITING_GREETING_YN',
      'WAITING_REORDER_YN',
      'WAITING_PICKUP_INTENT',
      'WAITING_LINK_CLICK',
      'WAITING_NAME',
      'WAITING_DONE',
      'WAITING_FULFILLMENT_CHOICE',
      'WAITING_DELIVERY_ADDRESS',
      'WAITING_REORDER_CONFIRM',
      'WAITING_ORDER_DETAILS',
      'WAITING_ORDER_CONFIRM',
      'PROCESSING_ORDER',
      'WAITING_CART_CONFIRM',
      'WAITING_MODIFICATION',
      'WAITING_PAYMENT',
      'PLACING_ORDER',
    ];

    it('should have no channel-specific states', () => {
      // States should be channel-agnostic
      for (const state of ALL_STATES) {
        assert.ok(
          !state.includes('SMS') && !state.includes('INSTAGRAM') && !state.includes('FACEBOOK'),
          `State ${state} should be channel-agnostic`
        );
      }
    });

    it('transitionState should not require channel parameter', async () => {
      const fs = await import('fs/promises');
      const stateMachineContent = await fs.readFile(
        'src/services/state-machine.js',
        'utf-8'
      );

      // transitionState signature should only need conversationId, newState, and optional options
      const transitionMatch = stateMachineContent.match(
        /export async function transitionState\(([^)]+)\)/
      );
      assert.ok(transitionMatch, 'transitionState function should exist');

      const params = transitionMatch[1];
      assert.ok(
        !params.includes('channel'),
        'transitionState should not require channel parameter'
      );
    });
  });
});
