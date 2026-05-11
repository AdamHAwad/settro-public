
-- Increase phone_e164 column length to accommodate Facebook PSIDs
-- Facebook PSIDs can be up to 20 digits, plus "facebook:" prefix = ~30 chars
-- Using 50 to be safe for future channels
ALTER TABLE contacts 
ALTER COLUMN phone_e164 TYPE varchar(50);
;
