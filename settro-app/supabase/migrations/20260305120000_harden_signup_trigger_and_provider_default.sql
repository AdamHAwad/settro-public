-- Harden signup trigger to prevent auth 500s during user creation.
-- This addresses "Database error saving new user" when restaurants.ordering_site_type is required.

-- Keep a safe provider default at the database layer as a fallback.
ALTER TABLE public.restaurants
  ALTER COLUMN ordering_site_type SET DEFAULT 'square';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  new_restaurant_id UUID;
  restaurant_name TEXT;
  requested_provider TEXT;
  ordering_provider TEXT;
BEGIN
  restaurant_name := COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'restaurant_name'), ''),
    split_part(NEW.email, '@', 1) || '''s Restaurant'
  );

  requested_provider := LOWER(COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'ordering_site_type'), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'ordering_provider'), ''),
    ''
  ));

  ordering_provider := CASE requested_provider
    WHEN 'clover' THEN 'clover'
    WHEN 'square' THEN 'square'
    ELSE 'square'
  END;

  INSERT INTO public.restaurants (name, timezone, ordering_site_type)
  VALUES (restaurant_name, 'America/New_York', ordering_provider)
  RETURNING id INTO new_restaurant_id;

  INSERT INTO public.user_restaurants (user_id, restaurant_id, role)
  VALUES (NEW.id, new_restaurant_id, 'owner');

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'handle_new_user failed for user_id=% email=% error=%', NEW.id, NEW.email, SQLERRM;
    RAISE;
END;
$function$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT INSERT ON public.restaurants TO supabase_auth_admin;
GRANT INSERT ON public.user_restaurants TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO supabase_auth_admin;
