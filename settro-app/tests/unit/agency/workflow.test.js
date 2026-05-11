import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Agency Workflow', () => {
  it('uses outbox idempotency + skip-locked claiming', async () => {
    const content = await readFile('agency/src/workflow.js', 'utf-8');

    assert.ok(
      content.includes('restaurant.agency.setup.requested'),
      'workflow should process setup-requested outbox events',
    );
    assert.ok(
      content.includes('FOR UPDATE SKIP LOCKED'),
      'outbox claim query should use FOR UPDATE SKIP LOCKED',
    );
    assert.ok(
      content.includes("status = 'processing'"),
      'outbox claim query should consider stale processing rows for recovery',
    );
    assert.ok(
      content.includes('AGENCY_OUTBOX_STALE_PROCESSING_MINUTES'),
      'workflow should allow tuning stale-processing recovery threshold',
    );
  });

  it('supports compliance v2 intent-based campaign submission path', async () => {
    const content = await readFile('agency/src/workflow.js', 'utf-8');

    assert.ok(
      content.includes('AGENCY_A2P_COMPLIANCE_V2_ENABLED'),
      'workflow should gate v2 path behind AGENCY_A2P_COMPLIANCE_V2_ENABLED',
    );
    assert.ok(
      content.includes('restaurant_a2p_campaigns'),
      'workflow should persist intent campaign rows in restaurant_a2p_campaigns',
    );
    assert.ok(
      content.includes('for (const profile of liveCampaignProfiles.profiles'),
      'workflow should submit campaigns by iterating intent profiles',
    );
  });

  it('runs Twilio provisioning before website generation in setup workflow', async () => {
    const content = await readFile('agency/src/workflow.js', 'utf-8');

    const twilioStepIndex = content.indexOf("setWorkflowRunStep(workflowRunId, 'twilio_provisioning'");
    const websiteStepIndex = content.indexOf("setWorkflowRunStep(workflowRunId, 'website_generation'");

    assert.ok(twilioStepIndex > -1 && websiteStepIndex > -1, 'workflow should include both twilio and website steps');
    assert.ok(twilioStepIndex < websiteStepIndex, 'twilio provisioning should run before website generation');
  });

  it('enforces backfill feature flag', async () => {
    const workflowContent = await readFile('agency/src/workflow.js', 'utf-8');
    const indexContent = await readFile('agency/src/index.js', 'utf-8');

    assert.ok(
      workflowContent.includes('AGENCY_BACKFILL_ENABLED'),
      'workflow should gate backfill with AGENCY_BACKFILL_ENABLED',
    );
    assert.ok(
      indexContent.includes('Backfill disabled by AGENCY_BACKFILL_ENABLED'),
      'internal backfill endpoint should reject when flag is disabled',
    );
  });
});
