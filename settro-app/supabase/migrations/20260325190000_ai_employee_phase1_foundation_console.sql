-- AI Employee Phase 1: Foundation and Console
-- Recommendation-only run tracking, approvals, action logs, playbook allowlists,
-- restaurant-scoped memory namespaces, and tenant-safe memory storage.

CREATE TABLE IF NOT EXISTS ai_employee_playbook_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  playbook_type TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'global',
  trigger_modes TEXT[] NOT NULL DEFAULT ARRAY['manual'],
  allowed_tools TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  allowed_knowledge_sources TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  required_inputs JSONB NOT NULL DEFAULT '[]'::jsonb,
  output_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  approval_boundary TEXT NOT NULL DEFAULT 'recommendation_only',
  status TEXT NOT NULL DEFAULT 'active',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_employee_playbook_templates_scope_chk CHECK (
    scope IN ('global', 'restaurant')
  ),
  CONSTRAINT ai_employee_playbook_templates_status_chk CHECK (
    status IN ('active', 'disabled')
  ),
  CONSTRAINT ai_employee_playbook_templates_version_chk CHECK (version > 0),
  CONSTRAINT ai_employee_playbook_templates_unique_version UNIQUE (
    playbook_type,
    version
  )
);

CREATE TABLE IF NOT EXISTS ai_employee_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  trigger_source TEXT NOT NULL,
  run_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  goal_summary TEXT,
  input_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  model_provider TEXT NOT NULL,
  model_name TEXT NOT NULL,
  request_id TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_employee_runs_status_chk CHECK (
    status IN ('queued', 'running', 'completed', 'failed', 'cancelled')
  )
);

CREATE TABLE IF NOT EXISTS ai_employee_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  run_id UUID NOT NULL REFERENCES ai_employee_runs(id) ON DELETE CASCADE,
  recommendation_type TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  proposed_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acted_at TIMESTAMPTZ,
  CONSTRAINT ai_employee_recommendations_status_chk CHECK (
    status IN ('active', 'dismissed', 'accepted', 'archived')
  )
);

CREATE TABLE IF NOT EXISTS ai_employee_approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  source_run_id UUID REFERENCES ai_employee_runs(id) ON DELETE SET NULL,
  approval_type TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_channels TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  expires_at TIMESTAMPTZ,
  acted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  acted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_employee_approval_requests_status_chk CHECK (
    status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled')
  )
);

CREATE TABLE IF NOT EXISTS ai_employee_action_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  run_id UUID REFERENCES ai_employee_runs(id) ON DELETE SET NULL,
  entry_type TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_employee_knowledge_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'restaurant',
  status TEXT NOT NULL DEFAULT 'active',
  freshness_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_employee_knowledge_sources_scope_chk CHECK (
    scope IN ('restaurant')
  ),
  CONSTRAINT ai_employee_knowledge_sources_status_chk CHECK (
    status IN ('active', 'inactive')
  ),
  CONSTRAINT ai_employee_knowledge_sources_unique_ref UNIQUE (
    restaurant_id,
    source_type,
    source_ref
  )
);

CREATE TABLE IF NOT EXISTS ai_employee_memory_namespaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active',
  planning_model_provider TEXT NOT NULL,
  planning_model_name TEXT NOT NULL,
  memory_model_provider TEXT NOT NULL,
  memory_model_name TEXT NOT NULL,
  consolidation_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  retention_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_ingested_at TIMESTAMPTZ,
  last_consolidated_at TIMESTAMPTZ,
  last_queried_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_employee_memory_namespaces_status_chk CHECK (
    status IN ('active', 'disabled')
  ),
  CONSTRAINT ai_employee_memory_namespaces_restaurant_unique UNIQUE (
    restaurant_id
  )
);

CREATE TABLE IF NOT EXISTS ai_employee_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  namespace_id UUID NOT NULL REFERENCES ai_employee_memory_namespaces(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  source_run_id UUID REFERENCES ai_employee_runs(id) ON DELETE SET NULL,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  summary TEXT NOT NULL,
  importance INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'active',
  dedupe_key TEXT,
  entities JSONB,
  topics JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  consolidated_at TIMESTAMPTZ,
  CONSTRAINT ai_employee_memories_importance_chk CHECK (
    importance >= 0 AND importance <= 100
  ),
  CONSTRAINT ai_employee_memories_status_chk CHECK (
    status IN ('active', 'archived', 'ignored')
  )
);

CREATE TABLE IF NOT EXISTS ai_employee_memory_consolidations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  namespace_id UUID NOT NULL REFERENCES ai_employee_memory_namespaces(id) ON DELETE CASCADE,
  source_memory_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  summary TEXT NOT NULL,
  insight TEXT,
  connections JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  model_provider TEXT NOT NULL,
  model_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  superseded_at TIMESTAMPTZ,
  CONSTRAINT ai_employee_memory_consolidations_status_chk CHECK (
    status IN ('pending', 'active', 'superseded', 'failed')
  )
);

