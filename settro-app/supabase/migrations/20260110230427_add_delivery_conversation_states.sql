-- Add new conversation states for delivery flow
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_FULFILLMENT_CHOICE';
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_DELIVERY_ADDRESS';;
