-- Add ordering URL domain validation to restaurants table
-- This validates the ordering_url against allowed domains stored in app_settings

-- Create app_settings table if it doesn't exist (for storing configuration like allowed domains)
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Insert default allowed ordering domains (can be updated later)
INSERT INTO app_settings (key, value, description)
VALUES (
  'allowed_ordering_domains',
  '["toasttab.com"]'::jsonb,
  'List of allowed ordering URL domains. Only URLs matching these domains are permitted.'
)
ON CONFLICT (key) DO NOTHING;

-- Create function to validate ordering URL
CREATE OR REPLACE FUNCTION validate_ordering_url()
RETURNS TRIGGER AS $$
DECLARE
  allowed_domains JSONB;
  domain TEXT;
  url_host TEXT;
  is_valid BOOLEAN := FALSE;
BEGIN
  -- Only validate if ordering_url is being set or changed
  IF NEW.ordering_url IS NULL OR NEW.ordering_url = '' THEN
    RETURN NEW;
  END IF;
  
  -- Skip validation if ordering_url hasn't changed
  IF TG_OP = 'UPDATE' AND OLD.ordering_url = NEW.ordering_url THEN
    RETURN NEW;
  END IF;
  
  -- Get allowed domains from settings
  SELECT value INTO allowed_domains
  FROM app_settings
  WHERE key = 'allowed_ordering_domains';
  
  -- If no settings found, allow any (fail open for safety during initial setup)
  IF allowed_domains IS NULL THEN
    RETURN NEW;
  END IF;
  
  -- Extract hostname from URL
  BEGIN
    -- Extract the host from the URL (handles http:// and https://)
    url_host := LOWER(
      REGEXP_REPLACE(
        REGEXP_REPLACE(NEW.ordering_url, '^https?://', ''),
        '/.*$', ''
      )
    );
    
    -- Check if host matches any allowed domain (exact or subdomain match)
    FOR domain IN SELECT jsonb_array_elements_text(allowed_domains)
    LOOP
      IF url_host = LOWER(domain) OR url_host LIKE '%.' || LOWER(domain) THEN
        is_valid := TRUE;
        EXIT;
      END IF;
    END LOOP;
    
    IF NOT is_valid THEN
      RAISE EXCEPTION 'Invalid ordering URL domain. Only the following domains are allowed: %', allowed_domains::text
        USING ERRCODE = 'check_violation';
    END IF;
    
  EXCEPTION
    WHEN OTHERS THEN
      -- If URL parsing fails, it's invalid
      IF SQLERRM LIKE 'Invalid ordering URL%' THEN
        RAISE;
      END IF;
      RAISE EXCEPTION 'Invalid ordering URL format'
        USING ERRCODE = 'check_violation';
  END;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for INSERT operations
DROP TRIGGER IF EXISTS validate_ordering_url_insert ON restaurants;
CREATE TRIGGER validate_ordering_url_insert
  BEFORE INSERT ON restaurants
  FOR EACH ROW
  EXECUTE FUNCTION validate_ordering_url();

-- Create trigger for UPDATE operations
DROP TRIGGER IF EXISTS validate_ordering_url_update ON restaurants;
CREATE TRIGGER validate_ordering_url_update
  BEFORE UPDATE ON restaurants
  FOR EACH ROW
  EXECUTE FUNCTION validate_ordering_url();

-- Add updated_at trigger for app_settings
DROP TRIGGER IF EXISTS update_app_settings_updated_at ON app_settings;
CREATE TRIGGER update_app_settings_updated_at
  BEFORE UPDATE ON app_settings
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();;
