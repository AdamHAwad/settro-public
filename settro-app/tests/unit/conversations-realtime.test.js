import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'fs/promises';

describe('Conversations dashboard realtime', () => {
  it('list should subscribe to conversation row changes', async () => {
    const content = await fs.readFile(
      'web/src/components/ConversationsList.tsx',
      'utf-8'
    );

    assert.ok(
      content.includes('dashboard-conversations:${restaurantId}'),
      'ConversationsList should create a realtime channel for the restaurant'
    );
    assert.ok(
      content.includes('table: "conversations"'),
      'ConversationsList should subscribe to conversations changes'
    );
    assert.ok(
      content.includes('mergeConversationRealtimeRow'),
      'ConversationsList should apply conversation update payloads directly for live state changes'
    );

    const conversationsSubscriptionMatches = content.match(
      /\.on\("postgres_changes",\s*\{\s*event:\s*"\*",\s*schema:\s*"public",\s*table:\s*"conversations",\s*\},/s
    );
    assert.ok(
      conversationsSubscriptionMatches,
      'ConversationsList should subscribe to conversation row updates without a realtime restaurant filter'
    );
  });

  it('list should react to event inserts for live activity ordering', async () => {
    const content = await fs.readFile(
      'web/src/components/ConversationsList.tsx',
      'utf-8'
    );

    assert.ok(
      content.includes('table: "events"'),
      'ConversationsList should listen for events inserts'
    );
    assert.ok(
      content.includes('bumpConversationActivity'),
      'ConversationsList should update ordering/timestamps from live event activity'
    );
  });

  it('detail should subscribe to selected conversation events', async () => {
    const content = await fs.readFile(
      'web/src/components/ConversationDetail.tsx',
      'utf-8'
    );

    assert.ok(
      content.includes('dashboard-conversation-state:${conversationId}'),
      'ConversationDetail should create a realtime channel for the open thread'
    );
    assert.ok(
      content.includes('table: "conversations"'),
      'ConversationDetail should subscribe to conversation row updates for the state badge'
    );
    assert.ok(
      content.includes('setLiveState'),
      'ConversationDetail should update the visible state badge from realtime updates'
    );
    assert.ok(
      content.includes('table: "events"'),
      'ConversationDetail should keep listening for live message inserts'
    );
    assert.ok(
      content.includes('upsertConversationMessage'),
      'ConversationDetail should merge live message inserts into the thread'
    );
  });

  it('shared conversation helpers should define the renderable event types', async () => {
    const content = await fs.readFile(
      'web/src/lib/conversations.ts',
      'utf-8'
    );

    assert.ok(
      content.includes('CONVERSATION_EVENT_TYPES'),
      'Conversation helpers should expose the allowed dashboard event types'
    );
    assert.ok(
      content.includes('"outbound_instagram"'),
      'Conversation helpers should include social channel messages'
    );
    assert.ok(
      content.includes('"link_click"'),
      'Conversation helpers should keep non-bubble timeline events used by the dashboard'
    );
  });
});
