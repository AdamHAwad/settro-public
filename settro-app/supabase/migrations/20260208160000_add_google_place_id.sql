-- Add Google Place ID for automated review requests.
ALTER TABLE public.restaurants
ADD COLUMN IF NOT EXISTS google_place_id TEXT;

