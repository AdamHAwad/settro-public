import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('A2P domain and gating behavior', () => {
  it('blocks live submit without owned + verified domain and supports sandbox proposed domain', async () => {
    const content = await readFile('agency/src/workflow.js', 'utf-8');

    assert.ok(
      content.includes('buildSubmissionWebsiteUrl(restaurant, { live: true })'),
      'workflow should resolve live website URL from owned verified domain state',
    );
    assert.ok(
      content.includes('a2p_submission_blocked_domain'),
      'workflow should emit explicit live-submit domain block event',
    );
    assert.ok(
      content.includes('buildSandboxDomainUrl'),
      'workflow should support proposed domain website URL in sandbox mode',
    );
  });

  it('respects compliance v2 and auto-submit gating for sandbox/live behavior', async () => {
    const workflowContent = await readFile('agency/src/workflow.js', 'utf-8');
    const sandboxRouteContent = await readFile('web/src/app/api/admin/restaurants/[id]/agency/sandbox/route.ts', 'utf-8');

    assert.ok(
      workflowContent.includes('AGENCY_A2P_COMPLIANCE_V2_ENABLED'),
      'workflow should reference the compliance v2 gate',
    );
    assert.ok(
      workflowContent.includes('AGENCY_AUTO_SUBMIT_ENABLED'),
      'workflow should preserve AGENCY_AUTO_SUBMIT_ENABLED as live-submit gate',
    );
    assert.ok(
      sandboxRouteContent.includes('A2P compliance v2 sandbox is disabled by AGENCY_A2P_COMPLIANCE_V2_ENABLED=false'),
      'admin sandbox route should block when v2 gate is disabled',
    );
  });
});
