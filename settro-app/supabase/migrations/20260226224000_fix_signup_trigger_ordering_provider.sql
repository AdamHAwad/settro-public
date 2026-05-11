-- Fix signup trigger to always provide ordering_site_type when creating a restaurant.
-- restaurants.ordering_site_type is NOT NULL and has no default, so omitting it causes signup failures.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  new_restaurant_id UUID;
  restaurant_name TEXT;
  ordering_provider TEXT;
BEGIN
  -- Get restaurant name from user metadata, default to email prefix.
  restaurant_name := COALESCE(
    NEW.raw_user_meta_data->>'restaurant_name',
    split_part(NEW.email, '@', 1) || '''s Restaurant'
  );

  -- Only allow integrated providers; default to square for first-time onboarding.
  ordering_provider := CASE lower(COALESCE(NEW.raw_user_meta_data->>'ordering_site_type', ''))
    WHEN 'clover' THEN 'clover'
    ELSE 'square'
  END;

  INSERT INTO public.restaurants (name, timezone, ordering_site_type)
  VALUES (restaurant_name, 'America/New_York', ordering_provider)
  RETURNING id INTO new_restaurant_id;

  INSERT INTO public.user_restaurants (user_id, restaurant_id, role)
  VALUES (NEW.id, new_restaurant_id, 'owner');

  RETURN NEW;
END;
$function$;
