-- Studio Openverse music selector support

ALTER TABLE IF EXISTS social_video_projects
  ADD COLUMN IF NOT EXISTS music_config JSONB NOT NULL DEFAULT jsonb_build_object(
    'enabled', false,
    'provider', null,
    'track_id', null,
    'track_title', null,
    'track_creator', null,
    'license', null,
    'license_url', null,
    'attribution', null,
    'duration_ms', null,
    'volume', 0.28,
    'start_ms', 0
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'social_video_projects_music_config_object_chk'
  ) THEN
    ALTER TABLE social_video_projects
      ADD CONSTRAINT social_video_projects_music_config_object_chk
      CHECK (jsonb_typeof(music_config) = 'object');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'social_video_projects_music_config_volume_chk'
  ) THEN
    ALTER TABLE social_video_projects
      ADD CONSTRAINT social_video_projects_music_config_volume_chk
      CHECK (
        jsonb_typeof(music_config -> 'volume') IN ('number', 'string')
        AND ((music_config ->> 'volume')::numeric BETWEEN 0.05 AND 1.0)
      );
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'social_video_projects_music_config_start_ms_chk'
  ) THEN
    ALTER TABLE social_video_projects
      ADD CONSTRAINT social_video_projects_music_config_start_ms_chk
      CHECK (
        jsonb_typeof(music_config -> 'start_ms') IN ('number', 'string')
        AND ((music_config ->> 'start_ms')::int >= 0)
      );
  END IF;
END
$$;

ALTER TABLE IF EXISTS social_video_publications
  ADD COLUMN IF NOT EXISTS music_snapshot JSONB;

CREATE TABLE IF NOT EXISTS studio_music_usage (
  track_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  title TEXT,
  creator TEXT,
  license TEXT,
  selection_count BIGINT NOT NULL DEFAULT 0,
  publish_count BIGINT NOT NULL DEFAULT 0,
  last_selected_at TIMESTAMPTZ,
  last_published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_studio_music_usage_rank
  ON studio_music_usage (publish_count DESC, selection_count DESC, updated_at DESC);

GRANT ALL ON studio_music_usage TO service_role;
