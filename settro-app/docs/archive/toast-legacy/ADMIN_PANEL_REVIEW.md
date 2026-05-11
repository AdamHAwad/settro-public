# Settro Admin Panel Review

**Review Date:** January 21, 2026
**URL:** https://app.settro.net/admin
**Reviewer:** Automated Browser Testing

## Overview

The Settro Admin Panel is a comprehensive superadmin dashboard for managing restaurants, users, billing, and system configuration on the Settro platform. The platform appears to be a restaurant order recovery system that integrates SMS messaging, missed call handling, and online ordering.

---

## Navigation Structure

The admin panel has the following main sections in the sidebar:

1. **Overview** - System-wide metrics and monitoring
2. **Restaurants** - Manage all restaurants on the platform
3. **Conversations** - Search and view conversations across all restaurants
4. **Users** - Manage users across all restaurants
5. **Create Account** - Create new restaurant accounts with login credentials
6. **Billing** - Revenue metrics and subscription management
7. **Logs** - System logs (currently broken - 404 error)
8. **Settings** - System configuration and external services

---

## Section Details

### 1. Overview (Admin Dashboard)

**URL:** `/admin`

**Purpose:** Provides a high-level view of system-wide business and operational metrics.

**Features:**
- **Business Metrics:**
  - Monthly Recurring Revenue (MRR)
  - Active Subscriptions count
  - Trial Restaurants count
  - Total Users count

- **System Metrics (24h):**
  - Messages Sent
  - Active Conversations
  - Missed Calls (Month-to-Date)
  - Orders (Month-to-Date)

- **Recent Activity:** Shows recent system events with link to full logs

- **Quick Actions:** Shortcut links to:
  - Manage Restaurants
  - Search Conversations
  - View Users
  - Billing Overview

**Observations:**
- Clean, card-based layout with metrics clearly displayed
- No issues found

---

### 2. Restaurant List View

**URL:** `/admin/restaurants`

**Purpose:** Lists all restaurants registered on the platform with key details.

**Features:**
- Search functionality (by name or phone number)
- Table displaying:
  - Restaurant name and onboarding status
  - Phone number (Twilio number)
  - Status (Active/Inactive)
  - Conversation count
  - Order count
  - Created date
  - Actions (View, Stripe link)

**Observations:**
- Direct link to Stripe customer dashboard per restaurant
- Status badges clearly show onboarding state
- No pagination visible (may need testing with more data)

---

### 3. Individual Restaurant Dashboard

**URL:** `/admin/restaurants/{restaurant_id}`

**Purpose:** Detailed view of a specific restaurant's configuration and activity.

**Features:**
- **Header Section:**
  - Restaurant name and logo
  - Status badges (Active, Onboarded)
  - Quick links to A2P Registration and Stripe

- **Metrics Cards:**
  - Total Conversations
  - Active Conversations
  - Total Orders
  - Total Contacts

