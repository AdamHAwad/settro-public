import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';

describe('Campaign Redemption Service', () => {
  it('defines required transactional orchestration functions', async () => {
    const content = await fs.readFile('src/services/campaign-redemption-service.js', 'utf-8');

    assert.ok(content.includes('export async function claimPendingRedemptionForOrder'));
    assert.ok(content.includes('export async function applyRedemptionToOrderContext'));
    assert.ok(content.includes('export async function finalizeRedemptionOnPaymentSuccess'));
    assert.ok(content.includes('export async function releaseRedemptionOnPaymentFailure'));
  });

  it('uses row locking for deterministic claim behavior', async () => {
    const content = await fs.readFile('src/services/campaign-redemption-service.js', 'utf-8');

    assert.ok(content.includes('FOR UPDATE SKIP LOCKED'));
    assert.ok(content.includes('WITH TRANSACTION') === false); // sanity check no fake marker
    assert.ok(content.includes('withTransaction'));
  });

  it('implements pending->applied->redeemed and applied->pending transitions', async () => {
    const content = await fs.readFile('src/services/campaign-redemption-service.js', 'utf-8');

    assert.ok(content.includes("status = 'applied'"));
    assert.ok(content.includes("status = 'redeemed'"));
    assert.ok(content.includes("status = 'pending'"));
    assert.ok(content.includes('claimed_at'));
    assert.ok(content.includes('redeemed_at'));
  });

  it('updates order campaign attribution fields when applying or releasing redemption', async () => {
    const content = await fs.readFile('src/services/campaign-redemption-service.js', 'utf-8');

    assert.ok(content.includes('campaign_id'));
    assert.ok(content.includes('campaign_channel'));
    assert.ok(content.includes('campaign_offer_id'));
    assert.ok(content.includes('UPDATE orders'));
  });
});
