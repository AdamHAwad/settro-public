# Settro User Panel Review

**Review Date:** January 21, 2026
**URL:** https://app.settro.net/login
**Reviewer:** Automated Browser Testing

## Overview

The Settro User Panel is the restaurant owner/manager dashboard for managing their Settro account, viewing analytics, monitoring conversations, and configuring settings. This is the customer-facing portal where restaurant owners interact with the Settro platform.

---

## Navigation Structure

The user panel has a simple, streamlined navigation in the sidebar:

1. **Overview** - Dashboard with performance analytics
2. **Conversations** - View and manage customer conversations
3. **Settings** - Restaurant configuration (5 tabs: Profile, Phone, Ordering, Notifications, Billing)

---

## Section Details

### 1. Overview (Dashboard)

**URL:** `/dashboard`

**Purpose:** Provides restaurant owners with key performance metrics and analytics for their missed call recovery system.

**Features:**

- **Time Period Filter:** Toggle buttons for different time ranges
  - 1D (Last 24 Hours)
  - 7D (Last 7 Days)
  - 1M (Last Month)
  - 1Y (Last Year)
  - All (All Time)

- **Key Performance Metrics (Cards):**
  - **Missed Calls** - Total missed calls captured by Settro
  - **Orders Saved** - Orders recovered through SMS conversations
  - **Revenue Saved** - Dollar value of recovered orders
  - **Response Rate** - Percentage of customers who responded

- **Analytics Charts:**
  - **Orders Over Time** - Line chart showing order volume by date
  - **Revenue Over Time** - Line chart showing revenue by date
  - **Conversion Funnel** - Shows customer journey from missed call to order
  - **Orders by Day of Week** - Distribution of orders across weekdays
  - **Orders by Hour** - Distribution of orders across hours
  - **Response Time Distribution** - How quickly customers respond

- **Recent Activity:** List of recent events and interactions

**Observations:**
- Clean, dark-themed UI with card-based layout
- Charts use Recharts library with good visual design
- Time filter buttons work correctly and update the header text
- Empty state messages are clear ("No conversion data available for this time period")
- Chart axes dynamically adjust based on time period selected
- Good use of color coding (orange for missed calls, green for orders saved, purple for revenue)

**Screenshot:** `user-panel-dashboard.png`

---

### 2. Conversations

**URL:** `/conversations`

**Purpose:** Allows restaurant owners to view and monitor customer SMS conversations.

**Features:**

- **Search Box:** Filter conversations by phone number or customer name

- **Status Filter Dropdown:**
  - All Status
  - Active
  - Completed

- **Conversation List:** Shows list of customer conversations (currently empty)

**Observations:**
- Simple, clean interface
- Clear empty state: "No conversations found"
- Search and filter functionality appears to work
- Would benefit from showing conversation details when selected (likely two-panel layout like admin)

**Screenshot:** `user-panel-conversations.png`

---

### 3. Settings

**URL:** `/settings`

**Purpose:** Central hub for all restaurant configuration options.

**Features:** Five tabbed sections accessible via sidebar navigation within settings.

---

#### 3.1 Profile Tab

**Purpose:** Configure basic restaurant information and business hours.

**Features:**

- **Restaurant Name:** Editable text field

- **Timezone:** Dropdown selector with options:
  - Eastern Time (ET)
  - Central Time (CT)
  - Mountain Time (MT)
  - Pacific Time (PT)
  - Alaska Time (AKT)
  - Hawaii Time (HT)

- **Business Hours:** For each day of the week (Monday-Sunday):
  - Open/Closed checkbox
  - Opening time input (with time picker)
  - Closing time input (with time picker)

- **Save Changes Button:** Saves all profile settings

**Observations:**
- Well-organized form layout
- Time inputs show AM/PM format with clock icons
- All days are currently set to "Open" with consistent hours
- Sunday has different hours (closes earlier at 7:00 PM vs 8:00 PM)
- Save button is prominently placed and styled consistently

**Screenshot:** `user-panel-settings-profile.png`

---

#### 3.2 Phone Tab

**Purpose:** Manage phone number configuration for the SMS system.

**Features:**

- **Your Settro Number:**
  - Read-only field displaying the Twilio number assigned to the restaurant
  - "Active" status badge in green
  - Help text: "This is the number customers see when they receive SMS messages from Settro."

- **Forward Number:**
  - Editable field for the restaurant's actual phone number
  - Help text: "Calls to your Settro number will be forwarded here when answered."

- **Save Changes Button**

