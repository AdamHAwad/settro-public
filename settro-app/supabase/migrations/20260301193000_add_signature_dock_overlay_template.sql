-- Allow the new Studio overlay style template id.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'social_video_projects_overlay_template_id_chk'
  ) THEN
    ALTER TABLE social_video_projects
      DROP CONSTRAINT social_video_projects_overlay_template_id_chk;
  END IF;
END $$;

ALTER TABLE social_video_projects
  ADD CONSTRAINT social_video_projects_overlay_template_id_chk
  CHECK (
    overlay_template_id IN (
      'logo_only',
      'logo_item_name',
      'logo_promo_cta',
      'logo_item_name_promo_cta',
      'logo_cta_signature_dock'
    )
  );
