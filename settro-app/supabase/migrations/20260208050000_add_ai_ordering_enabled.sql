-- Adds a feature-flag for disabling automated AI ordering / auto-replies per restaurant.
-- Defaults to enabled to preserve existing behavior.

alter table public.restaurants
add column if not exists ai_ordering_enabled boolean not null default true;

