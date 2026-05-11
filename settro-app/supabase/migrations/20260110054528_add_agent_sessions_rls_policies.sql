-- Add INSERT, UPDATE, DELETE policies for agent_sessions table
-- These are needed for the backend to write agent session data

-- Allow INSERT for authenticated users (backend service role) 
-- or for service operations on their restaurant's orders
CREATE POLICY "agent_sessions_insert_policy" ON agent_sessions
FOR INSERT
WITH CHECK (
  -- Allow if order belongs to user's restaurant
  EXISTS (
    SELECT 1 FROM orders o
    JOIN user_restaurants ur ON ur.restaurant_id = o.restaurant_id
    WHERE o.id = agent_sessions.order_id AND ur.user_id = auth.uid()
  )
  -- Or allow service role / anon for backend operations
  OR auth.role() = 'service_role'
  OR auth.role() = 'anon'
);

-- Allow UPDATE for same conditions
CREATE POLICY "agent_sessions_update_policy" ON agent_sessions
FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM orders o
    JOIN user_restaurants ur ON ur.restaurant_id = o.restaurant_id
    WHERE o.id = agent_sessions.order_id AND ur.user_id = auth.uid()
  )
  OR auth.role() = 'service_role'
  OR auth.role() = 'anon'
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM orders o
    JOIN user_restaurants ur ON ur.restaurant_id = o.restaurant_id
    WHERE o.id = agent_sessions.order_id AND ur.user_id = auth.uid()
  )
  OR auth.role() = 'service_role'
  OR auth.role() = 'anon'
);

-- Allow DELETE for same conditions
CREATE POLICY "agent_sessions_delete_policy" ON agent_sessions
FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM orders o
    JOIN user_restaurants ur ON ur.restaurant_id = o.restaurant_id
    WHERE o.id = agent_sessions.order_id AND ur.user_id = auth.uid()
  )
  OR auth.role() = 'service_role'
  OR auth.role() = 'anon'
);;
