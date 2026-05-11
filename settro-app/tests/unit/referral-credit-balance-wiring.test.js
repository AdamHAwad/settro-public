import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';

describe('Referral credit-balance wiring', () => {
  it('adds a Stripe-backed referral reward service', async () => {
    const content = await fs.readFile('web/src/lib/referrals/rewards.ts', 'utf-8');

    assert.ok(content.includes('processReferralInvoicePaid'));
    assert.ok(content.includes('applyQualifiedReferralRewardsForRestaurant'));
    assert.ok(content.includes('createBalanceTransaction'));
    assert.ok(content.includes('idempotencyKey'));
    assert.ok(content.includes("status: \"qualified\""));
    assert.ok(content.includes("status: \"rewarded\""));
  });

  it('wires invoice.paid into the billing webhook', async () => {
    const content = await fs.readFile('web/src/app/api/billing/webhook/route.ts', 'utf-8');

    assert.ok(content.includes('case "invoice.paid"'));
    assert.ok(content.includes('handleInvoicePaid'));
    assert.ok(content.includes('processReferralInvoicePaid'));
  });

  it('updates the referrals dashboard to automatic Stripe credits', async () => {
    const content = await fs.readFile('web/src/app/(dashboard)/referrals/page.tsx', 'utf-8');

    assert.ok(content.includes('Stripe billing balance'));
    assert.ok(content.includes('Credits Applied'));
    assert.ok(!content.includes('Apply Free Month'));
    assert.ok(!content.includes('Settro Pro'));
  });

  it('adds migration fields for reward auditing and Stripe transaction tracking', async () => {
    const content = await fs.readFile(
      'supabase/migrations/20260308153000_referral_rewards_credit_balance.sql',
      'utf-8'
    );

    assert.ok(content.includes('reward_plan'));
    assert.ok(content.includes('reward_amount_cents'));
    assert.ok(content.includes('qualified_invoice_id'));
    assert.ok(content.includes('reward_stripe_balance_transaction_id'));
    assert.ok(content.includes('DROP TRIGGER IF EXISTS qualify_referral_trigger'));
  });
});
