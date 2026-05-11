-- Settro Database Schema v1.0
-- Initial schema for Settro restaurant automation platform

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Clients table (influencers/coaches using Settro)
CREATE TABLE clients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instagram_id VARCHAR(255) UNIQUE NOT NULL,
    instagram_username VARCHAR(255) NOT NULL,
    page_id VARCHAR(255),
    access_token TEXT NOT NULL, -- Encrypted at application layer
    access_token_expires_at TIMESTAMP,
    calendly_link TEXT,
    calendly_api_key TEXT, -- Encrypted at application layer
    offer_name VARCHAR(255),
    time_zone VARCHAR(50) DEFAULT 'UTC',
    settings JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    is_active BOOLEAN DEFAULT TRUE
);

-- Contacts/Prospects table (Instagram users conversing with clients)
CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    instagram_user_id VARCHAR(255) NOT NULL,
    username VARCHAR(255),
    full_name VARCHAR(255),
    language VARCHAR(10) DEFAULT 'en',
    state VARCHAR(50) DEFAULT 'prospect', -- prospect, qualifying, booking_offered, booked, disqualified, nurture
    lead_score INTEGER DEFAULT 0,
    attributes JSONB DEFAULT '{}', -- Flexible storage for collected info
    thread_id VARCHAR(255),
    human_owner VARCHAR(255),
    last_message_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(client_id, instagram_user_id)
);

-- Index for faster contact lookups
CREATE INDEX idx_contacts_client_ig_user ON contacts(client_id, instagram_user_id);
CREATE INDEX idx_contacts_state ON contacts(state);
CREATE INDEX idx_contacts_last_message ON contacts(last_message_at DESC);

-- Messages table (conversation history)
CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    sender VARCHAR(20) NOT NULL, -- 'user', 'bot', 'human'
    text TEXT NOT NULL,
    instagram_message_id VARCHAR(255),
    timestamp TIMESTAMP DEFAULT NOW(),
    metadata JSONB DEFAULT '{}'
);

-- Index for faster message retrieval
CREATE INDEX idx_messages_contact ON messages(contact_id, timestamp DESC);

-- Bookings table (scheduled calls via Calendly)
CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    scheduled_at TIMESTAMP NOT NULL,
    calendly_event_id VARCHAR(255),
    confirmed BOOLEAN DEFAULT FALSE,
    attended BOOLEAN,
    reminder_sent_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Index for booking lookups and scheduling
CREATE INDEX idx_bookings_contact ON bookings(contact_id);
CREATE INDEX idx_bookings_scheduled ON bookings(scheduled_at);

-- Analytics events table (for tracking conversion funnel)
CREATE TABLE analytics_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    event_type VARCHAR(100) NOT NULL, -- 'conversation_started', 'qualified', 'booked', 'no_show', 'closed_deal', etc.
    event_data JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW()
);

-- Index for analytics queries
CREATE INDEX idx_analytics_client_type ON analytics_events(client_id, event_type);
CREATE INDEX idx_analytics_created ON analytics_events(created_at DESC);

-- Audit log table (for compliance and debugging)
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    event_type VARCHAR(100) NOT NULL,
    details JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW()
);

-- Index for audit queries
CREATE INDEX idx_audit_client ON audit_logs(client_id, created_at DESC);

-- Objection templates table (customizable per client)
CREATE TABLE objection_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
    key VARCHAR(100) NOT NULL,
    response_template TEXT NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(client_id, key)
);

-- Rate limiting tracking table
CREATE TABLE rate_limit_tracking (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    window_start TIMESTAMP NOT NULL,
    message_count INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(client_id, window_start)
);

-- Index for rate limit checks
CREATE INDEX idx_rate_limit_client_window ON rate_limit_tracking(client_id, window_start DESC);

-- Update timestamp trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply update triggers
CREATE TRIGGER update_clients_updated_at BEFORE UPDATE ON clients
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_contacts_updated_at BEFORE UPDATE ON contacts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_bookings_updated_at BEFORE UPDATE ON bookings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_objection_templates_updated_at BEFORE UPDATE ON objection_templates
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Row Level Security (RLS) policies
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;

-- Service role has full access (for backend operations)
-- Additional policies can be added for dashboard user access

-- Default data: Common objection templates
INSERT INTO objection_templates (client_id, key, response_template) VALUES
(NULL, 'sales_call_question', 'Not at all! 😊 This call is really just to figure out if we can help you. We have some cool stuff to share if it''s a fit, but if not, no worries – at least you''ll get some direction.'),
(NULL, 'price_request', 'Great question on pricing – it can vary based on your specific situation. Our specialist can give you a precise answer on the call. The important thing is whether this can help you reach your goals!'),
(NULL, 'too_expensive', 'I totally get it – investment is important. That''s actually why the call is valuable – you''ll see if the ROI makes sense for you. Most people find that the cost of NOT solving this problem is way higher. Want to at least explore it?'),
(NULL, 'need_to_think', 'Totally understand! What specifically do you want to think about? Maybe I can help clarify some things right now? 😊'),
(NULL, 'is_it_free', 'Is anything in life? 😅 But seriously, the call itself is free – it''s just a conversation to see if we''re a good fit. No pressure!'),
(NULL, 'guarantee_question', 'For sure – I can guarantee if you keep doing what you''ve been doing, you won''t reach the goals we talked about. That''s why this call could be valuable – to explore a different path. Fair?');

COMMENT ON TABLE clients IS 'Influencers and coaches using Settro for DM automation';
COMMENT ON TABLE contacts IS 'Instagram users (prospects) engaging with clients';
COMMENT ON TABLE messages IS 'Complete message history for all conversations';
COMMENT ON TABLE bookings IS 'Scheduled calls created via Calendly integration';
COMMENT ON TABLE analytics_events IS 'Conversion funnel and performance tracking';
COMMENT ON TABLE audit_logs IS 'Compliance and debugging audit trail';
COMMENT ON TABLE objection_templates IS 'Customizable objection handling responses';
COMMENT ON TABLE rate_limit_tracking IS 'Instagram API rate limit compliance tracking';
