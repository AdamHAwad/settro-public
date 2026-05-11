-- Allow twilio_number to be null during registration
-- The Twilio number will be assigned later during provisioning
ALTER TABLE restaurants ALTER COLUMN twilio_number DROP NOT NULL;;
