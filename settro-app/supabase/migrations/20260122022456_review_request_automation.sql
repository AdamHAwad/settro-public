-- Add Google review URL to restaurants table
ALTER TABLE restaurants 
ADD COLUMN IF NOT EXISTS google_review_url VARCHAR(500);

COMMENT ON COLUMN restaurants.google_review_url IS 'Direct URL to the restaurant''s Google review page';

-- Create review_requests table to track review requests sent to customers
CREATE TABLE review_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  feedback_id UUID NOT NULL REFERENCES order_feedback(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  
  -- Platform tracking
  platform VARCHAR(20) NOT NULL CHECK (platform IN ('google', 'yelp')),
  review_url TEXT NOT NULL,
  
  -- Request tracking
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  clicked_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  
  -- Status tracking
  status VARCHAR(20) NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'clicked', 'completed', 'expired')),
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  
  -- Ensure one request per platform per feedback
  UNIQUE (feedback_id, platform)
);

-- Add comments
COMMENT ON TABLE review_requests IS 'Tracks review requests sent to customers after positive feedback (5-star ratings)';
COMMENT ON COLUMN review_requests.platform IS 'Review platform: google or yelp';
COMMENT ON COLUMN review_requests.review_url IS 'Direct URL to the review page for this restaurant';
COMMENT ON COLUMN review_requests.clicked_at IS 'When the customer clicked the review link';
COMMENT ON COLUMN review_requests.completed_at IS 'When we detected the review was completed (if trackable)';
COMMENT ON COLUMN review_requests.status IS 'sent: link sent, clicked: link opened, completed: review submitted, expired: link expired';

-- Create indexes for efficient queries
CREATE INDEX idx_review_requests_restaurant_id ON review_requests(restaurant_id);
CREATE INDEX idx_review_requests_feedback_id ON review_requests(feedback_id);
CREATE INDEX idx_review_requests_contact_id ON review_requests(contact_id);
CREATE INDEX idx_review_requests_status ON review_requests(status);
CREATE INDEX idx_review_requests_created_at ON review_requests(created_at DESC);

-- Enable RLS
ALTER TABLE review_requests ENABLE ROW LEVEL SECURITY;

-- RLS policies for review_requests
CREATE POLICY "Users can view review requests for their restaurants"
  ON review_requests FOR SELECT
  USING (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert review requests for their restaurants"
  ON review_requests FOR INSERT
  WITH CHECK (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update review requests for their restaurants"
  ON review_requests FOR UPDATE
  USING (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION update_review_requests_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_review_requests_updated_at
  BEFORE UPDATE ON review_requests
  FOR EACH ROW
  EXECUTE FUNCTION update_review_requests_updated_at();;
