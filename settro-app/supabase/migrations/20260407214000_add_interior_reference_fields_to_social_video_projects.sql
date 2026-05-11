ALTER TABLE public.social_video_projects
  ADD COLUMN IF NOT EXISTS interior_image_path TEXT,
  ADD COLUMN IF NOT EXISTS interior_image_source TEXT,
  ADD COLUMN IF NOT EXISTS interior_image_origin_url TEXT;
