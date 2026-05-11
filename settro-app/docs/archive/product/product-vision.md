# Settro Product Vision

## Overview

Settro is a B2B SaaS platform that helps restaurants recover missed calls and convert them into orders through automated conversations via SMS, Facebook Messenger, and Instagram DMs. Each restaurant client gets their own dashboard to track performance, view conversations, and manage settings.

**Key Value Proposition:** Restaurants can be operational with social media DM ordering within 10 minutes of signup. Phone/SMS ordering requires A2P compliance approval, which can take several days.

---

## Architecture

### Multi-Tenant Structure

```
Settro Platform
├── Admin Portal (you/internal team)
│   ├── Manage all restaurants
│   ├── View platform-wide analytics
│   ├── Onboard new clients
│   └── Billing management
│
└── Client Portals (one per restaurant)
    ├── Restaurant-specific dashboard
    ├── Conversation history
    ├── Settings & configuration
    └── Performance metrics
```

### User Roles

| Role | Access | Description |
|------|--------|-------------|
| **Platform Admin** | Full | Settro team - manages all restaurants, billing, platform settings |
| **Restaurant Owner** | Restaurant-scoped | Primary client contact - full access to their restaurant's data |
| **Restaurant Staff** | Restaurant-scoped | Limited access - view conversations, receive notifications |

---

## Feature Specification

### 1. Client Onboarding Flow

**Goal:** Restaurant owner signs up and is operational within 10 minutes.

#### Step 1: Sign Up
- Email + password registration
- OR OAuth (Google)
- Email verification required

#### Step 2: Restaurant Profile
- Restaurant name
- Timezone (auto-detect, allow override)
- Business hours (visual time picker for each day)
- Online ordering URL (e.g., DoorDash, Square, Clover, custom)

#### Step 3: Phone Setup (Manual for MVP)
- Admin manually provisions Twilio number
- Client receives their assigned Settro number
- Client forwards their existing line to Settro number
- **Future Enhancement:** Auto-provision via Twilio API (document for later)

#### Step 4: Call Forwarding Configuration
- Display instructions for forwarding setup (carrier-specific guides)
- "Test my setup" button - makes test call to verify forwarding works
- Primary forward number input (where calls go when answered)

#### Step 5: Customization
- Average order value (for revenue calculations)
- Custom greeting message (optional override)
- Staff notification preferences (SMS/email alerts for new orders)

#### Step 6: Billing
- Stripe Checkout integration
- **Three-Tier Pricing:**
  - **Minimal ($29/mo):** Social DMs only (Facebook Messenger, Instagram)
  - **Growth ($59/mo):** + Dedicated phone number, SMS ordering, missed call recovery
  - **Scale ($99/mo):** + Bulk SMS campaigns, priority support
- 14-day free trial (no credit card required)
- Money-back guarantee

---

### 2. Client Dashboard

**URL Structure:** `app.settro.com/dashboard` (restaurant-scoped via auth)

#### 2.1 Overview Page (Default Landing)

**Header Stats (Current Month)**
```
┌─────────────────┬─────────────────┬─────────────────┬─────────────────┐
│  Missed Calls   │  Orders Saved   │  Revenue Saved  │  Response Rate  │
│      47         │      31         │    $1,085       │     66%         │
│   ↑ 12% vs last │   ↑ 8% vs last  │   ↑ 8% vs last  │   ↓ 2% vs last  │
└─────────────────┴─────────────────┴─────────────────┴─────────────────┘
```

**Definitions:**
- **Missed Calls**: Total calls that went unanswered (triggered SMS flow)
- **Orders Saved**: Conversations that reached `order_completed` state
- **Revenue Saved**: Orders Saved × Average Order Value
- **Response Rate**: (Conversations with at least one customer reply) / Missed Calls

**Chart: Orders Saved Over Time**
- Line chart showing daily/weekly orders saved
- Toggleable timeframe: 7 days, 30 days, 90 days, 12 months

**Recent Activity Feed**
- Live feed of recent events:
  - "Missed call from (585) 434-5533 - 2 min ago"
  - "Order completed: John D. - 15 min ago"
  - "New conversation started - 1 hour ago"

#### 2.2 Conversations Page

