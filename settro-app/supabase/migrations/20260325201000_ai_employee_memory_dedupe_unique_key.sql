-- AI Employee Phase 1 follow-up
-- Deduplicate restaurant-scoped memory rows before enforcing a normal unique key.

WITH ranked_memories AS (
  SELECT
    ctid,
    row_number() OVER (
      PARTITION BY restaurant_id, dedupe_key
      ORDER BY created_at DESC, id DESC
    ) AS rn
  FROM ai_employee_memories
  WHERE dedupe_key IS NOT NULL
)
DELETE FROM ai_employee_memories memories
USING ranked_memories ranked
WHERE memories.ctid = ranked.ctid
  AND ranked.rn > 1;

DROP INDEX IF EXISTS idx_ai_employee_memories_dedupe_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ai_employee_memories_restaurant_dedupe_key_unique'
  ) THEN
    ALTER TABLE ai_employee_memories
      ADD CONSTRAINT ai_employee_memories_restaurant_dedupe_key_unique
      UNIQUE (restaurant_id, dedupe_key);
  END IF;
END $$;
