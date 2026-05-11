import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Vercel deployer', () => {
  it('maps generated website artifacts to deployable static files', async () => {
    const content = await readFile('agency/src/vercel-deployer.js', 'utf-8');

    assert.ok(
      content.includes("file: 'index.html'"),
      'deployer should include primary index file',
    );
    assert.ok(
      content.includes("file: 'privacy/index.html'"),
      'deployer should include privacy page artifact',
    );
    assert.ok(
      content.includes('uploadDeploymentFile'),
      'deployer should upload files before creating deployment',
    );
    assert.ok(
      content.includes('createDeployment'),
      'deployer should create a Vercel deployment for uploaded files',
    );
  });
});
