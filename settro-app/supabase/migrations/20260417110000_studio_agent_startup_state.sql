ALTER TABLE public.social_video_projects
  ADD COLUMN IF NOT EXISTS agent_error_code TEXT,
  ADD COLUMN IF NOT EXISTS agent_error_message TEXT,
  ADD COLUMN IF NOT EXISTS agent_error_retryable BOOLEAN,
  ADD COLUMN IF NOT EXISTS agent_status_updated_at TIMESTAMPTZ;
