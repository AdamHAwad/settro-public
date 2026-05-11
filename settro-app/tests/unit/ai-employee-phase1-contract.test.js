import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('AI Employee config exposes the Phase 1 feature flag and locked model defaults', async () => {
  const content = await fs.readFile('web/src/lib/ai-employee/config.ts', 'utf8');

  assert.ok(content.includes('AI_EMPLOYEE_ENABLED'));
  assert.ok(content.includes('AI_EMPLOYEE_OPENROUTER_MODEL'));
  assert.ok(content.includes('AI_EMPLOYEE_MEMORY_MODEL'));
  assert.ok(content.includes('openai/gpt-5.4-mini'));
  assert.ok(content.includes('google/gemini-3.1-flash-lite-preview'));
});

test('AI Employee migration creates restaurant-scoped Phase 1 contracts and unique memory namespace isolation', async () => {
  const content = await fs.readFile(
    'supabase/migrations/20260325190000_ai_employee_phase1_foundation_console.sql',
    'utf8'
  );
  const dedupeContent = await fs.readFile(
    'supabase/migrations/20260325201000_ai_employee_memory_dedupe_unique_key.sql',
    'utf8'
  );

  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_runs'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_recommendations'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_approval_requests'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_action_logs'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_playbook_templates'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_knowledge_sources'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_memory_namespaces'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_memories'));
  assert.ok(content.includes('CREATE TABLE IF NOT EXISTS ai_employee_memory_consolidations'));
  assert.ok(content.includes('ai_employee_memory_namespaces_restaurant_unique UNIQUE'));
  assert.ok(content.includes('overview_signal_summary'));
  assert.ok(content.includes('dashboard_signal_snapshot'));

  assert.ok(dedupeContent.includes('row_number() OVER ('));
  assert.ok(dedupeContent.includes('PARTITION BY restaurant_id, dedupe_key'));
  assert.ok(dedupeContent.includes('WHERE dedupe_key IS NOT NULL'));
  assert.ok(dedupeContent.includes('DROP INDEX IF EXISTS idx_ai_employee_memories_dedupe_key'));
  assert.ok(
    dedupeContent.includes(
      'ADD CONSTRAINT ai_employee_memories_restaurant_dedupe_key_unique'
    )
  );
  assert.ok(dedupeContent.includes('UNIQUE (restaurant_id, dedupe_key)'));
});

test('AI Employee approval request migration repoints acted_by to app_users', async () => {
  const content = await fs.readFile(
    'supabase/migrations/20260325202000_fix_ai_employee_approval_requests_acted_by_fkey.sql',
    'utf8'
  );

  assert.ok(content.includes('ai_employee_approval_requests_acted_by_fkey'));
  assert.ok(content.includes('DROP CONSTRAINT IF EXISTS'));
  assert.ok(content.includes('REFERENCES public.app_users(id)'));
});

test('AI Employee routes and service keep Phase 1 recommendation-only boundaries', async () => {
  const serviceContent = await fs.readFile('web/src/lib/ai-employee/service.ts', 'utf8');
  const approvalRouteContent = await fs.readFile(
    'web/src/app/api/ai-employee/approvals/[id]/decision/route.ts',
    'utf8'
  );
  const runRouteContent = await fs.readFile(
    'web/src/app/api/ai-employee/runs/route.ts',
    'utf8'
  );
  const specContent = await fs.readFile(
    'docs/product/ai-employee/settro-ai-employee-master-spec.md',
    'utf8'
  );

  assert.ok(serviceContent.includes('execution_blocked: true'));
  assert.ok(serviceContent.includes('ensureMemoryNamespace'));
  assert.ok(serviceContent.includes('restaurant_id'));
  assert.ok(serviceContent.includes('recommendation_only'));
  assert.ok(serviceContent.includes('approval_decision'));

  assert.ok(runRouteContent.includes('invalid_playbook_type'));
  assert.ok(runRouteContent.includes('manual_refresh'));
  assert.ok(approvalRouteContent.includes('invalid_decision'));

  assert.ok(!serviceContent.includes('enqueueCampaignDispatchToBackend'));
  assert.ok(!serviceContent.includes('enqueueStudio'));
  assert.ok(!approvalRouteContent.includes('/api/campaigns'));
  assert.ok(!approvalRouteContent.includes('/api/studio'));

  assert.ok(specContent.includes('approval_requested'));
  assert.ok(specContent.includes('approval_decided'));
  assert.ok(specContent.includes('No unattended publish or send'));
  assert.ok(
    specContent.includes('No phase 1 action can publish or send without an approval boundary')
  );
});

test('AI Employee dashboard wiring gates nav visibility and suppresses the floating onboarding widget on the route', async () => {
  const sidebar = await fs.readFile('web/src/components/Sidebar.tsx', 'utf8');
  const topBar = await fs.readFile('web/src/components/TopBar.tsx', 'utf8');
  const commandPalette = await fs.readFile('web/src/components/CommandPalette.tsx', 'utf8');
  const shell = await fs.readFile('web/src/app/(dashboard)/DashboardShell.tsx', 'utf8');

  assert.ok(sidebar.includes('AI Employee'));
  assert.ok(sidebar.includes('showAiEmployeeNav'));
  assert.ok(topBar.includes('showAiEmployeeNav'));
  assert.ok(topBar.includes('/ai-employee'));
  assert.ok(commandPalette.includes('showAiEmployeeNav'));
  assert.ok(commandPalette.includes('/ai-employee'));
  assert.ok(shell.includes('pathname === "/ai-employee"'));
  assert.ok(shell.includes('!suppressFloatingChecklist'));
});
