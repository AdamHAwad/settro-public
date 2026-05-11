-- Agency automation core schema

CREATE TABLE IF NOT EXISTS agency_outbox (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_type TEXT NOT NULL,
  restaurant_id UUID REFERENCES restaurants(id) ON DELETE CASCADE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  not_before TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_agency_outbox_status CHECK (status IN ('pending', 'processing', 'processed', 'failed', 'dead_letter'))
);

CREATE INDEX IF NOT EXISTS idx_agency_outbox_claim
  ON agency_outbox (status, not_before, created_at);

CREATE INDEX IF NOT EXISTS idx_agency_outbox_restaurant
  ON agency_outbox (restaurant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agency_workflow_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  workflow_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  current_step TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT chk_agency_workflow_status CHECK (status IN ('running', 'completed', 'failed', 'cancelled'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agency_workflow_runs_active
  ON agency_workflow_runs (restaurant_id, workflow_key)
  WHERE status = 'running';

ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS twilio_subaccount_sid VARCHAR(50),
  ADD COLUMN IF NOT EXISTS twilio_subaccount_auth_token_enc TEXT,
  ADD COLUMN IF NOT EXISTS twilio_phone_number_sid VARCHAR(50),
  ADD COLUMN IF NOT EXISTS twilio_number_status VARCHAR(50) DEFAULT 'not_configured',
  ADD COLUMN IF NOT EXISTS twilio_event_sink_sid VARCHAR(50),
  ADD COLUMN IF NOT EXISTS twilio_event_subscription_sid VARCHAR(50),
  ADD COLUMN IF NOT EXISTS twilio_usa2p_sid VARCHAR(50),
  ADD COLUMN IF NOT EXISTS twilio_a2p_profile_bundle_sid VARCHAR(50),
  ADD COLUMN IF NOT EXISTS agency_setup_status VARCHAR(50) DEFAULT 'not_configured',
  ADD COLUMN IF NOT EXISTS agency_last_error TEXT,
  ADD COLUMN IF NOT EXISTS agency_last_error_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS a2p_submission_payload JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_restaurants_twilio_number_status'
  ) THEN
    ALTER TABLE restaurants
      ADD CONSTRAINT chk_restaurants_twilio_number_status
      CHECK (twilio_number_status IN ('pending', 'active', 'failed', 'action_required', 'not_configured'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_restaurants_agency_setup_status'
  ) THEN
    ALTER TABLE restaurants
      ADD CONSTRAINT chk_restaurants_agency_setup_status
      CHECK (
        agency_setup_status IN (
          'not_configured',
          'queued',
          'number_provisioned',
          'website_generated',
          'waiting_for_data',
          'waiting_for_approval',
          'waiting_for_number_registration',
          'approved',
          'action_required',
          'manual_existing',
          'not_eligible'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_restaurants_twilio_subaccount_sid
  ON restaurants (twilio_subaccount_sid);

CREATE INDEX IF NOT EXISTS idx_restaurants_twilio_number_status
  ON restaurants (twilio_number_status);

CREATE INDEX IF NOT EXISTS idx_restaurants_agency_setup_status
  ON restaurants (agency_setup_status);

CREATE OR REPLACE FUNCTION agency_enqueue_setup_request()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.onboarding_completed IS TRUE
    AND COALESCE(NEW.subscription_plan, '') IN ('growth', 'scale')
  THEN
    INSERT INTO agency_outbox (
      event_type,
      restaurant_id,
      payload,
      idempotency_key,
      status
    ) VALUES (
      'restaurant.agency.setup.requested',
      NEW.id,
      jsonb_build_object('source', 'restaurants_trigger'),
      'restaurant.agency.setup.requested:' || NEW.id::text,
      'pending'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_agency_enqueue_setup_request ON restaurants;
CREATE TRIGGER trg_agency_enqueue_setup_request
AFTER INSERT OR UPDATE OF onboarding_completed, subscription_plan
ON restaurants
FOR EACH ROW
EXECUTE FUNCTION agency_enqueue_setup_request();
