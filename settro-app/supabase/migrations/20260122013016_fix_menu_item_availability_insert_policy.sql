-- Drop the existing INSERT policy that has no WITH CHECK clause
DROP POLICY IF EXISTS "Users can insert own restaurant menu availability" ON menu_item_availability;

-- Recreate with proper WITH CHECK clause
CREATE POLICY "Users can insert own restaurant menu availability" ON menu_item_availability
  FOR INSERT
  WITH CHECK (
    restaurant_id IN (
      SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
    )
  );;
