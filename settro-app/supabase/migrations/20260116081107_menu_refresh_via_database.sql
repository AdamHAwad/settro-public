-- Alternative: Create a function that marks stale menus for refresh
-- This can be called by pg_cron and the API can pick up pending refreshes

CREATE OR REPLACE FUNCTION mark_stale_menus_for_refresh()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  updated_count INTEGER;
BEGIN
  -- Mark menus older than 24 hours as pending refresh
  UPDATE restaurant_menu_cache
  SET scrape_status = 'pending'
  WHERE scrape_status = 'completed'
    AND last_synced_at < NOW() - INTERVAL '24 hours';
  
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  
  RETURN updated_count;
END;
$$;

-- Schedule this function to run daily at 4 AM UTC
SELECT cron.schedule(
  'mark-stale-menus',
  '0 4 * * *',
  'SELECT mark_stale_menus_for_refresh();'
);;
