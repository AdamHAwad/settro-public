CREATE TABLE IF NOT EXISTS public.app_users (
  id UUID PRIMARY KEY,
  workos_user_id TEXT UNIQUE,
  legacy_supabase_user_id UUID UNIQUE,
  email TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  first_name TEXT,
  last_name TEXT,
  profile_picture_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS workos_organization_id TEXT UNIQUE;

INSERT INTO public.app_users (
  id,
  legacy_supabase_user_id,
  email,
  email_verified,
  first_name,
  last_name,
  profile_picture_url,
  created_at,
  updated_at
)
SELECT
  au.id,
  au.id,
  au.email,
  au.email_confirmed_at IS NOT NULL,
  NULLIF(BTRIM(COALESCE(au.raw_user_meta_data->>'first_name', '')), ''),
  NULLIF(BTRIM(COALESCE(au.raw_user_meta_data->>'last_name', '')), ''),
  NULLIF(BTRIM(COALESCE(au.raw_user_meta_data->>'avatar_url', '')), ''),
  COALESCE(au.created_at, NOW()),
  COALESCE(au.updated_at, NOW())
FROM auth.users au
ON CONFLICT (id) DO UPDATE
SET
  legacy_supabase_user_id = EXCLUDED.legacy_supabase_user_id,
  email = EXCLUDED.email,
  email_verified = EXCLUDED.email_verified,
  first_name = COALESCE(EXCLUDED.first_name, public.app_users.first_name),
  last_name = COALESCE(EXCLUDED.last_name, public.app_users.last_name),
  profile_picture_url = COALESCE(EXCLUDED.profile_picture_url, public.app_users.profile_picture_url),
  updated_at = NOW();

CREATE OR REPLACE FUNCTION public.touch_app_users_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_app_users_updated_at ON public.app_users;
CREATE TRIGGER touch_app_users_updated_at
  BEFORE UPDATE ON public.app_users
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_app_users_updated_at();

CREATE OR REPLACE FUNCTION public.sync_app_user_from_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.app_users (
    id,
    legacy_supabase_user_id,
    email,
    email_verified,
    first_name,
    last_name,
    profile_picture_url,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.id,
    NEW.email,
    NEW.email_confirmed_at IS NOT NULL,
    NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'first_name', '')), ''),
    NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'last_name', '')), ''),
    NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')), ''),
    COALESCE(NEW.created_at, NOW()),
    COALESCE(NEW.updated_at, NOW())
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    email_verified = EXCLUDED.email_verified,
    first_name = COALESCE(EXCLUDED.first_name, public.app_users.first_name),
    last_name = COALESCE(EXCLUDED.last_name, public.app_users.last_name),
    profile_picture_url = COALESCE(EXCLUDED.profile_picture_url, public.app_users.profile_picture_url),
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_app_user_from_auth_user ON auth.users;
CREATE TRIGGER sync_app_user_from_auth_user
  AFTER INSERT OR UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_app_user_from_auth_user();

CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS UUID
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  workos_claim TEXT;
BEGIN
  workos_claim := NULLIF(auth.jwt() ->> 'settro_user_id', '');

  IF workos_claim IS NOT NULL THEN
    BEGIN
      RETURN workos_claim::UUID;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN auth.uid();
    END;
  END IF;

  RETURN auth.uid();
END;
$$;

ALTER TABLE public.user_restaurants
  DROP CONSTRAINT IF EXISTS user_restaurants_user_id_fkey,
  ADD CONSTRAINT user_restaurants_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;

ALTER TABLE public.sms_campaigns
  DROP CONSTRAINT IF EXISTS sms_campaigns_created_by_fkey,
  ADD CONSTRAINT sms_campaigns_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES public.app_users(id) ON DELETE SET NULL;

ALTER TABLE public.social_video_projects
  DROP CONSTRAINT IF EXISTS social_video_projects_created_by_fkey,
  ADD CONSTRAINT social_video_projects_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES public.app_users(id) ON DELETE CASCADE;

ALTER TABLE public.menu_item_availability
  DROP CONSTRAINT IF EXISTS menu_item_availability_updated_by_fkey,
  ADD CONSTRAINT menu_item_availability_updated_by_fkey
    FOREIGN KEY (updated_by) REFERENCES public.app_users(id) ON DELETE SET NULL;

ALTER TABLE public.restaurant_pos_switches
  DROP CONSTRAINT IF EXISTS restaurant_pos_switches_initiated_by_user_id_fkey,
  ADD CONSTRAINT restaurant_pos_switches_initiated_by_user_id_fkey
    FOREIGN KEY (initiated_by_user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;

DO $$
DECLARE
  policy_record RECORD;
  roles_sql TEXT;
  new_qual TEXT;
  new_with_check TEXT;
  create_sql TEXT;
BEGIN
  FOR policy_record IN
    SELECT
      schemaname,
      tablename,
      policyname,
      permissive,
      roles,
      cmd,
      qual,
      with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        COALESCE(qual, '') LIKE '%auth.uid()%'
        OR COALESCE(with_check, '') LIKE '%auth.uid()%'
      )
  LOOP
    SELECT string_agg(
      CASE
        WHEN role_name = 'public' THEN 'public'
        ELSE quote_ident(role_name)
      END,
      ', '
    )
    INTO roles_sql
    FROM unnest(policy_record.roles) AS role_name;

    new_qual := NULLIF(
      REPLACE(COALESCE(policy_record.qual, ''), 'auth.uid()', 'public.current_app_user_id()'),
      ''
    );
    new_with_check := NULLIF(
      REPLACE(COALESCE(policy_record.with_check, ''), 'auth.uid()', 'public.current_app_user_id()'),
      ''
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );

    create_sql := format(
      'CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename,
      lower(policy_record.permissive),
      lower(policy_record.cmd),
      COALESCE(roles_sql, 'public')
    );

    IF new_qual IS NOT NULL THEN
      create_sql := create_sql || format(' USING (%s)', new_qual);
    END IF;

    IF new_with_check IS NOT NULL THEN
      create_sql := create_sql || format(' WITH CHECK (%s)', new_with_check);
    END IF;

    EXECUTE create_sql;
  END LOOP;
END;
$$;

GRANT SELECT, INSERT, UPDATE ON public.app_users TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_app_user_from_auth_user() TO supabase_auth_admin, service_role;
