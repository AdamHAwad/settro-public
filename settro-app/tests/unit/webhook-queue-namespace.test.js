import { describe, it } from 'node:test';
import assert from 'node:assert';
import { deriveQueueNamespace } from '../../src/lib/webhook-queue.js';

describe('deriveQueueNamespace', () => {
  it('builds namespace from environment + Supabase project ref for pooled DATABASE_URL', () => {
    const namespace = deriveQueueNamespace({
      environmentName: 'production',
      databaseUrl: 'postgresql://postgres.exampleprodref:pw@aws-1-us-east-2.pooler.supabase.com:6543/postgres',
    });

    assert.equal(namespace, 'production-exampleprodref');
  });

  it('creates distinct namespace for staging project', () => {
    const namespace = deriveQueueNamespace({
      environmentName: 'staging',
      databaseUrl: 'postgresql://postgres.examplestageref:pw@aws-1-us-east-2.pooler.supabase.com:5432/postgres',
    });

    assert.equal(namespace, 'staging-examplestageref');
  });

  it('falls back to direct supabase host project ref when username pattern is unavailable', () => {
    const namespace = deriveQueueNamespace({
      environmentName: 'production',
      databaseUrl: 'postgresql://postgres:pw@db.exampleprodref.supabase.co:5432/postgres',
    });

    assert.equal(namespace, 'production-exampleprodref');
  });

  it('falls back to environment name when project ref cannot be derived', () => {
    const namespace = deriveQueueNamespace({
      environmentName: 'production',
      databaseUrl: 'postgresql://postgres:pw@db.internal.local:5432/postgres',
    });

    assert.equal(namespace, 'production');
  });
});
