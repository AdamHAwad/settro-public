-- User-Restaurant relationship table
-- Links Supabase Auth users to restaurants
CREATE TABLE IF NOT EXISTS user_restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'staff')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, restaurant_id)
);

-- Add new columns to restaurants table for billing and onboarding
ALTER TABLE restaurants 
ADD COLUMN IF NOT EXISTS logo_url TEXT,
ADD COLUMN IF NOT EXISTS average_order_value DECIMAL(10,2) DEFAULT 35.00,
ADD COLUMN IF NOT EXISTS subscription_status TEXT DEFAULT 'trial' CHECK (subscription_status IN ('trial', 'active', 'past_due', 'canceled')),
ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '14 days'),
ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT,
ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT,
ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT FALSE;

-- Staff notification contacts
CREATE TABLE IF NOT EXISTS staff_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone_e164 TEXT,
  email TEXT,
  notify_new_order BOOLEAN DEFAULT TRUE,
  notify_escalation BOOLEAN DEFAULT TRUE,
  notify_daily_summary BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Orders table for tracking completed orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id),
  contact_id UUID REFERENCES contacts(id),
  customer_name TEXT,
  status TEXT DEFAULT 'completed' CHECK (status IN ('completed', 'canceled')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Daily stats rollup for fast dashboard queries
CREATE TABLE IF NOT EXISTS daily_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  missed_calls INTEGER DEFAULT 0,
  conversations_started INTEGER DEFAULT 0,
  responses_received INTEGER DEFAULT 0,
  orders_completed INTEGER DEFAULT 0,
  UNIQUE(restaurant_id, date)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_restaurants_user_id ON user_restaurants(user_id);
CREATE INDEX IF NOT EXISTS idx_user_restaurants_restaurant_id ON user_restaurants(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_id ON orders(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_daily_stats_restaurant_date ON daily_stats(restaurant_id, date);
CREATE INDEX IF NOT EXISTS idx_staff_contacts_restaurant_id ON staff_contacts(restaurant_id);

-- RLS Policies
ALTER TABLE user_restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_stats ENABLE ROW LEVEL SECURITY;

-- User can see their own restaurant associations
CREATE POLICY "Users can view own restaurant associations" ON user_restaurants
  FOR SELECT USING (auth.uid() = user_id);

-- User can view restaurants they belong to
CREATE POLICY "Users can view their restaurants" ON restaurants
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants 
      WHERE user_restaurants.restaurant_id = restaurants.id 
      AND user_restaurants.user_id = auth.uid()
    )
  );

-- User can update their restaurants
CREATE POLICY "Users can update their restaurants" ON restaurants
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_restaurants 
      WHERE user_restaurants.restaurant_id = restaurants.id 
      AND user_restaurants.user_id = auth.uid()
      AND user_restaurants.role = 'owner'
    )
  );

-- Staff contacts policies
CREATE POLICY "Users can view staff contacts for their restaurants" ON staff_contacts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants 
      WHERE user_restaurants.restaurant_id = staff_contacts.restaurant_id 
      AND user_restaurants.user_id = auth.uid()
    )
  );

CREATE POLICY "Owners can manage staff contacts" ON staff_contacts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM user_restaurants 
      WHERE user_restaurants.restaurant_id = staff_contacts.restaurant_id 
      AND user_restaurants.user_id = auth.uid()
      AND user_restaurants.role = 'owner'
    )
  );

-- Orders policies
CREATE POLICY "Users can view orders for their restaurants" ON orders
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants 
      WHERE user_restaurants.restaurant_id = orders.restaurant_id 
      AND user_restaurants.user_id = auth.uid()
    )
  );

-- Daily stats policies
CREATE POLICY "Users can view daily stats for their restaurants" ON daily_stats
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_restaurants 
      WHERE user_restaurants.restaurant_id = daily_stats.restaurant_id 
      AND user_restaurants.user_id = auth.uid()
    )
  );

-- Conversations policies (add if not exists)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'conversations' AND policyname = 'Users can view conversations for their restaurants'
  ) THEN
    ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Users can view conversations for their restaurants" ON conversations
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM user_restaurants 
          WHERE user_restaurants.restaurant_id = conversations.restaurant_id 
          AND user_restaurants.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- Contacts policies
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'contacts' AND policyname = 'Users can view contacts for their restaurants'
  ) THEN
    ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Users can view contacts for their restaurants" ON contacts
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM user_restaurants 
          WHERE user_restaurants.restaurant_id = contacts.restaurant_id 
          AND user_restaurants.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- Events policies
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'events' AND policyname = 'Users can view events for their restaurants'
  ) THEN
    ALTER TABLE events ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Users can view events for their restaurants" ON events
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM user_restaurants 
          WHERE user_restaurants.restaurant_id = events.restaurant_id 
          AND user_restaurants.user_id = auth.uid()
        )
      );
  END IF;
END $$;;
