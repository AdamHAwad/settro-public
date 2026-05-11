-- Add ETA-related settings to restaurants table
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS base_prep_minutes INTEGER DEFAULT 15,
  ADD COLUMN IF NOT EXISTS busy_hour_multiplier NUMERIC(3,2) DEFAULT 1.50,
  ADD COLUMN IF NOT EXISTS busy_hours JSONB DEFAULT '{"lunch": {"start": "11:00", "end": "14:00"}, "dinner": {"start": "17:00", "end": "20:00"}}';

-- Add comments for the new columns
COMMENT ON COLUMN restaurants.base_prep_minutes IS 'Base preparation time in minutes for a single-item order';
COMMENT ON COLUMN restaurants.busy_hour_multiplier IS 'Multiplier applied to prep time during busy hours (e.g., 1.5 = 50% longer)';
COMMENT ON COLUMN restaurants.busy_hours IS 'JSON config for busy hour periods: {"lunch": {"start": "HH:MM", "end": "HH:MM"}, "dinner": {...}}';;
