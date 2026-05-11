-- Order Feedback Collection
-- Stores customer feedback ratings (1-5 stars) after order completion

-- Create order_feedback table
CREATE TABLE order_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(order_id) -- One feedback per order
);

-- Create feedback_requests table to track sent feedback requests
CREATE TABLE feedback_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE UNIQUE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  scheduled_for TIMESTAMPTZ NOT NULL, -- When the feedback request should be sent (3 hours after order completion)
  sent_at TIMESTAMPTZ, -- When the request was actually sent
  feedback_received_at TIMESTAMPTZ, -- When feedback was submitted
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for efficient queries
CREATE INDEX idx_order_feedback_restaurant_id ON order_feedback(restaurant_id);
CREATE INDEX idx_order_feedback_created_at ON order_feedback(created_at DESC);
CREATE INDEX idx_order_feedback_rating ON order_feedback(rating);
CREATE INDEX idx_feedback_requests_scheduled ON feedback_requests(scheduled_for) WHERE sent_at IS NULL;
CREATE INDEX idx_feedback_requests_order_id ON feedback_requests(order_id);

-- Add RLS policies
ALTER TABLE order_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback_requests ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view feedback for their restaurants
CREATE POLICY "Users can view their restaurant feedback"
  ON order_feedback FOR SELECT
  USING (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

-- Policy: Feedback can be inserted by anyone (public API for rating submission)
CREATE POLICY "Anyone can submit feedback"
  ON order_feedback FOR INSERT
  WITH CHECK (true);

-- Policy: Users can view feedback requests for their restaurants
CREATE POLICY "Users can view their feedback requests"
  ON feedback_requests FOR SELECT
  USING (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

-- Grant permissions to service role for cron job
GRANT ALL ON order_feedback TO service_role;
GRANT ALL ON feedback_requests TO service_role;

-- Add comments for documentation
COMMENT ON TABLE order_feedback IS 'Stores customer feedback ratings (1-5 stars) submitted after order completion';
COMMENT ON TABLE feedback_requests IS 'Tracks scheduled feedback request messages to customers';
COMMENT ON COLUMN feedback_requests.scheduled_for IS 'Timestamp when the feedback request should be sent (3 hours after order completion)';;
