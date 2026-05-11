import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  A2P_KEYWORDS,
  buildCampaignProfiles,
  buildComplianceSnapshot,
  deriveBrandType,
  missingA2PFields,
} from '../../agency/src/a2p-compliance.js';

describe('A2P compliance v2 builders', () => {
  it('builds deterministic transactional and optional marketing profiles', () => {
    const restaurant = {
      id: 'r1',
      name: 'Settro Diner',
      legal_business_name: 'Settro Diner LLC',
      dba_name: 'Settro Diner',
      a2p_marketing_enabled: true,
    };

    const snapshot = buildComplianceSnapshot(restaurant, {
      websiteUrl: 'https://settrodiner.com',
      privacyPolicyUrl: 'https://settrodiner.com/privacy',
      termsUrl: 'https://settrodiner.com/terms',
      menuUrl: 'https://app.settro.net/m/settro-diner',
      marketingEnabled: true,
      source: 'test',
      version: 'v2',
    });

    const profiles = buildCampaignProfiles(restaurant, snapshot);
    assert.equal(profiles.length, 2);
    assert.equal(profiles[0].intent, 'transactional');
    assert.equal(profiles[0].usecase, 'CUSTOMER_CARE');
    assert.equal(profiles[1].intent, 'marketing');
    assert.equal(profiles[1].usecase, 'MARKETING');
  });

  it('uses standardized keyword defaults including REVOKE and OPTOUT', () => {
    assert.deepEqual(A2P_KEYWORDS.opt_out_keywords, [
      'STOP',
      'UNSUBSCRIBE',
      'CANCEL',
      'END',
      'QUIT',
      'REVOKE',
      'OPTOUT',
    ]);
    assert.deepEqual(A2P_KEYWORDS.help_keywords, ['HELP']);
    assert.deepEqual(A2P_KEYWORDS.opt_in_keywords, ['START', 'YES']);
  });

  it('derives brand type and applies conditional EIN requirements', () => {
    const standardRestaurant = {
      business_type: 'llc',
      legal_business_name: 'Settro Foods LLC',
      company_type: 'private',
      rep_first_name: 'Ada',
      rep_last_name: 'Lovelace',
      rep_email: 'ops@settro.net',
      rep_phone: '+15555550123',
      rep_job_title: 'Owner',
      rep_job_position: 'owner',
      street_address: '123 Main St',
      city: 'Austin',
      state: 'TX',
      zip_code: '78701',
      ein: null,
    };

    const solePropRestaurant = {
      ...standardRestaurant,
      business_type: 'sole_proprietorship',
    };

    const snapshot = {
      privacy_policy_url: 'https://settrodiner.com/privacy',
      terms_url: 'https://settrodiner.com/terms',
      consent: {
        transactional: 'I agree to receive transactional SMS.',
      },
    };

    assert.equal(deriveBrandType(standardRestaurant), 'STANDARD');
    assert.equal(deriveBrandType(solePropRestaurant), 'SOLE_PROPRIETOR');

    const missingStandard = missingA2PFields(standardRestaurant, snapshot, { brandType: 'STANDARD' });
    const missingSole = missingA2PFields(solePropRestaurant, snapshot, { brandType: 'SOLE_PROPRIETOR' });

    assert.ok(missingStandard.includes('ein'));
    assert.ok(!missingSole.includes('ein'));
  });

  it('changes snapshot hash when legal or consent text changes', () => {
    const restaurant = { name: 'Settro Diner' };
    const snapshotA = buildComplianceSnapshot(restaurant, {
      websiteUrl: 'https://settrodiner.com',
      privacyPolicyUrl: 'https://settrodiner.com/privacy',
      termsUrl: 'https://settrodiner.com/terms',
      marketingEnabled: false,
      source: 'test',
      version: 'v2',
    });
    const snapshotB = buildComplianceSnapshot(restaurant, {
      websiteUrl: 'https://settrodiner.com',
      privacyPolicyUrl: 'https://settrodiner.com/privacy-v2',
      termsUrl: 'https://settrodiner.com/terms',
      marketingEnabled: false,
      source: 'test',
      version: 'v2',
    });

    assert.notEqual(snapshotA.hash, snapshotB.hash);
  });
});
