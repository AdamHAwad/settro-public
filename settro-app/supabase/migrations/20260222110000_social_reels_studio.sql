-- Social Reels Studio core tables, RLS, and storage buckets

CREATE TABLE IF NOT EXISTS social_video_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  input_image_path TEXT NOT NULL,
  prompt TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT 'DM to order',
  overlay_text TEXT NOT NULL DEFAULT 'DM to order',
  overlay_style JSONB NOT NULL DEFAULT jsonb_build_object(
    'position', 'bottom-center',
    'fontSize', 54,
    'textColor', '#ffffff',
    'backgroundColor', '#000000',
    'backgroundOpacity', 0.55,
    'maxWidthPercent', 88,
    'paddingX', 28,
    'paddingY', 16,
    'bottomOffset', 120
  ),
  selected_channels TEXT[] NOT NULL DEFAULT ARRAY['instagram', 'facebook'],
  status TEXT NOT NULL DEFAULT 'draft',
  last_generation_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT social_video_projects_status_chk CHECK (
    status IN ('draft','generating','ready','failed','publishing','published')
  ),
  CONSTRAINT social_video_projects_selected_channels_chk CHECK (
    selected_channels <@ ARRAY['instagram', 'facebook']::TEXT[]
  )
);

CREATE TABLE IF NOT EXISTS social_video_generations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES social_video_projects(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model_alias TEXT NOT NULL,
  resolved_model_id TEXT NOT NULL,
  external_task_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  source_video_path TEXT,
  failure_code TEXT,
  failure_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT social_video_generations_status_chk CHECK (
    status IN ('queued','submitted','processing','succeeded','failed','timed_out')
  ),
  CONSTRAINT social_video_generations_model_alias_chk CHECK (
    model_alias IN ('seedance_latest','kling_latest')
  )
);

CREATE TABLE IF NOT EXISTS social_video_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES social_video_projects(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  overlay_video_path TEXT,
  platform_media_id TEXT,
  platform_post_id TEXT,
  failure_code TEXT,
  failure_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT social_video_publications_channel_chk CHECK (
    channel IN ('instagram','facebook')
  ),
  CONSTRAINT social_video_publications_status_chk CHECK (
    status IN ('queued','processing','succeeded','failed')
  )
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'social_video_projects_last_generation_fk'
  ) THEN
    ALTER TABLE social_video_projects
      ADD CONSTRAINT social_video_projects_last_generation_fk
      FOREIGN KEY (last_generation_id)
      REFERENCES social_video_generations(id)
      ON DELETE SET NULL;
  END IF;
END$$;

CREATE INDEX IF NOT EXISTS idx_social_video_projects_restaurant_created
  ON social_video_projects (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_social_video_projects_restaurant_status
  ON social_video_projects (restaurant_id, status);

CREATE INDEX IF NOT EXISTS idx_social_video_generations_restaurant_created
  ON social_video_generations (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_social_video_generations_restaurant_status_created
  ON social_video_generations (restaurant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_social_video_generations_project_created
  ON social_video_generations (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_social_video_publications_restaurant_created
  ON social_video_publications (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_social_video_publications_project_created
  ON social_video_publications (project_id, created_at DESC);

DROP TRIGGER IF EXISTS update_social_video_projects_updated_at_trigger ON social_video_projects;
CREATE TRIGGER update_social_video_projects_updated_at_trigger
  BEFORE UPDATE ON social_video_projects
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE social_video_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_video_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_video_publications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_video_projects_select_policy" ON social_video_projects;
DROP POLICY IF EXISTS "social_video_projects_insert_policy" ON social_video_projects;
DROP POLICY IF EXISTS "social_video_projects_update_policy" ON social_video_projects;
DROP POLICY IF EXISTS "social_video_projects_delete_policy" ON social_video_projects;
DROP POLICY IF EXISTS "social_video_generations_select_policy" ON social_video_generations;
DROP POLICY IF EXISTS "social_video_generations_insert_policy" ON social_video_generations;
DROP POLICY IF EXISTS "social_video_generations_update_policy" ON social_video_generations;
DROP POLICY IF EXISTS "social_video_publications_select_policy" ON social_video_publications;
DROP POLICY IF EXISTS "social_video_publications_insert_policy" ON social_video_publications;
DROP POLICY IF EXISTS "social_video_publications_update_policy" ON social_video_publications;

CREATE POLICY "social_video_projects_select_policy" ON social_video_projects
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_projects.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_projects_insert_policy" ON social_video_projects
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_projects.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_projects_update_policy" ON social_video_projects
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_projects.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_projects_delete_policy" ON social_video_projects
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_projects.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_generations_select_policy" ON social_video_generations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_generations.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_generations_insert_policy" ON social_video_generations
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_generations.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_generations_update_policy" ON social_video_generations
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_generations.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_publications_select_policy" ON social_video_publications
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_publications.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_publications_insert_policy" ON social_video_publications
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_publications.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

CREATE POLICY "social_video_publications_update_policy" ON social_video_publications
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants ur
      WHERE ur.restaurant_id = social_video_publications.restaurant_id
      AND ur.user_id = auth.uid()
    )
  );

GRANT ALL ON social_video_projects TO service_role;
GRANT ALL ON social_video_generations TO service_role;
GRANT ALL ON social_video_publications TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'studio-inputs',
  'studio-inputs',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'studio-outputs',
  'studio-outputs',
  false,
  262144000,
  ARRAY['video/mp4', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;
