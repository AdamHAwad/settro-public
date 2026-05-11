-- Settro Database Schema
-- All tables scoped by restaurant_id for multi-tenancy

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enum types
CREATE TYPE conversation_state AS ENUM (
  'IDLE',
  'WAITING_MISSEDCALL_YN',
  'WAITING_GREETING_YN',
  'WAITING_REORDER_YN',
  'WAITING_REORDER_CONFIRM',
  'WAITING_PICKUP_INTENT',
  'WAITING_LINK_CLICK',
  'WAITING_NAME',
  'WAITING_DONE'
);

CREATE TYPE trigger_source AS ENUM (
  'missed_call',
  'inbound_sms',
  'link_click'
);

CREATE TYPE order_status AS ENUM (
  'none',
  'done'
);

CREATE TYPE order_type AS ENUM (
  'pickup'
);

CREATE TYPE event_type AS ENUM (
  'inbound_sms',
  'outbound_sms',
  'inbound_call',
  'dial_result',
  'link_click',
  'timeout',
  'ai_classification',
  'staff_notified',
  'state_transition'
);

-- Restaurants table (multi-tenant root)
CREATE TABLE restaurants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(255) NOT NULL,
  timezone VARCHAR(100) NOT NULL DEFAULT 'America/New_York',
  -- Structured open hours: JSON format
  -- Example: {"mon": {"open": "11:00", "close": "20:00"}, "sun": {"open": "11:00", "close": "19:00"}}
  open_hours JSONB NOT NULL DEFAULT '{
    "mon": {"open": "11:00", "close": "20:00"},
    "tue": {"open": "11:00", "close": "20:00"},
    "wed": {"open": "11:00", "close": "20:00"},
    "thu": {"open": "11:00", "close": "20:00"},
    "fri": {"open": "11:00", "close": "20:00"},
    "sat": {"open": "11:00", "close": "20:00"},
    "sun": {"open": "11:00", "close": "19:00"}
  }',
  primary_forward_number VARCHAR(20) NOT NULL,
  twilio_number VARCHAR(20) NOT NULL UNIQUE,
  -- Staff notification targets: JSON array of {type: "sms"|"email"|"slack", target: "..."}
  staff_notification_targets JSONB NOT NULL DEFAULT '[]',
  ordering_url VARCHAR(500) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Contacts table
CREATE TABLE contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  phone_e164 VARCHAR(20) NOT NULL,
  name VARCHAR(255),
  last_expired_payment_order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  last_order_type order_type,
  order_counter INTEGER NOT NULL DEFAULT 0,
  opted_out BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(restaurant_id, phone_e164)
);

-- Conversations table
CREATE TABLE conversations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  state conversation_state NOT NULL DEFAULT 'IDLE',
  state_expires_at TIMESTAMPTZ,
  last_trigger_source trigger_source,
  last_order_status order_status NOT NULL DEFAULT 'none',
  assigned_staff VARCHAR(255),
  -- Idempotency: track the last processed order to prevent double increments
  last_completed_order_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Events table (append-only audit log)
CREATE TABLE events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  type event_type NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  -- Idempotency key for webhook deduplication
  idempotency_key VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Link tokens for click tracking
CREATE TABLE link_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  token VARCHAR(64) NOT NULL UNIQUE,
  clicked BOOLEAN NOT NULL DEFAULT FALSE,
  clicked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Scheduled jobs for timeouts (alternative to external job queue)
CREATE TABLE scheduled_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  job_type VARCHAR(50) NOT NULL,
  execute_at TIMESTAMPTZ NOT NULL,
  executed BOOLEAN NOT NULL DEFAULT FALSE,
  cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_contacts_restaurant_phone ON contacts(restaurant_id, phone_e164);
CREATE INDEX idx_conversations_restaurant_contact ON conversations(restaurant_id, contact_id);
CREATE INDEX idx_conversations_state_expires ON conversations(state, state_expires_at) WHERE state != 'IDLE';
CREATE INDEX idx_events_restaurant ON events(restaurant_id);
CREATE INDEX idx_events_conversation ON events(conversation_id);
CREATE INDEX idx_events_idempotency ON events(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_link_tokens_token ON link_tokens(token);
CREATE INDEX idx_scheduled_jobs_execute ON scheduled_jobs(execute_at, executed, cancelled);

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_restaurants_updated_at
  BEFORE UPDATE ON restaurants
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_contacts_updated_at
  BEFORE UPDATE ON contacts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_conversations_updated_at
  BEFORE UPDATE ON conversations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
