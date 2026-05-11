-- Reels Studio v3 additive generation metadata for multi-shot stitch + QC

ALTER TABLE social_video_generations
  ADD COLUMN IF NOT EXISTS provider_task_ids JSONB,
  ADD COLUMN IF NOT EXISTS storyboard_plan JSONB,
  ADD COLUMN IF NOT EXISTS qc_report JSONB;

-- Backfill existing rows that only tracked a single external task id.
UPDATE social_video_generations
SET provider_task_ids = jsonb_build_array(
  jsonb_build_object(
    'shot_id', 'shot_1',
    'shot_index', 1,
    'external_task_id', external_task_id,
    'resolved_model_id', resolved_model_id,
    'status', status
  )
)
WHERE provider_task_ids IS NULL
  AND external_task_id IS NOT NULL;
