-- Per-restaurant agency workflow event log for live admin debugging.
CREATE TABLE IF NOT EXISTS public.agency_workflow_events (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  level TEXT NOT NULL CHECK (level IN ('debug', 'info', 'warn', 'error', 'event')),
  event TEXT NOT NULL,
  restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE CASCADE,
  workflow_run_id UUID REFERENCES public.agency_workflow_runs(id) ON DELETE SET NULL,
  outbox_id UUID REFERENCES public.agency_outbox(id) ON DELETE SET NULL,
  correlation_id TEXT,
  message TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_agency_workflow_events_restaurant_created_at
  ON public.agency_workflow_events (restaurant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agency_workflow_events_level_created_at
  ON public.agency_workflow_events (level, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agency_workflow_events_run_created_at
  ON public.agency_workflow_events (workflow_run_id, created_at DESC);
