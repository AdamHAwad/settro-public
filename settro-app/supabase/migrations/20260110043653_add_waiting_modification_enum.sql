-- Add WAITING_MODIFICATION to conversation_state enum
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_MODIFICATION';;
