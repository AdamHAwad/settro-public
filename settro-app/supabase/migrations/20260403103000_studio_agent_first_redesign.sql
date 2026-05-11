-- Studio agent-first redesign: project-level creative package, transcript memory, and trend cache.

ALTER TABLE social_video_projects
  ADD COLUMN IF NOT EXISTS agent_status TEXT NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS creative_package JSONB,
  ADD COLUMN IF NOT EXISTS source_context_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS entry_image_source TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'social_video_projects_agent_status_chk'
  ) THEN
    ALTER TABLE social_video_projects
      ADD CONSTRAINT social_video_projects_agent_status_chk
      CHECK (
        agent_status IN (
          'idle',
          'analyzing',
          'collecting',
          'ready_to_generate',
          'generating',
          'post_generate'
        )
      );
  END IF;
END$$;

CREATE TABLE IF NOT EXISTS social_video_project_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES social_video_projects(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'message',
  content TEXT NOT NULL,
  chips JSONB,
  question_id TEXT,
  action_id TEXT,
  action_label TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT social_video_project_messages_role_chk CHECK (
    role IN ('assistant', 'user', 'system')
  ),
  CONSTRAINT social_video_project_messages_type_chk CHECK (
    message_type IN ('message', 'status', 'action')
  )
);

CREATE INDEX IF NOT EXISTS idx_social_video_project_messages_project_created
  ON social_video_project_messages (project_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_social_video_project_messages_restaurant_created
  ON social_video_project_messages (restaurant_id, created_at DESC);

ALTER TABLE social_video_project_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_video_project_messages_select_policy" ON social_video_project_messages;
DROP POLICY IF EXISTS "social_video_project_messages_insert_policy" ON social_video_project_messages;
DROP POLICY IF EXISTS "social_video_project_messages_update_policy" ON social_video_project_messages;
DROP POLICY IF EXISTS "social_video_project_messages_delete_policy" ON social_video_project_messages;

CREATE POLICY "social_video_project_messages_select_policy" ON social_video_project_messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_project_messages.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_project_messages_insert_policy" ON social_video_project_messages
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_project_messages.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_project_messages_update_policy" ON social_video_project_messages
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_project_messages.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_project_messages_delete_policy" ON social_video_project_messages
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_project_messages.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE TABLE IF NOT EXISTS studio_trend_cache (
  cache_key TEXT PRIMARY KEY,
  cuisine_key TEXT NOT NULL,
  item_key TEXT NOT NULL,
  creative_mode TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en-US',
  retrieval_mode TEXT NOT NULL DEFAULT 'cache_only',
  signals JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_studio_trend_cache_expires_at
  ON studio_trend_cache (expires_at);

DROP TRIGGER IF EXISTS update_studio_trend_cache_updated_at_trigger ON studio_trend_cache;
CREATE TRIGGER update_studio_trend_cache_updated_at_trigger
  BEFORE UPDATE ON studio_trend_cache
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE studio_trend_cache ENABLE ROW LEVEL SECURITY;

GRANT ALL ON social_video_project_messages TO service_role;
GRANT ALL ON studio_trend_cache TO service_role;
