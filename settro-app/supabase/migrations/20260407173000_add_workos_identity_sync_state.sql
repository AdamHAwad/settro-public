create table if not exists public.workos_identity_sync_state (
  sync_key text primary key,
  after_cursor text,
  range_start timestamptz,
  lease_token text,
  lease_expires_at timestamptz,
  last_success_at timestamptz,
  last_error_at timestamptz,
  last_error_event_id text,
  last_error_message text
);

insert into public.workos_identity_sync_state (
  sync_key,
  range_start
)
values (
  'primary',
  now()
)
on conflict (sync_key) do nothing;

create or replace function public.acquire_workos_identity_sync_lease(
  p_sync_key text,
  p_lease_token text,
  p_now timestamptz,
  p_lease_expires_at timestamptz,
  p_range_start timestamptz
)
returns setof public.workos_identity_sync_state
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.workos_identity_sync_state (
    sync_key,
    range_start
  )
  values (
    p_sync_key,
    p_range_start
  )
  on conflict (sync_key) do nothing;

  return query
    update public.workos_identity_sync_state
       set range_start = coalesce(workos_identity_sync_state.range_start, p_range_start),
           lease_token = p_lease_token,
           lease_expires_at = p_lease_expires_at
     where sync_key = p_sync_key
       and (
         lease_token is null
         or lease_expires_at is null
         or lease_expires_at <= p_now
         or lease_token = p_lease_token
       )
  returning *;
end;
$$;

grant execute on function public.acquire_workos_identity_sync_lease(
  text,
  text,
  timestamptz,
  timestamptz,
  timestamptz
) to service_role;
