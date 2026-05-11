-- Enable pg_cron and pg_net extensions
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Grant usage to postgres role
GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;

-- Schedule menu refresh job to run daily at 4 AM UTC
-- This calls the refresh-menus API endpoint
SELECT cron.schedule(
  'refresh-restaurant-menus',  -- job name
  '0 4 * * *',                 -- cron expression: daily at 4 AM UTC
  $$
  SELECT net.http_post(
    url := 'https://app.settro.net/api/cron/refresh-menus',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.cron_secret', true)
    ),
    body := '{}'::jsonb
  );
  $$
);;