**List View**
```
┌──────────────────────────────────────────────────────────────────────┐
│ [Search by phone/name]                    [Filter: All ▼] [Export]   │
├──────────────────────────────────────────────────────────────────────┤
│ ● Example Person          COMPLETED      Today 3:31 PM      Order #47     │
│   (585) 434-5533     Pickup                                          │
├──────────────────────────────────────────────────────────────────────┤
│ ○ (585) 555-1234     WAITING_NAME   Today 2:15 PM      -             │
│   Unknown            Link clicked                                     │
├──────────────────────────────────────────────────────────────────────┤
│ ○ (585) 555-9876     TIMED_OUT      Yesterday          -             │
│   Unknown            No response                                      │
└──────────────────────────────────────────────────────────────────────┘
```

**Filters:**
- Status: All, Active, Completed, Timed Out
- Date range picker
- Search by phone number or name

**Conversation Detail View (Side Panel or Modal)**
```
┌─────────────────────────────────────────┐
│ Example Person                               │
│ (585) 434-5533                          │
│ Status: COMPLETED                       │
│ Started: Jan 6, 2026 3:28 PM            │
│ Completed: Jan 6, 2026 3:31 PM          │
├─────────────────────────────────────────┤
│ TIMELINE                                │
│                                         │
│ 3:28 PM - Missed call detected          │
│                                         │
│ 3:28 PM - Settro:                       │
│ "Hi! We noticed you called Test         │
│ Restaurant. Would you like to place a   │
│ pickup order? Reply YES or NO."         │
│                                         │
│ 3:30 PM - Customer:                     │
│ "Yes"                                   │
│                                         │
│ 3:30 PM - Settro:                       │
│ "Great! Will this be for pickup?"       │
│                                         │
│ 3:31 PM - Customer:                     │
│ "Sure"                                  │
│                                         │
│ 3:31 PM - Settro:                       │
│ "Perfect! Here's our menu: [link]       │
│ Once you've placed your order, reply    │
│ with your name."                        │
│                                         │
│ 3:31 PM - Link clicked                  │
│                                         │
│ 3:31 PM - Customer:                     │
│ "Example Person"                             │
│                                         │
│ 3:31 PM - Settro:                       │
│ "Thanks Adam! Our team has been         │
│ notified. See you soon!"                │
│                                         │
│ ✓ ORDER COMPLETED                       │
└─────────────────────────────────────────┘
```

#### 2.3 Contacts Page

**List of all contacts who have interacted**
- Name (if provided)
- Phone number
- Total conversations
- Total orders
- Last interaction date
- Opted out status

**Contact Detail**
- All conversations with this contact
- Order history
- Notes (staff can add notes)

#### 2.4 Analytics Page

**Time Period Selector:** Last 7 days | 30 days | 90 days | 12 months | Custom

**Charts:**
1. **Missed Calls vs Orders Saved** (bar chart, side by side)
2. **Conversion Funnel**
   ```
   Missed Calls:        100 (100%)
   Responded:            66 (66%)
   Reached Ordering:     45 (45%)
   Completed Order:      31 (31%)
   ```
3. **Response Time Distribution** (histogram)
   - How quickly customers respond to initial SMS
4. **Orders by Day of Week** (bar chart)
5. **Orders by Hour of Day** (heatmap)
6. **Top Repeat Customers** (table)

#### 2.5 Dashboard Navigation

**Main Navigation Tabs:**
- **Overview** - Dashboard with performance metrics
- **Conversations** - Customer conversation list and details
- **Phone** - Phone settings (Growth/Scale plans only, locked for Minimal)
- **Campaigns** - Bulk SMS campaigns (Scale plan only)
- **Menu** - Menu management and syncing
- **Referrals** - Referral program
- **Settings** - Profile, ordering, billing

#### 2.6 Settings Page

**Tabs:**

**Profile**
- Restaurant name
- Timezone
- Business hours editor

**Ordering**
- POS connection status (Square/Clover)
- Ordering configuration and menu sync

**Notifications** (Coming Soon)
- Staff notification recipients (phone/email)
- Notify on: New order, Escalation needed, Daily summary

**Billing**
- Current plan with upgrade options
- Stripe portal for payment management
- Plan feature comparison

