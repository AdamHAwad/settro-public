-- Ensure webhook idempotency is enforced at the database layer.
-- This migration also removes the known duplicate rows created before
-- idempotency had a unique constraint.

-- 1) Remove duplicate events by idempotency_key, keeping the earliest row.
WITH ranked_events AS (
  SELECT
    id,
    idempotency_key,
    ROW_NUMBER() OVER (
      PARTITION BY idempotency_key
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM public.events
  WHERE idempotency_key IS NOT NULL
),
deleted_events AS (
  DELETE FROM public.events e
  USING ranked_events r
  WHERE e.id = r.id
    AND r.rn > 1
  RETURNING e.id
)
SELECT COUNT(*) AS deleted_duplicate_events FROM deleted_events;

-- 2) Remove duplicate conversation shells that have no linked events/orders.
-- Keep the "best" conversation per restaurant/contact/channel:
-- most activity first, then most recent updates.
WITH conversation_stats AS (
  SELECT
    c.id,
    c.restaurant_id,
    c.contact_id,
    c.channel,
    c.updated_at,
    c.created_at,
    COUNT(DISTINCT e.id) AS events_count,
    COUNT(DISTINCT o.id) AS orders_count
  FROM public.conversations c
  LEFT JOIN public.events e ON e.conversation_id = c.id
  LEFT JOIN public.orders o ON o.conversation_id = c.id
  GROUP BY
    c.id,
    c.restaurant_id,
    c.contact_id,
    c.channel,
    c.updated_at,
    c.created_at
),
ranked_conversations AS (
  SELECT
    cs.*,
    ROW_NUMBER() OVER (
      PARTITION BY cs.restaurant_id, cs.contact_id, cs.channel
      ORDER BY
        cs.events_count DESC,
        cs.orders_count DESC,
        cs.updated_at DESC,
        cs.created_at DESC,
        cs.id ASC
    ) AS rn
  FROM conversation_stats cs
),
deleted_conversations AS (
  DELETE FROM public.conversations c
  USING ranked_conversations rc
  WHERE c.id = rc.id
    AND rc.rn > 1
    AND rc.events_count = 0
    AND rc.orders_count = 0
  RETURNING c.id
)
SELECT COUNT(*) AS deleted_duplicate_conversations FROM deleted_conversations;

-- 3) Enforce idempotency uniqueness (non-null keys only).
CREATE UNIQUE INDEX IF NOT EXISTS events_idempotency_key_unique_idx
  ON public.events (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
