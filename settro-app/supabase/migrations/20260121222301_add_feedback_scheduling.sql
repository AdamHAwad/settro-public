-- Feedback Scheduling System
-- Triggers feedback request creation when orders are completed
-- Cron job processes pending requests 3 hours after order completion

-- Function to create a feedback request when an order is completed
CREATE OR REPLACE FUNCTION create_feedback_request()
RETURNS TRIGGER AS $$
BEGIN
  -- Only create feedback request if:
  -- 1. Status changed to 'completed'
  -- 2. completed_at is set
  -- 3. Order has a contact_id (so we can message them)
  IF NEW.status = 'completed' 
     AND NEW.completed_at IS NOT NULL 
     AND OLD.status IS DISTINCT FROM 'completed'
     AND NEW.contact_id IS NOT NULL THEN
    
    -- Insert feedback request scheduled for 3 hours after completion
    INSERT INTO feedback_requests (
      order_id,
      restaurant_id,
      contact_id,
      scheduled_for
    ) VALUES (
      NEW.id,
      NEW.restaurant_id,
      NEW.contact_id,
      NEW.completed_at + INTERVAL '3 hours'
    )
    ON CONFLICT (order_id) DO NOTHING; -- Avoid duplicates
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create feedback request on order completion
CREATE TRIGGER trigger_create_feedback_request
  AFTER UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION create_feedback_request();

-- Function to process pending feedback requests
-- This will be called by pg_cron every 5 minutes
CREATE OR REPLACE FUNCTION process_pending_feedback_requests()
RETURNS INTEGER AS $$
DECLARE
  processed_count INTEGER := 0;
  request RECORD;
  contact RECORD;
  restaurant RECORD;
  feedback_url TEXT;
  message_body TEXT;
BEGIN
  -- Find all pending feedback requests where:
  -- 1. scheduled_for has passed (3 hours after order completion)
  -- 2. sent_at is NULL (not yet sent)
  -- 3. No feedback has been received yet
  FOR request IN
    SELECT 
      fr.id,
      fr.order_id,
      fr.restaurant_id,
      fr.contact_id,
      c.phone_e164,
      c.name as customer_name,
      r.name as restaurant_name,
      r.twilio_number,
      r.twilio_messaging_service_sid
    FROM feedback_requests fr
    JOIN contacts c ON c.id = fr.contact_id
    JOIN restaurants r ON r.id = fr.restaurant_id
    WHERE fr.scheduled_for <= NOW()
      AND fr.sent_at IS NULL
      AND fr.feedback_received_at IS NULL
      AND c.opted_out = false
      AND c.phone_e164 IS NOT NULL
    ORDER BY fr.scheduled_for
    LIMIT 50 -- Process in batches to avoid long-running transactions
  LOOP
    -- Generate feedback URL with order_id as token
    feedback_url := 'https://settro.com/feedback/' || request.order_id::TEXT;
    
    -- Create message body
    message_body := 'Hi' || 
      CASE WHEN request.customer_name IS NOT NULL 
        THEN ' ' || split_part(request.customer_name, ' ', 1) 
        ELSE '' 
      END ||
      '! Thanks for your order from ' || request.restaurant_name || 
      '. We''d love to hear how it went! Please rate your experience (1-5 stars): ' || 
      feedback_url;
    
    -- Log the outbound message event
    INSERT INTO events (
      restaurant_id,
      contact_id,
      type,
      payload,
      idempotency_key
    ) VALUES (
      request.restaurant_id,
      request.contact_id,
      'outbound_sms',
      jsonb_build_object(
        'message', message_body,
        'to', request.phone_e164,
        'type', 'feedback_request',
        'order_id', request.order_id
      ),
      'feedback_request_' || request.order_id::TEXT
    );
    
    -- Mark the request as sent
    UPDATE feedback_requests
    SET sent_at = NOW()
    WHERE id = request.id;
    
    processed_count := processed_count + 1;
  END LOOP;
  
  RETURN processed_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission to postgres role (for pg_cron)
GRANT EXECUTE ON FUNCTION process_pending_feedback_requests() TO postgres;

-- Schedule the cron job to run every 5 minutes
SELECT cron.schedule(
  'process-feedback-requests',
  '*/5 * * * *', -- Every 5 minutes
  'SELECT process_pending_feedback_requests()'
);

-- Add comments
COMMENT ON FUNCTION create_feedback_request() IS 'Trigger function that creates a feedback request when an order is marked as completed';
COMMENT ON FUNCTION process_pending_feedback_requests() IS 'Processes pending feedback requests and sends SMS messages to customers';;
