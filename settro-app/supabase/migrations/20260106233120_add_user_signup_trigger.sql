-- Function to create restaurant and link when user signs up
CREATE OR REPLACE FUNCTION handle_new_user() 
RETURNS TRIGGER AS $$
DECLARE
  new_restaurant_id UUID;
  restaurant_name TEXT;
BEGIN
  -- Get restaurant name from user metadata, default to email prefix
  restaurant_name := COALESCE(
    NEW.raw_user_meta_data->>'restaurant_name',
    split_part(NEW.email, '@', 1) || '''s Restaurant'
  );
  
  -- Create the restaurant
  INSERT INTO public.restaurants (name, timezone)
  VALUES (restaurant_name, 'America/New_York')
  RETURNING id INTO new_restaurant_id;
  
  -- Link user to restaurant
  INSERT INTO public.user_restaurants (user_id, restaurant_id, role)
  VALUES (NEW.id, new_restaurant_id, 'owner');
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create trigger on auth.users
CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Grant necessary permissions
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT INSERT ON public.restaurants TO supabase_auth_admin;
GRANT INSERT ON public.user_restaurants TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION handle_new_user() TO supabase_auth_admin;;
