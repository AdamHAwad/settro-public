-- Ensure Square is an allowed ordering_site_type value (idempotent).
-- NOTE: This repo already includes 'square' in earlier migrations, but we keep this
-- migration so environments that missed earlier constraint updates still accept Square.

ALTER TABLE restaurants
  DROP CONSTRAINT IF EXISTS restaurants_ordering_site_type_check;

ALTER TABLE restaurants
  ADD CONSTRAINT restaurants_ordering_site_type_check
    CHECK (ordering_site_type IN (
      'generic',
      'toast',
      'square',
      'clover',
      'doordash',
      'seamless'
    ));