#### 2.7 Phone Page (Separate Tab - Growth+ Only)

**Features:**
- Your Settro Number (assigned via Twilio, read-only)
- Forward Number configuration
- Phone stats: Total Interactions, Missed Calls, Recovered Calls, SMS Conversations
- Locked with upgrade prompt for Minimal plan users

---

### 3. Admin Portal

**URL:** `admin.settro.com`

**Features:**
- List all restaurants with status
- Platform-wide analytics
- Onboard restaurant manually
- Manage Twilio subaccounts
- View all conversations (support)
- Billing overview

---

## Technical Implementation

### Database Schema Additions

```sql
-- Users table (for authentication)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT, -- null if OAuth
  email_verified BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- User-Restaurant relationship
CREATE TABLE user_restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id UUID REFERENCES restaurants(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner', -- owner, staff
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, restaurant_id)
);

-- Restaurant additions
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS
  logo_url TEXT,
  average_order_value DECIMAL(10,2) DEFAULT 35.00,
  subscription_status TEXT DEFAULT 'trial', -- trial, active, past_due, canceled
  subscription_plan TEXT DEFAULT 'starter', -- starter, growth, scale
  trial_ends_at TIMESTAMPTZ,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  onboarding_completed BOOLEAN DEFAULT FALSE;

-- Staff notifications
CREATE TABLE staff_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone_e164 TEXT,
  email TEXT,
  notify_new_order BOOLEAN DEFAULT TRUE,
  notify_escalation BOOLEAN DEFAULT TRUE,
  notify_daily_summary BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Order tracking (denormalized for quick stats)
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID REFERENCES restaurants(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id),
  contact_id UUID REFERENCES contacts(id),
  customer_name TEXT,
  status TEXT DEFAULT 'completed', -- completed, canceled
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Daily stats rollup (for fast dashboard queries)
CREATE TABLE daily_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID REFERENCES restaurants(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  missed_calls INTEGER DEFAULT 0,
  conversations_started INTEGER DEFAULT 0,
  responses_received INTEGER DEFAULT 0,
  orders_completed INTEGER DEFAULT 0,
  UNIQUE(restaurant_id, date)
);
```

### API Endpoints

**Auth**
- `POST /api/auth/register` - Create account
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Current user

**Onboarding**
- `POST /api/onboarding/restaurant` - Create restaurant profile
- `POST /api/onboarding/provision-number` - Provision Twilio number
- `POST /api/onboarding/test-forwarding` - Test call forwarding
- `POST /api/onboarding/complete` - Mark onboarding complete

**Dashboard**
- `GET /api/dashboard/stats` - Overview stats
- `GET /api/dashboard/activity` - Recent activity feed
- `GET /api/dashboard/chart-data` - Chart data

**Conversations**
- `GET /api/conversations` - List conversations (paginated, filterable)
- `GET /api/conversations/:id` - Conversation detail with messages

**Contacts**
- `GET /api/contacts` - List contacts
- `GET /api/contacts/:id` - Contact detail
- `PATCH /api/contacts/:id` - Update contact (add notes)

**Analytics**
- `GET /api/analytics/funnel` - Conversion funnel data
- `GET /api/analytics/trends` - Time-series data
- `GET /api/analytics/breakdown` - Day/hour breakdowns

**Settings**
- `GET /api/settings` - Get restaurant settings
- `PATCH /api/settings` - Update settings
- `POST /api/settings/test-call` - Trigger test call

**Billing**
- `POST /api/billing/checkout` - Create Stripe checkout session
- `POST /api/billing/portal` - Create Stripe billing portal session
- `POST /api/billing/webhook` - Stripe webhook handler

---

## Tech Stack

### Frontend
- **Framework:** Next.js 14 (App Router)
- **Styling:** Tailwind CSS
- **Components:** shadcn/ui
- **Charts:** Recharts
- **State:** React Query (TanStack Query)
- **Auth:** NextAuth.js

### Backend
- **API:** Next.js API routes (or keep Express separate)
- **Database:** PostgreSQL (Supabase)
- **Auth:** Supabase Auth OR NextAuth.js with credentials
- **Payments:** Stripe
- **SMS:** Twilio

