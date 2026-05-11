do $$
begin
  if exists (select 1 from cron.job where jobname = 'refresh-restaurant-menus') then
    perform cron.unschedule('refresh-restaurant-menus');
  end if;
end
$$;

select cron.schedule(
  'refresh-restaurant-menus',
  '0 4 * * *',
  $$
  select net.http_post(
    url := 'https://devapp.settro.net/api/cron/refresh-menus',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.cron_secret', true)
    ),
    body := '{}'::jsonb
  );
  $$
);
