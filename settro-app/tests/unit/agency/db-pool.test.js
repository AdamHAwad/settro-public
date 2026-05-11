import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Agency DB Pool', () => {
  it('uses bounded pool settings with env-tunable limits', async () => {
    const content = await readFile('agency/src/db.js', 'utf-8');

    assert.ok(
      content.includes('AGENCY_DB_POOL_MAX'),
      'db pool should expose AGENCY_DB_POOL_MAX override',
    );
    assert.ok(
      content.includes('max: poolMax'),
      'db pool should set an explicit max connection count',
    );
    assert.ok(
      content.includes('AGENCY_DB_POOL_CONNECTION_TIMEOUT_MS'),
      'db pool should expose connection timeout override',
    );
    assert.ok(
      content.includes('agency_db_pool_config'),
      'db module should log effective pool config for diagnostics',
    );
  });
});
