-- Add 'seamless' to the ordering_site_type allowed values
-- This enables the Seamless/Grubhub deterministic ordering flow

-- Drop the existing check constraint
ALTER TABLE restaurants
  DROP CONSTRAINT IF EXISTS restaurants_ordering_site_type_check;

-- Re-create with 'seamless' added to the allowed values
ALTER TABLE restaurants
  ADD CONSTRAINT restaurants_ordering_site_type_check
    CHECK (ordering_site_type IN (
      'generic', 'toast', 'square', 'clover', 'doordash', 'seamless'
    ));;
