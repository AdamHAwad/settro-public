-- Low Rating Alert Function
-- Sends notification to restaurant owner when feedback rating is 3 or below

-- Function to process low rating alerts via pg_net
-- This will be called by a trigger when a low rating is inserted
CREATE OR REPLACE FUNCTION notify_low_rating_alert()
RETURNS TRIGGER AS $$
DECLARE
  restaurant_record RECORD;
  contact_record RECORD;
  order_record RECORD;
  alert_message TEXT;
BEGIN
  -- Only process ratings of 3 or below
  IF NEW.rating > 3 THEN
    RETURN NEW;
  END IF;

  -- Get restaurant info
  SELECT name, staff_notification_targets 
  INTO restaurant_record
  FROM restaurants 
  WHERE id = NEW.restaurant_id;

  -- Get contact info if available
  IF NEW.contact_id IS NOT NULL THEN
    SELECT name, phone_e164 
    INTO contact_record
    FROM contacts 
    WHERE id = NEW.contact_id;
  END IF;

  -- Get order info
  SELECT customer_name, completed_at
  INTO order_record
  FROM orders
  WHERE id = NEW.order_id;

  -- Build alert message
  alert_message := '⚠️ Low Rating Alert for ' || COALESCE(restaurant_record.name, 'your restaurant') || E'\n\n';
  alert_message := alert_message || 'Rating: ' || NEW.rating || '/5 stars' || E'\n';
  
  IF NEW.comment IS NOT NULL AND NEW.comment != '' THEN
    alert_message := alert_message || 'Comment: "' || NEW.comment || '"' || E'\n';
  END IF;
  
  IF order_record.customer_name IS NOT NULL THEN
    alert_message := alert_message || 'Customer: ' || order_record.customer_name || E'\n';
  ELSIF contact_record.name IS NOT NULL THEN
    alert_message := alert_message || 'Customer: ' || contact_record.name || E'\n';
  END IF;
  
  alert_message := alert_message || E'\nPlease review and follow up as needed.';

  -- Log the alert event for the events table (this will trigger the existing notification system)
  INSERT INTO events (
    restaurant_id,
    contact_id,
    type,
    payload,
    idempotency_key
  ) VALUES (
    NEW.restaurant_id,
    NEW.contact_id,
    'staff_notified',
    jsonb_build_object(
      'notification_type', 'low_rating_alert',
      'order_id', NEW.order_id,
      'rating', NEW.rating,
      'comment', NEW.comment,
      'message', alert_message
    ),
    'low_rating_trigger_' || NEW.order_id::TEXT
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to send low rating alerts when feedback is inserted
CREATE TRIGGER trigger_low_rating_alert
  AFTER INSERT ON order_feedback
  FOR EACH ROW
  EXECUTE FUNCTION notify_low_rating_alert();

-- Add comment
COMMENT ON FUNCTION notify_low_rating_alert() IS 'Sends notification to restaurant staff when a low rating (3 or below) is received';;
