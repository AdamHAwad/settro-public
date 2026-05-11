-- Studio generation phase events for server-side ETA estimation

CREATE TABLE IF NOT EXISTS social_video_generation_phase_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  generation_id UUID NOT NULL REFERENCES social_video_generations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES social_video_projects(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  resolved_model_id TEXT NOT NULL,
  generation_strategy TEXT NOT NULL,
  phase TEXT NOT NULL,
  shot_index INTEGER,
  shot_count INTEGER,
  event_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  CONSTRAINT social_video_generation_phase_events_event_type_chk CHECK (
    event_type IN (
      'phase_entered',
      'phase_completed',
      'shot_completed',
      'generation_completed',
      'generation_failed'
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_studio_generation_phase_events_generation_created
  ON social_video_generation_phase_events (generation_id, created_at);

CREATE INDEX IF NOT EXISTS idx_studio_generation_phase_events_strategy_model_created
  ON social_video_generation_phase_events (generation_strategy, resolved_model_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_studio_generation_phase_events_restaurant_created
  ON social_video_generation_phase_events (restaurant_id, created_at DESC);

ALTER TABLE social_video_generation_phase_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_video_generation_phase_events_select_policy" ON social_video_generation_phase_events;
DROP POLICY IF EXISTS "social_video_generation_phase_events_insert_policy" ON social_video_generation_phase_events;

CREATE POLICY "social_video_generation_phase_events_select_policy" ON social_video_generation_phase_events
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_generation_phase_events.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_generation_phase_events_insert_policy" ON social_video_generation_phase_events
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_generation_phase_events.restaurant_id
        AND ur.user_id = auth.uid()
    )
  );

GRANT ALL ON social_video_generation_phase_events TO service_role;
