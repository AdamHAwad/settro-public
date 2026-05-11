-- Remove Heartland POS integration columns
-- Heartland support is being removed, keeping only Toast integration

ALTER TABLE restaurants 
DROP COLUMN IF EXISTS heartland_api_key,
DROP COLUMN IF EXISTS heartland_merchant_id;;