**Observations:**
- Settro number is correctly disabled (users shouldn't change it)
- Clear visual indication of active status
- Good help text explaining the purpose of each field
- Phone numbers display in E.164 format (+15855774761)

**Screenshot:** `user-panel-settings-phone.png`

---

#### 3.3 Ordering Tab

**Purpose:** Configure the online ordering integration.

**Features:**

- **Toast Ordering URL (Toast only):**
  - Editable text field for the restaurant's Toast Tab online ordering link
  - Placeholder text: "https://order.toasttab.com/online/yourrestaurant"
  - Help text: "Your Toast Tab online ordering link (e.g., order.toasttab.com/online/...)"
- **Square Connection (Square only):**
  - Shows Square connection status (Location ID, Merchant ID)
  - "Reconnect Square" action (OAuth)
  - Menu can be synced directly from Square (no Toast URL required)

- **Save Changes Button**

**Observations:**
- Clear provider-specific configuration (Toast URL vs Square connection details)
- Supports Toast (browser automation) and Square (direct API integration)
- URL validation would be helpful to ensure valid Toast Tab URLs

**Screenshot:** `user-panel-settings-ordering.png`

---

#### 3.4 Notifications Tab

**Purpose:** Configure staff notification preferences.

**Status:** **COMING SOON**

**Features:**
- Bell icon with "Coming Soon" heading
- Description: "Staff notification settings will be available in a future update. You'll be able to configure SMS and email alerts for new orders, escalations, and daily summaries."

**Observations:**
- Placeholder page is well-designed
- Clear communication about upcoming features
- Expected features (SMS alerts, email alerts, escalations, daily summaries) are documented

**Screenshot:** `user-panel-settings-notifications.png`

---

#### 3.5 Billing Tab

**Purpose:** View subscription status and manage billing.

**Features:**

- **Current Plan Display:**
  - Plan name: "Settro Pro"
  - Price: "$99/month"
  - Description: "Unlimited conversations"
  - Status badge: "Active" (green)

- **Manage Billing Button:** Links to external billing portal (likely Stripe)

- **What's included:** Feature list with checkmarks:
  - Unlimited missed call recovery
  - Automated SMS conversations
  - Real-time dashboard analytics
  - Customer contact management
  - Priority support

**Observations:**
- Clean presentation of subscription information
- Clear visibility into included features
- Stripe integration for billing management
- No downgrade/cancel options visible (handled through Stripe portal)

**Screenshot:** `user-panel-settings-billing.png`

---

## User Experience Assessment

### Strengths

1. **Clean, Modern Design**
   - Dark theme is easy on the eyes
   - Consistent styling throughout
   - Good use of cards and spacing

2. **Intuitive Navigation**
   - Simple three-section structure is easy to understand
   - Settings tabs are well-organized
   - Active states clearly indicated

3. **Helpful Empty States**
   - Clear messages when no data is available
   - Not confusing for new users

4. **Good Information Hierarchy**
   - Key metrics prominently displayed
   - Secondary information appropriately subordinated

5. **Responsive Feedback**
   - Time filter updates header text immediately
   - Active tab states clearly visible

### Areas for Improvement

1. **Dashboard Onboarding**
   - For new users with no data, consider adding a "getting started" guide
   - Could show expected metrics or sample data to demonstrate value

2. **Conversations Empty State**
   - Could include information about how conversations work
   - Link to documentation or setup guide

3. **Settings Validation**
   - Toast Tab URL could validate format
   - Phone number could validate E.164 format
   - Business hours could validate closing after opening time

4. **Notifications Placeholder**
   - Consider allowing users to sign up for notifications when the feature launches

5. **Profile Completeness**
   - No visible indication of profile completeness
   - Missing fields: address, logo, contact email

---

## Issues Found

### No Critical Issues

The user panel is fully functional with no broken pages or errors.

### Minor Issues/Observations

1. **Limited Ordering Integration**
   - **Location:** Settings > Ordering
   - **Severity:** Low
   - **Description:** Only Toast Tab is supported; no option for other POS systems
   - **Recommendation:** Consider adding support for Square, Clover, etc.

2. **No Profile Photo/Logo Upload**
   - **Location:** Settings > Profile
   - **Severity:** Low
   - **Description:** Users cannot upload a restaurant logo
   - **Recommendation:** Add logo upload functionality for branding

3. **Business Hours UX**
   - **Location:** Settings > Profile
   - **Severity:** Low
   - **Description:** Time inputs use 24-hour format internally but display 12-hour
   - **Recommendation:** Ensure consistent time format throughout

4. **No Data Export**
   - **Location:** Overview Dashboard
   - **Severity:** Low
   - **Description:** No option to export analytics data
   - **Recommendation:** Add CSV/PDF export for reports

---

## Screenshots

The following screenshots were captured during this review and are located in `screenshots/user-panel/`:

1. `01-dashboard-overview.png` - Overview dashboard with analytics (All Time view)
2. `02-dashboard-1d-filter.png` - Dashboard with 1D (Last 24 Hours) filter applied
3. `03-dashboard-bottom.png` - Dashboard bottom section (Orders by Hour, Response Time, Recent Activity)
4. `04-conversations-empty.png` - Conversations list view (empty state)
5. `05-conversations-filter-dropdown.png` - Conversations with status filter dropdown
6. `06-settings-profile.png` - Profile settings tab with business hours
7. `07-settings-phone.png` - Phone configuration tab
8. `08-settings-ordering.png` - Ordering settings tab (Toast Tab URL)
9. `09-settings-notifications.png` - Notifications tab (Coming Soon)
10. `10-settings-billing.png` - Billing and subscription tab

---

## Summary

The Settro User Panel is a well-designed, user-friendly dashboard that provides restaurant owners with clear visibility into their missed call recovery performance. The interface is clean, modern, and easy to navigate.

**Strengths:**
- Clean, dark-themed modern UI
- Simple, intuitive three-section navigation
- Comprehensive analytics dashboard with multiple visualizations
- Well-organized settings with logical tab groupings
- Clear subscription and billing information

**Areas for Improvement:**
- Add onboarding guidance for new users
- Expand POS integrations beyond Toast Tab
- Add profile completeness indicators
- Implement data export functionality
- Complete the Notifications feature

**Overall Rating:** The user panel provides a solid experience for restaurant owners to monitor and manage their Settro integration. The design is professional and the functionality covers the essential use cases well.
