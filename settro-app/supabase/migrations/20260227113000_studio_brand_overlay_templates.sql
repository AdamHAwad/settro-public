-- Studio branded overlay templates + restaurant brand logo metadata

ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS brand_logo_path TEXT,
  ADD COLUMN IF NOT EXISTS brand_logo_source_url TEXT,
  ADD COLUMN IF NOT EXISTS brand_logo_status TEXT NOT NULL DEFAULT 'missing',
  ADD COLUMN IF NOT EXISTS brand_logo_error TEXT,
  ADD COLUMN IF NOT EXISTS brand_logo_updated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'restaurants_brand_logo_status_chk'
  ) THEN
    ALTER TABLE restaurants
      ADD CONSTRAINT restaurants_brand_logo_status_chk
      CHECK (brand_logo_status IN ('missing', 'processing', 'ready', 'failed'));
  END IF;
END $$;

ALTER TABLE social_video_projects
  ADD COLUMN IF NOT EXISTS overlay_template_id TEXT NOT NULL DEFAULT 'logo_item_name_promo_cta',
  ADD COLUMN IF NOT EXISTS overlay_template_config JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'social_video_projects_overlay_template_id_chk'
  ) THEN
    ALTER TABLE social_video_projects
      ADD CONSTRAINT social_video_projects_overlay_template_id_chk
      CHECK (overlay_template_id IN (
        'logo_only',
        'logo_item_name',
        'logo_promo_cta',
        'logo_item_name_promo_cta'
      ));
  END IF;
END $$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'brand-assets',
  'brand-assets',
  false,
  10485760,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "brand_assets_service_role_select" ON storage.objects;
DROP POLICY IF EXISTS "brand_assets_service_role_insert" ON storage.objects;
DROP POLICY IF EXISTS "brand_assets_service_role_update" ON storage.objects;
DROP POLICY IF EXISTS "brand_assets_service_role_delete" ON storage.objects;

CREATE POLICY "brand_assets_service_role_select" ON storage.objects
  FOR SELECT
  TO service_role
  USING (bucket_id = 'brand-assets');

CREATE POLICY "brand_assets_service_role_insert" ON storage.objects
  FOR INSERT
  TO service_role
  WITH CHECK (bucket_id = 'brand-assets');

CREATE POLICY "brand_assets_service_role_update" ON storage.objects
  FOR UPDATE
  TO service_role
  USING (bucket_id = 'brand-assets')
  WITH CHECK (bucket_id = 'brand-assets');

CREATE POLICY "brand_assets_service_role_delete" ON storage.objects
  FOR DELETE
  TO service_role
  USING (bucket_id = 'brand-assets');
