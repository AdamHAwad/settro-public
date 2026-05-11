
-- Fix the UPDATE policy to include WITH CHECK clause (needed for upsert operations)
DROP POLICY IF EXISTS "Users can update own restaurant menu availability" ON menu_item_availability;

CREATE POLICY "Users can update own restaurant menu availability" ON menu_item_availability
  FOR UPDATE
  USING (restaurant_id IN (
    SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
  ))
  WITH CHECK (restaurant_id IN (
    SELECT restaurant_id FROM user_restaurants WHERE user_id = auth.uid()
  ));
;
