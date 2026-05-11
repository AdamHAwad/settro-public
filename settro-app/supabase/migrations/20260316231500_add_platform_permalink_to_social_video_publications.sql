ALTER TABLE social_video_publications
  ADD COLUMN IF NOT EXISTS platform_permalink TEXT;
