alter table public.social_oauth_pending_sessions
  drop constraint if exists social_oauth_pending_sessions_provider_check;

alter table public.social_oauth_pending_sessions
  add constraint social_oauth_pending_sessions_provider_check
  check (provider in ('facebook', 'instagram'));

alter table public.social_oauth_pending_sessions
  alter column encrypted_long_lived_user_token drop not null;

comment on table public.social_oauth_pending_sessions is
  'Short-lived pending OAuth state for native Facebook and Instagram linking flows that cannot rely on browser cookies.';

comment on column public.social_oauth_pending_sessions.encrypted_long_lived_user_token is
  'AES-GCM encrypted long-lived user token used by native social OAuth flows after Meta redirects back to Settro.';
