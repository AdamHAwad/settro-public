ALTER TABLE public.website_crawl_jobs
  DROP CONSTRAINT IF EXISTS website_crawl_jobs_requested_by_user_id_fkey,
  ADD CONSTRAINT website_crawl_jobs_requested_by_user_id_fkey
    FOREIGN KEY (requested_by_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;
