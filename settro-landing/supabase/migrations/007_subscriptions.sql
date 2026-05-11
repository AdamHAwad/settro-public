-- Migration: Add subscriptions table for Polar.sh payment integration
-- Date: 2025-10-28
-- Description: Tracks subscription plans, status, and message usage limits

-- Create subscriptions table
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE UNIQUE,

  -- Polar IDs
  polar_customer_id VARCHAR(255),
  polar_subscription_id VARCHAR(255) UNIQUE NOT NULL,

  -- Subscription details
  plan_name VARCHAR(50) NOT NULL CHECK (plan_name IN ('trial', 'starter', 'growth', 'scale', 'enterprise')),
  status VARCHAR(50) NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'paused')),

  -- Message limits
  message_limit INTEGER NOT NULL,
  messages_used_current_period INTEGER DEFAULT 0,

  -- Billing periods
  period_start TIMESTAMP WITH TIME ZONE NOT NULL,
  period_end TIMESTAMP WITH TIME ZONE NOT NULL,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,

  -- Timestamps
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_subscriptions_client_id ON subscriptions(client_id);
CREATE INDEX idx_subscriptions_polar_id ON subscriptions(polar_subscription_id);
CREATE INDEX idx_subscriptions_status ON subscriptions(status);

-- Add comment for documentation
COMMENT ON TABLE subscriptions IS 'Tracks Polar.sh subscription plans and message usage limits';
COMMENT ON COLUMN subscriptions.plan_name IS 'Subscription tier: trial, starter, growth, scale, enterprise';
COMMENT ON COLUMN subscriptions.status IS 'Current subscription status: trialing, active, past_due, canceled, paused';
COMMENT ON COLUMN subscriptions.message_limit IS 'Maximum messages allowed per billing period';
COMMENT ON COLUMN subscriptions.messages_used_current_period IS 'Number of messages sent in current billing period';
COMMENT ON COLUMN subscriptions.cancel_at_period_end IS 'Whether subscription will cancel at end of current period';