CREATE INDEX IF NOT EXISTS idx_ai_employee_runs_restaurant_created
  ON ai_employee_runs (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_runs_restaurant_status_started
  ON ai_employee_runs (restaurant_id, status, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_runs_request_id
  ON ai_employee_runs (request_id);

CREATE INDEX IF NOT EXISTS idx_ai_employee_recommendations_restaurant_status_created
  ON ai_employee_recommendations (restaurant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_recommendations_run
  ON ai_employee_recommendations (run_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_approval_requests_restaurant_status_created
  ON ai_employee_approval_requests (restaurant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_action_logs_restaurant_created
  ON ai_employee_action_logs (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_action_logs_run_created
  ON ai_employee_action_logs (run_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_knowledge_sources_restaurant_created
  ON ai_employee_knowledge_sources (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_memories_restaurant_created
  ON ai_employee_memories (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_employee_memories_namespace_created
  ON ai_employee_memories (namespace_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_employee_memories_dedupe_key
  ON ai_employee_memories (restaurant_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_employee_memory_consolidations_restaurant_created
  ON ai_employee_memory_consolidations (restaurant_id, created_at DESC);

ALTER TABLE ai_employee_playbook_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_action_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_knowledge_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_memory_namespaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_employee_memory_consolidations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_employee_playbook_templates_select_policy" ON ai_employee_playbook_templates;
DROP POLICY IF EXISTS "ai_employee_runs_select_policy" ON ai_employee_runs;
DROP POLICY IF EXISTS "ai_employee_runs_insert_policy" ON ai_employee_runs;
DROP POLICY IF EXISTS "ai_employee_runs_update_policy" ON ai_employee_runs;
DROP POLICY IF EXISTS "ai_employee_recommendations_select_policy" ON ai_employee_recommendations;
DROP POLICY IF EXISTS "ai_employee_recommendations_insert_policy" ON ai_employee_recommendations;
DROP POLICY IF EXISTS "ai_employee_recommendations_update_policy" ON ai_employee_recommendations;
DROP POLICY IF EXISTS "ai_employee_approval_requests_select_policy" ON ai_employee_approval_requests;
DROP POLICY IF EXISTS "ai_employee_approval_requests_insert_policy" ON ai_employee_approval_requests;
DROP POLICY IF EXISTS "ai_employee_approval_requests_update_policy" ON ai_employee_approval_requests;
DROP POLICY IF EXISTS "ai_employee_action_logs_select_policy" ON ai_employee_action_logs;
DROP POLICY IF EXISTS "ai_employee_action_logs_insert_policy" ON ai_employee_action_logs;
DROP POLICY IF EXISTS "ai_employee_knowledge_sources_select_policy" ON ai_employee_knowledge_sources;
DROP POLICY IF EXISTS "ai_employee_knowledge_sources_insert_policy" ON ai_employee_knowledge_sources;
DROP POLICY IF EXISTS "ai_employee_knowledge_sources_update_policy" ON ai_employee_knowledge_sources;
DROP POLICY IF EXISTS "ai_employee_memory_namespaces_select_policy" ON ai_employee_memory_namespaces;
DROP POLICY IF EXISTS "ai_employee_memory_namespaces_insert_policy" ON ai_employee_memory_namespaces;
DROP POLICY IF EXISTS "ai_employee_memory_namespaces_update_policy" ON ai_employee_memory_namespaces;
DROP POLICY IF EXISTS "ai_employee_memories_select_policy" ON ai_employee_memories;
DROP POLICY IF EXISTS "ai_employee_memories_insert_policy" ON ai_employee_memories;
DROP POLICY IF EXISTS "ai_employee_memories_update_policy" ON ai_employee_memories;
DROP POLICY IF EXISTS "ai_employee_memory_consolidations_select_policy" ON ai_employee_memory_consolidations;
DROP POLICY IF EXISTS "ai_employee_memory_consolidations_insert_policy" ON ai_employee_memory_consolidations;
DROP POLICY IF EXISTS "ai_employee_memory_consolidations_update_policy" ON ai_employee_memory_consolidations;

CREATE POLICY "ai_employee_playbook_templates_select_policy"
  ON ai_employee_playbook_templates
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "ai_employee_runs_select_policy"
  ON ai_employee_runs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_runs.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_runs_insert_policy"
  ON ai_employee_runs
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_runs.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_runs_update_policy"
  ON ai_employee_runs
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_runs.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_recommendations_select_policy"
  ON ai_employee_recommendations
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_recommendations.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_recommendations_insert_policy"
  ON ai_employee_recommendations
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_recommendations.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_recommendations_update_policy"
  ON ai_employee_recommendations
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_recommendations.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_approval_requests_select_policy"
  ON ai_employee_approval_requests
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_approval_requests.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_approval_requests_insert_policy"
  ON ai_employee_approval_requests
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_approval_requests.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_approval_requests_update_policy"
  ON ai_employee_approval_requests
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_approval_requests.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_action_logs_select_policy"
  ON ai_employee_action_logs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_action_logs.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_action_logs_insert_policy"
  ON ai_employee_action_logs
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_action_logs.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_knowledge_sources_select_policy"
  ON ai_employee_knowledge_sources
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_knowledge_sources.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_knowledge_sources_insert_policy"
  ON ai_employee_knowledge_sources
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_knowledge_sources.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_knowledge_sources_update_policy"
  ON ai_employee_knowledge_sources
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_knowledge_sources.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memory_namespaces_select_policy"
  ON ai_employee_memory_namespaces
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memory_namespaces.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memory_namespaces_insert_policy"
  ON ai_employee_memory_namespaces
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memory_namespaces.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memory_namespaces_update_policy"
  ON ai_employee_memory_namespaces
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memory_namespaces.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memories_select_policy"
  ON ai_employee_memories
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memories.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memories_insert_policy"
  ON ai_employee_memories
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memories.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memories_update_policy"
  ON ai_employee_memories
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memories.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memory_consolidations_select_policy"
  ON ai_employee_memory_consolidations
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memory_consolidations.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memory_consolidations_insert_policy"
  ON ai_employee_memory_consolidations
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memory_consolidations.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "ai_employee_memory_consolidations_update_policy"
  ON ai_employee_memory_consolidations
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = ai_employee_memory_consolidations.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

GRANT ALL ON ai_employee_playbook_templates TO service_role;
GRANT ALL ON ai_employee_runs TO service_role;
GRANT ALL ON ai_employee_recommendations TO service_role;
GRANT ALL ON ai_employee_approval_requests TO service_role;
GRANT ALL ON ai_employee_action_logs TO service_role;
GRANT ALL ON ai_employee_knowledge_sources TO service_role;
GRANT ALL ON ai_employee_memory_namespaces TO service_role;
GRANT ALL ON ai_employee_memories TO service_role;
GRANT ALL ON ai_employee_memory_consolidations TO service_role;

INSERT INTO ai_employee_playbook_templates (
  playbook_type,
  scope,
  trigger_modes,
  allowed_tools,
  allowed_knowledge_sources,
  required_inputs,
  output_schema,
  approval_boundary,
  status,
  version
)
VALUES
  (
    'overview_signal_summary',
    'global',
    ARRAY['manual', 'chat_replan'],
    ARRAY['dashboard_signal_reader', 'memory_lookup'],
    ARRAY['dashboard_signal_snapshot', 'restaurant_settings'],
    '["dashboard_signals","restaurant_settings","memory"]'::jsonb,
    '{"recommendations":"array","performance_signals":"array","summary":"object"}'::jsonb,
    'recommendation_only',
    'active',
    1
  ),
  (
    'review_theme_summary',
    'global',
    ARRAY['manual'],
    ARRAY['dashboard_signal_reader', 'memory_lookup'],
    ARRAY['dashboard_signal_snapshot'],
    '["reviews"]'::jsonb,
    '{"themes":"array"}'::jsonb,
    'recommendation_only',
    'disabled',
    1
  ),
  (
    'studio_autopilot',
    'global',
    ARRAY['manual'],
    ARRAY['studio_generation_request'],
    ARRAY['restaurant_settings'],
    '["studio_inputs"]'::jsonb,
    '{"drafts":"array"}'::jsonb,
    'human_approval_required',
    'disabled',
    1
  ),
  (
    'campaign_autopilot',
    'global',
    ARRAY['manual'],
    ARRAY['campaign_dispatch_request'],
    ARRAY['restaurant_settings'],
    '["campaign_inputs"]'::jsonb,
    '{"drafts":"array"}'::jsonb,
    'human_approval_required',
    'disabled',
    1
  )
ON CONFLICT (playbook_type, version) DO UPDATE
SET
  scope = EXCLUDED.scope,
  trigger_modes = EXCLUDED.trigger_modes,
  allowed_tools = EXCLUDED.allowed_tools,
  allowed_knowledge_sources = EXCLUDED.allowed_knowledge_sources,
  required_inputs = EXCLUDED.required_inputs,
  output_schema = EXCLUDED.output_schema,
  approval_boundary = EXCLUDED.approval_boundary,
  status = EXCLUDED.status;