### Hosting
- **App:** Vercel (Next.js) or Railway (if keeping Express)
- **Database:** Supabase
- **Domain:** settro.com
  - `app.settro.com` - Client dashboard
  - `admin.settro.com` - Admin portal
  - `api.settro.com` - API (webhooks)

---

## UI/UX Design Principles

### Visual Style (Match Landing Page)
- **Dark theme** - Dark background (#0a0a0f or similar deep black/navy)
- **Clean and professional** - Restaurant owners are busy, minimize clutter
- **Mobile-responsive** - Many owners check on their phones
- **Fast** - Dashboard should load in <2 seconds
- **Color palette (from landing page):**
  - Background: Deep black/navy (#0a0a0f)
  - Primary accent: Purple/violet gradient (#8b5cf6 to #6366f1)
  - Secondary accent: Coral/orange (#f97316) for CTAs
  - Success: Green (#22c55e)
  - Text: White/light gray
  - Cards/surfaces: Slightly lighter dark (#1a1a2e)
- **Typography:** Outfit font (Google Fonts) - clean geometric sans-serif
- **UI Elements:**
  - Rounded corners on cards and buttons
  - Subtle gradients on primary buttons
  - Phone mockup style for conversation previews
  - Pill badges for status indicators

### Key UX Principles
1. **Show value immediately** - Revenue saved prominently displayed
2. **Reduce cognitive load** - Pre-fill defaults, minimize required fields
3. **Progressive disclosure** - Basic info first, advanced settings tucked away
4. **Celebrate wins** - Animation/notification when order is completed
5. **Mobile-first** - Design for phone screens, scale up

---

## MVP Scope (Phase 1)

### Include
- [x] Core SMS conversation flow (DONE)
- [ ] User registration & login (email + password, dark theme)
- [ ] Basic onboarding (manual Twilio setup - admin provisions number)
- [ ] Client dashboard with stats (dark theme, match landing page style)
- [ ] Conversation list & detail view
- [ ] Basic settings page
- [ ] Stripe billing integration ($250/mo single plan)

### Defer to Phase 2
- [ ] Auto Twilio number provisioning (via API)
- [ ] Analytics page with charts
- [ ] Contact management
- [ ] Team/staff invites
- [ ] Admin portal (manage via Supabase for now)
- [ ] Custom message templates
- [ ] Number porting
- [ ] Google OAuth login

---

## File Structure (Proposed)

```
settro/
├── apps/
│   ├── web/                    # Next.js client dashboard
│   │   ├── app/
│   │   │   ├── (auth)/
│   │   │   │   ├── login/
│   │   │   │   └── register/
│   │   │   ├── (dashboard)/
│   │   │   │   ├── page.tsx           # Overview
│   │   │   │   ├── conversations/
│   │   │   │   ├── analytics/
│   │   │   │   └── settings/
│   │   │   ├── onboarding/
│   │   │   └── api/
│   │   └── components/
│   │
│   └── api/                    # Express API (webhooks)
│       └── (current src/ code)
│
├── packages/
│   ├── database/               # Shared DB queries
│   └── shared/                 # Shared types/utils
│
└── infrastructure/
    └── supabase/
        └── migrations/
```

---

## Success Metrics

### For Settro (Platform)
- Monthly Recurring Revenue (MRR)
- Number of active restaurants
- Churn rate
- Average revenue per restaurant

### For Clients (Restaurants)
- Orders saved per month
- Revenue saved per month
- Response rate
- Average time to order completion

---

## Decisions Made

1. **Pricing:** Three-tier system
   - Minimal ($29/mo): Social DMs only
   - Growth ($59/mo): + Phone features (recommended)
   - Scale ($99/mo): + Campaigns, priority support
2. **Onboarding:** Admin provisions Twilio number after A2P approval (can take days)
3. **Quick Start:** Social DM ordering operational within 10 minutes (no A2P required)
4. **Admin Portal:** Full admin panel at /admin with restaurant management, A2P, billing
5. **Branding:** Dark theme (deep black/navy, purple/violet accents, coral CTAs)
6. **AI Model:** Claude 4.5 Haiku for classification, Sonnet 4.5 for orchestration
