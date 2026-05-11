import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'node:fs/promises';

import {
  restoreConversationWaitingPaymentIfPending,
  setConversationPlacingOrder,
} from '../../web/src/lib/payment-conversation-state.js';

function createSupabaseStub({ orderStatus = 'payment_pending' } = {}) {
  const operations = [];

  return {
    operations,
    supabase: {
      from(table) {
        return {
          select(columns) {
            operations.push({ kind: 'select', table, columns });

            return {
              eq(field, value) {
                operations.push({ kind: 'select-eq', table, field, value });

                return {
                  async single() {
                    if (table === 'orders') {
                      return {
                        data: orderStatus ? { status: orderStatus } : null,
                        error: null,
                      };
                    }

                    return { data: null, error: null };
                  },
                };
              },
            };
          },
          update(values) {
            operations.push({ kind: 'update', table, values });

            return {
              async eq(field, value) {
                operations.push({ kind: 'update-eq', table, field, value });
                return { error: null };
              },
            };
          },
        };
      },
    },
  };
}

describe('Payment conversation state helpers', () => {
  it('marks checkout in progress without introducing a state timeout', async () => {
    const { supabase, operations } = createSupabaseStub();

    const updated = await setConversationPlacingOrder(supabase, 'conversation-123');

    assert.strictEqual(updated, true);
    const updateCall = operations.find((entry) => entry.kind === 'update' && entry.table === 'conversations');
    assert.strictEqual(updateCall.values.state, 'PLACING_ORDER');
    assert.strictEqual(updateCall.values.state_expires_at, null);
    assert.match(updateCall.values.updated_at, /^\d{4}-\d{2}-\d{2}T/);
  });

  it('restores WAITING_PAYMENT only while the order is still payment_pending', async () => {
    const { supabase, operations } = createSupabaseStub({ orderStatus: 'payment_pending' });

    const restored = await restoreConversationWaitingPaymentIfPending(
      supabase,
      'conversation-123',
      'order-123',
    );

    assert.strictEqual(restored, true);
    assert.ok(
      operations.some((entry) => entry.kind === 'update' && entry.table === 'conversations' && entry.values.state === 'WAITING_PAYMENT'),
    );
  });

  it('does not restore WAITING_PAYMENT after the order has already advanced', async () => {
    const { supabase, operations } = createSupabaseStub({ orderStatus: 'placing' });

    const restored = await restoreConversationWaitingPaymentIfPending(
      supabase,
      'conversation-123',
      'order-123',
    );

    assert.strictEqual(restored, false);
    assert.ok(!operations.some((entry) => entry.kind === 'update' && entry.table === 'conversations'));
  });

  it('pay route wires rollback helpers for provider handoff failures', async () => {
    const content = await readFile('web/src/app/api/pay/[token]/route.ts', 'utf-8');

    assert.ok(content.includes('restoreConversationWaitingPaymentIfPending'));
    assert.ok(content.includes('setConversationPlacingOrder'));
  });
});
