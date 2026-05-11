-- A2P 10DLC Onboarding Fields Migration
-- Purpose: Add all required fields for A2P registration and website generation

-- A2P Business Information
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS legal_business_name VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dba_name VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS ein VARCHAR(20);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS business_type VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS business_industry VARCHAR(50) DEFAULT 'FOOD_AND_BEVERAGE';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS company_type VARCHAR(20) DEFAULT 'private';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS stock_exchange VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS stock_ticker VARCHAR(20);

-- Authorized Representative
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_first_name VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_last_name VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_email VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_phone VARCHAR(20);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_job_title VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_job_position VARCHAR(50);

-- Business Address
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS street_address VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS street_address_2 VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS state VARCHAR(2);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS zip_code VARCHAR(10);

-- Website & Branding (scraped from existing site)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS existing_website_url VARCHAR(500);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS scraped_brand_data JSONB;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS logo_url VARCHAR(500);

-- Social Media URLs (user-provided, override scraped values)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS facebook_url VARCHAR(500);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS instagram_url VARCHAR(500);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS yelp_url VARCHAR(500);

-- Website Contact Phone (displays on website, defaults to rep_phone, can be changed to Twilio number)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS website_contact_phone VARCHAR(20);

-- Custom Domain (if set, replaces app.settro.net/r/slug URLs with custom domain)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_domain VARCHAR(255);

-- Generated Website
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS website_slug VARCHAR(100) UNIQUE;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_website_html TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_privacy_policy TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_terms TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_about TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_contact TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_menu TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS website_generated_at TIMESTAMPTZ;

-- A2P Registration Tracking (for future auto-submission)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS a2p_status VARCHAR(50) DEFAULT 'not_started';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_customer_profile_sid VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_brand_sid VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_campaign_sid VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_messaging_service_sid VARCHAR(50);

-- Onboarding Progress
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS onboarding_step INTEGER DEFAULT 1;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT FALSE;

-- Create index for website slug lookup
CREATE INDEX IF NOT EXISTS idx_restaurants_website_slug ON restaurants(website_slug);

-- Contact Form Submissions Table
CREATE TABLE IF NOT EXISTS contact_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID REFERENCES restaurants(id) ON DELETE CASCADE,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  phone VARCHAR(20),
  email VARCHAR(255),
  sms_consent BOOLEAN DEFAULT FALSE,
  marketing_consent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  ip_address VARCHAR(45),
  user_agent TEXT
);

-- Index for efficient lookups by restaurant
CREATE INDEX IF NOT EXISTS idx_contact_submissions_restaurant ON contact_submissions(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_contact_submissions_created ON contact_submissions(created_at DESC);

-- Add comments for documentation
COMMENT ON COLUMN restaurants.business_type IS 'Corporation, LLC, Partnership, Sole Proprietorship, Non-profit';
COMMENT ON COLUMN restaurants.company_type IS 'private or public';
COMMENT ON COLUMN restaurants.rep_job_position IS 'Owner, CEO, Director, VP, CFO, General Counsel, Other';
COMMENT ON COLUMN restaurants.a2p_status IS 'not_started, data_collected, website_generated, pending_review, submitted, approved, rejected';
COMMENT ON COLUMN restaurants.onboarding_step IS '1: Business Info, 2: Representative, 3: Address, 4: Operations, 5: Website Scrape, 6: Review, 7: Complete';;