- **Restaurant Details:**
  - Twilio Number (assigned phone number)
  - Forward Number (restaurant's actual number)
  - Ordering URL (Toast Tab link)
  - Timezone
  - Average Order Value
  - Fulfillment Modes (Pickup/Delivery toggles)

- **Users Section:** Lists users associated with the restaurant

- **Recent Conversations:** Table showing recent customer interactions

- **Recent Events:** Event log for the restaurant

**Observations:**
- Comprehensive view of restaurant configuration
- Fulfillment mode toggles appear clickable (Pickup/Delivery buttons)
- No edit functionality visible on the main dashboard (editing through A2P form)

---

### 4. A2P Registration Form

**URL:** `/admin/restaurants/{restaurant_id}/a2p`

**Purpose:** Manages all business information required for A2P (Application-to-Person) SMS registration with carriers.

**Features:**

- **Generated Website Section:**
  - View, Edit, Download, Regenerate website options
  - Website URL display
  - Privacy Policy link
  - Generation timestamp

- **Website Images:**
  - Logo Image (editable)
  - Food Photo / Hero Banner (editable)

- **Business Information:**
  - Legal Business Name
  - DBA / Trade Name
  - EIN (Tax ID)
  - Business Type
  - Company Type

- **Authorized Representative:**
  - Name
  - Email
  - Phone
  - Job Title
  - Position

- **Business Address:**
  - Full address display

- **Operations:**
  - Forward Number
  - Website Contact Phone
  - Timezone
  - Ordering URL

- **Hosted Menu:**
  - View Menu link
  - Refresh Menu button
  - Menu Page URL
  - Full URL for SMS

- **Social Media Links:**
  - Facebook, Instagram, Yelp

- **Scraped Brand Data:**
  - Business Name
  - Cuisine Type
  - Brand Voice
  - Price Range
  - Atmosphere
  - Specialties
  - Source Website

- **Twilio Registration IDs:**
  - Customer Profile SID
  - Brand SID
  - Campaign SID
  - Note: These are populated after manual A2P submission

**Observations:**
- Very comprehensive form covering all A2P requirements
- Each section has an "Edit" button for modification
- Auto-scrapes brand data from restaurant websites
- Menu auto-refreshes every 24 hours from Toast
- Privacy policy is auto-generated

---

### 5. Conversations Page

**URL:** `/admin/conversations`

**Purpose:** Global view of all customer conversations across restaurants.

**Features:**
- Search by phone number or name
- State filter dropdown with options:
  - All States
  - IDLE
  - WAITING MISSEDCALL YN
  - WAITING GREETING YN
  - WAITING REORDER YN
  - WAITING PICKUP INTENT
  - WAITING LINK CLICK
  - WAITING NAME
  - WAITING DONE

- Two-panel layout:
  - Left: Conversation list
  - Right: Conversation details (when selected)

**Observations:**
- State machine clearly visible in filter options
- Currently empty (no conversations yet)
- Good for debugging customer interaction flow

---

### 6. Users Page

**URL:** `/admin/users`

**Purpose:** Manage all users across all restaurants.

**Features:**
- User count display
- "Create Account" button
- Search by user ID or restaurant name
- Table displaying:
  - User ID
  - Restaurant (linked)
  - Role (owner, etc.)
  - Join date
  - Actions (View Restaurant)

- Note about Supabase Auth management with link to dashboard

**Observations:**
- User IDs shown as UUIDs (could be more user-friendly)
- Clear link to Supabase for password management

---

### 7. Create Account Page

**URL:** `/admin/create-account`

**Purpose:** Create new restaurant accounts with login credentials.

**Features:**
- Form fields:
  - Restaurant Name (required)
  - Login Email (required)
  - Password (required, min 8 characters)
  - "Generate strong password" button
  - Timezone selector
  - Stripe Customer ID (optional)

- Clear explanation of what happens next:
  1. New user account created
  2. Restaurant linked to account
  3. Client directed to onboarding
  4. Admin can complete onboarding if needed

**Observations:**
- Good UX with password visibility toggle
- Password generator is helpful
- Timezone defaulted to Eastern Time
- Optional Stripe ID for pre-paid customers

---

### 8. Billing Page

**URL:** `/admin/billing`

**Purpose:** Revenue metrics and subscription management.

**Features:**
- Link to Stripe Dashboard
- Metrics cards:
  - Monthly Recurring Revenue
  - Active Subscriptions
  - Active Trials
  - Past Due count

- **Active Subscriptions Section:** Lists subscribed restaurants with price

- **Active Trials Section:** Lists restaurants in trial period

- **All Restaurants Table:**
  - Restaurant name
  - Status
  - Trial End date
  - Stripe connection status
  - Actions (View, Stripe link)

**Observations:**
- Good integration with Stripe
- Clear visibility into subscription states
- Direct links to Stripe customer records

---

### 9. Logs Page

**URL:** `/admin/logs`

**Purpose:** Should display system logs.

**Status:** **BROKEN - Returns 404 Error**

**Issue:** The Logs page returns a "404 - This page could not be found" error.

---

### 10. Settings Page

**URL:** `/admin/settings`

**Purpose:** System configuration and external service links.

**Features:**
- **External Services Links:**
  - Supabase Dashboard (Database, Auth, Storage)
  - Stripe Dashboard (Billing & Payments)
  - Twilio Console (Voice & SMS)
  - Railway Dashboard (Deployments & Logs)

- **Environment Display:**
  - Current environment (production)
  - Supabase connection status
  - Stripe configuration status
  - Admin Auth status

- **Security Information:**
  - Admin sessions expire after 24 hours
  - Admin actions use Supabase service role key (bypasses RLS)
  - Credential rotation recommendation

**Observations:**
- Clean overview of external dependencies
- No editable settings visible (read-only status page)
- Good security reminders

---

## Issues Found

### Critical Issues

1. **Logs Page 404 Error**
   - **Location:** `/admin/logs`
   - **Severity:** High
   - **Description:** The Logs page is linked in the navigation but returns a 404 error
   - **Impact:** Admins cannot view system logs through the UI
   - **Recommendation:** Implement the logs page or remove the navigation link

### Minor Issues/Observations

2. **User IDs as UUIDs**
   - **Location:** Users page and restaurant dashboard
   - **Severity:** Low
   - **Description:** User IDs are displayed as full UUIDs which are hard to read
   - **Recommendation:** Consider showing email addresses or shortened IDs with copy functionality

3. **No Pagination**
   - **Location:** Restaurant and User list pages
   - **Severity:** Low (may become medium with scale)
   - **Description:** No visible pagination controls
   - **Recommendation:** Add pagination for lists exceeding ~20 items

4. **Billing Table Inconsistency**
   - **Location:** `/admin/billing`
   - **Severity:** Low
   - **Description:** "Example Restaurant" shows in the billing table with a View link going to a different restaurant ID than the main restaurants list
   - **Recommendation:** Verify data consistency between views

---

## Screenshots

The following screenshots were captured during this review:

1. `admin_overview.png` - Overview dashboard
2. `admin_restaurants_list.png` - Restaurant list view
3. `admin_restaurant_dashboard.png` - Individual restaurant dashboard
4. `admin_a2p_registration.png` - A2P registration form
5. `admin_conversations.png` - Conversations page
6. `admin_users.png` - Users page
7. `admin_create_account.png` - Create account form
8. `admin_billing.png` - Billing page
9. `admin_settings.png` - Settings page
10. `admin_logs_404.png` - Logs page 404 error

---

## Summary

The Settro Admin Panel is a well-designed, comprehensive administrative interface for managing a restaurant order recovery platform. The UI is clean, functional, and provides good visibility into business metrics, customer conversations, and billing.

**Strengths:**
- Clear navigation structure
- Comprehensive A2P registration workflow
- Good Stripe integration
- Useful conversation state machine visibility
- Clean metric displays

**Areas for Improvement:**
- Fix the 404 error on the Logs page
- Add pagination for scalability
- Consider more user-friendly identifiers
- Verify data consistency across views
