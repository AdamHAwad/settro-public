create table if not exists public.social_oauth_pending_sessions (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('facebook')),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  created_by uuid null references public.app_users(id) on delete set null,
  encrypted_long_lived_user_token text not null,
  facebook_oauth_user_id text null,
  candidate_pages jsonb not null default '[]'::jsonb,
  callback_target text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists social_oauth_pending_sessions_restaurant_idx
  on public.social_oauth_pending_sessions (restaurant_id, provider);

create index if not exists social_oauth_pending_sessions_expires_idx
  on public.social_oauth_pending_sessions (expires_at);

comment on table public.social_oauth_pending_sessions is
  'Short-lived pending OAuth state for native social channel linking flows that cannot rely on browser cookies.';

comment on column public.social_oauth_pending_sessions.encrypted_long_lived_user_token is
  'AES-GCM encrypted long-lived user token used to resolve a selected Facebook Page after a native redirect.';

create table if not exists public.mobile_device_registrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  platform text not null check (platform in ('ios')),
  device_token text not null,
  environment text not null check (environment in ('sandbox', 'production')),
  device_name text null,
  last_seen_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, restaurant_id, device_token)
);

create unique index if not exists mobile_device_registrations_token_idx
  on public.mobile_device_registrations (device_token);

create index if not exists mobile_device_registrations_restaurant_idx
  on public.mobile_device_registrations (restaurant_id, platform);

comment on table public.mobile_device_registrations is
  'APNs registration targets for the native Settro Studio mobile app.';
