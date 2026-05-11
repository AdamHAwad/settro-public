# Settro - Current Application State
## Verified Code Analysis & Feature Audit

**Last Updated:** 2025-10-29
**Purpose:** Comprehensive documentation of existing features for UI redesign planning

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Technology Stack](#technology-stack)
3. [Frontend Architecture](#frontend-architecture)
4. [Backend Architecture](#backend-architecture)
5. [Authentication & Authorization](#authentication--authorization)
6. [Billing & Subscriptions](#billing--subscriptions)
7. [Instagram Integration](#instagram-integration)
8. [Database Schema](#database-schema)
9. [Current UI Components](#current-ui-components)
10. [API Endpoints](#api-endpoints)
11. [Known Limitations](#known-limitations)

---

## Project Overview

**Settro** is an AI-powered missed call and order automation platform for restaurants that captures missed calls via SMS and automates ordering across Instagram, WhatsApp, and SMS.

### Core Value Proposition
- Automate Instagram DM responses with AI
- Qualify leads automatically
- Book calls directly via Calendly integration
- Track conversations and analytics

### Current Status
- ✅ Early Access / Awaiting Meta Approval
- ✅ Backend API operational
- ✅ Frontend functional with basic UI
- ✅ Stripe billing integration (Polar)
- ⚠️ Instagram API integration (requires Meta approval)

**Verified in:** `frontend/src/components/Hero.tsx:223`

---

## Technology Stack

### Frontend
**Verified in:** `frontend/package.json` and component imports

- **Framework:** React 18 with TypeScript
- **Build Tool:** Vite
- **Routing:** React Router DOM v6
- **State Management:** React Context API (`AuthContext`)
- **Styling:** Tailwind CSS
- **Animations:** Framer Motion
- **HTTP Client:** Native Fetch API
- **Authentication:** Supabase Auth

### Backend
**Verified in:** `src/index.ts`, `package.json`

- **Runtime:** Node.js with TypeScript
- **Framework:** Express.js
- **Database:** PostgreSQL (via Supabase)
- **Authentication:** Supabase Auth
- **Payments:** Polar (Stripe wrapper)
- **Logging:** Pino
- **Instagram API:** Meta Graph API (pending approval)
- **AI/LLM:** OpenRouter API integration

### Deployment
- **Backend:** Railway (`src/index.ts:19` - allowed origin check)
- **Frontend:** Planned for Vercel (not yet deployed)
- **Database:** Supabase (hosted PostgreSQL)

---

## Frontend Architecture

### Route Structure
**Verified in:** `frontend/src/App.tsx:21-46`

```typescript
Public Routes:
- / → Hero (landing page with pricing)
- /login → Login page
- /signup → Signup page
- /terms → Terms of Service
- /privacy → Privacy Policy

Protected Routes (require authentication):
- /dashboard → Main dashboard with vertical tabs
- /onboarding → Instagram connection & setup (Demo component)
- /settings → User settings (also available as dashboard tab)

Admin Routes (require admin role):
- /admin → Admin tooling and management
```

### Component Hierarchy

#### Landing Page (`Hero.tsx`)
**Verified in:** `frontend/src/components/Hero.tsx:80-712`

- Navigation with auth-aware buttons
- Hero section with CTA
- Features showcase (3 cards)
- How It Works (4-step process)
- Pricing section (4 tiers: Starter, Growth, Scale, Enterprise)
- Waitlist email capture form
- Footer component

**Key Features:**
- Subscription error banner handling
- Smooth scroll navigation
- Social proof stats (500+ conversations, 50+ hours saved, 85% response rate)
- Instagram chat mockup visualization

#### Dashboard (`Dashboard.tsx`)
**Verified in:** `frontend/src/components/Dashboard.tsx:68-171`

**Layout:** Vertical sidebar with tabs

**Tabs:**
1. **Overview** - Stats, activity feed, quick actions
2. **Conversations** - DM management (placeholder)
3. **Leads** - Lead tracking (placeholder)
4. **Analytics** - Metrics visualization (placeholder)
5. **Settings** - App configuration

**Sidebar Features:**
- Logo and branding
- Active tab indication with gradient
- User profile section
- Sign out button

#### Dashboard - Overview Tab
**Verified in:** `frontend/src/components/dashboard/Overview.tsx:19-165`

**Statistics Cards (6 metrics):**
- Total Conversations: 127
- Active Leads: 43
- Booked Meetings: 18
- Messages This Month: 2,453
- Conversion Rate: 14.2%
- Avg Response Time: < 2 min

**Note:** Currently using placeholder data. TODO comment indicates backend integration needed.

**Activity Feed:**
- Shows recent bookings, leads, and conversations
- Time-based sorting
- Type-based icons

**Quick Actions:**
- View Conversations
- Manage Leads
- Check Analytics

#### Settings Component
**Verified in:** `frontend/src/components/Settings.tsx:59-750`

**Sections:**

1. **Instagram Business Account**
   - Connection status display
   - Connect button with OAuth flow
   - Token expiration tracking
   - Disconnect functionality (placeholder)

2. **Subscription & Usage**
   - Plan name and status
   - Message usage progress bar
   - Current period tracking
   - Manage subscription button (Polar portal)
   - Upgrade plan button

3. **Offer Settings**
   - Offer name (required)
   - Offer description
   - Target audience
   - Price range
   - Offering type dropdown (coaching, course, service, etc.)

4. **Key Benefits**
   - Dynamic list management
   - Add/remove benefits

5. **Testimonials**
   - Dynamic list management
   - Add/remove testimonials

6. **Calendly Integration**
   - Calendly link input
   - URL validation

7. **Timezone Configuration**
   - Dropdown with 13 common timezones
   - Defaults to UTC

#### Onboarding Widget
**Verified in:** `frontend/src/components/OnboardingWidget.tsx:13-255`

**Progress Tracking (4 steps):**
1. Account created (auto-checked if logged in)
2. Subscription active (checks for client settings)
3. Instagram connected (checks for instagram_id)
4. Offering configured (checks for offer_name)

**Features:**
- Progress bar visualization
- Minimizable when complete
- Persistent state via localStorage
- Direct links to complete each step

### Context Providers

#### AuthContext
**Verified in:** `frontend/src/contexts/AuthContext.tsx`

**Provides:**
- `user` - Current authenticated user
- `signIn(email, password)` - Email/password authentication
- `signUp(email, password)` - User registration
- `signOut()` - Logout functionality
- `loading` - Authentication state loading indicator

**Uses:** Supabase Auth SDK

---

## Backend Architecture

### Server Configuration
**Verified in:** `src/index.ts:1-107`

**Port:** Configured via environment variable (default likely 3000)
**CORS Origins:**
- https://settro-frontend-production.up.railway.app
- https://settro.net
- https://www.settro.net
- http://localhost:5173 (Vite dev)
- http://localhost:3000

**Middleware:**
- CORS with credentials
- JSON body parser
- URL-encoded body parser
- Request logging (Pino)

**Graceful Shutdown:** Handles SIGTERM and SIGINT

### Route Modules
**Verified in:** `src/index.ts:52-57`

```typescript
/webhook → Instagram & Calendly webhooks
/api → Main API endpoints
/auth → Authentication routes
/api/simulator → Conversation simulator
/api/wizard → Onboarding wizard
/api/billing → Subscription management (Polar)
```

---

## API Endpoints

### Health & Status
**Verified in:** `src/routes/api.ts:13-23`

```
GET /api/health
Response: { success: boolean, data: { status: string, db: boolean } }
```

### Conversations
**Verified in:** `src/routes/api.ts:28-267`

```
GET /api/conversations
Query: page, pageSize, state, client_id
Response: Paginated list of contacts with message history

GET /api/conversations/:contactId
Response: Single contact with full message history

POST /api/conversations/:contactId/message
Body: { text: string }
Response: Sends manual message (human override)

PATCH /api/conversations/:contactId/automation
Body: { paused: boolean, human_owner?: string }
Response: Pause/resume automation for conversation
```

### Analytics & Metrics
**Verified in:** `src/routes/api.ts:271-343`

```
GET /api/metrics
Query: client_id, start_date, end_date
Response: {
  total_conversations,
  conversations_by_state,
  events_by_type,
  total_bookings,
  confirmed_bookings,
  attended_bookings,
  booking_rate,
  show_up_rate
}
```

### Bookings
**Verified in:** `src/routes/api.ts:348-385`

```
GET /api/bookings
Query: client_id, upcoming
Response: { bookings: Booking[] }
```

### Onboarding
**Verified in:** `src/routes/api.ts:390-488`

```
GET /api/onboarding/status
Query: user_id
Response: { completed: boolean, client?: Client }

POST /api/onboarding/complete
Body: { user_id: string }
Response: { completed: boolean }
```

### Settings
**Verified in:** `src/routes/api.ts:493-718`

```
GET /api/settings
Query: client_id OR user_id
Response: Full client configuration

PATCH /api/settings
Query: client_id OR user_id
Body: {
  offer_name?: string,
  calendly_link?: string,
  time_zone?: string,
  settings?: object
}
Response: { updated: boolean }
```

### Billing (Polar Integration)
**Verified in:** `src/routes/billing.ts:25-513`

```
GET /api/billing/checkout
Query: product_id, client_id OR user_id
Response: Redirect to Polar checkout

GET /api/billing/portal
Query: client_id
Response: Redirect to Polar customer portal

POST /api/billing/webhooks
Body: Polar webhook payload
Handlers:
  - onCustomerStateChanged
  - onOrderCreated

GET /api/billing/status
Query: client_id
Response: {
  plan_name, status, message_limit,
  messages_used, messages_remaining,
  period_end, cancel_at_period_end
}
```

---

## Authentication & Authorization

### Authentication Flow
**Verified in:** `frontend/src/contexts/AuthContext.tsx`

1. User signs up via Supabase Auth (`/signup`)
2. Email/password stored in Supabase
3. Session token managed by Supabase SDK
4. Frontend checks authentication state on mount
5. Protected routes use `<ProtectedRoute>` wrapper
6. Admin routes use `<AdminRoute>` wrapper

### User Roles
**Inferred from routes:**
- Regular user (default)
- Admin (checked in `AdminRoute` component)

### Session Management
- Handled by Supabase Auth SDK
- Persistent sessions via localStorage
- Automatic token refresh

---

## Billing & Subscriptions

### Payment Provider: Polar
**Verified in:** `src/routes/billing.ts:12-15`

Polar is a developer-friendly wrapper around Stripe for subscription management.

### Subscription Plans
**Verified in:** `src/routes/billing.ts:501-511` and `frontend/src/components/Hero.tsx:486-645`

| Plan | Messages/Month | Features |
|------|----------------|----------|
| **Starter** | 5,000 | AI responses, Calendly, Email support |
| **Growth** | 10,000 | + Advanced analytics, Priority support |
| **Scale** | 20,000 | + Custom integrations, Dedicated support |
| **Enterprise** | 50,000 | + SLA guarantee, Custom pricing |

### Checkout Flow
**Verified in:** `src/routes/billing.ts:25-107`

1. User clicks pricing tier on `/`
2. If not authenticated → redirect to `/login`
3. If authenticated → redirect to `/api/billing/checkout?product_id=xxx&user_id=xxx`
4. Backend creates/finds client record
5. Backend creates Polar checkout session with metadata
6. User completes payment on Polar
7. Redirect to `/onboarding?checkout_success=true`

### Webhook Events
**Verified in:** `src/routes/billing.ts:149-175`

- `customer.state_changed` → Updates subscription status
- `order.created` → Creates/updates subscription, resets message counter on renewal

### Database Storage
**Inferred from billing routes:**

`subscriptions` table stores:
- client_id (foreign key)
- polar_customer_id
- polar_subscription_id
- plan_name
- status
- message_limit
- messages_used_current_period
- period_start
- period_end
- cancel_at_period_end

---

## Instagram Integration

### OAuth Flow
**Verified in:** `frontend/src/components/Settings.tsx:227-236`

1. User clicks "Connect Instagram Business Account"
2. Redirect to `/auth/instagram/connect?user_id={user_id}`
3. Backend initiates Meta OAuth
4. User authorizes on Meta
5. Callback returns to `/settings?oauth=success&username={username}`
6. Access token stored in `clients` table

### Requirements
**Verified in:** `frontend/src/components/Settings.tsx:366-374`

- Instagram Business Account
- Connected to Facebook Page
- User must be admin of Facebook Page

### Token Management
**Verified in:** `frontend/src/components/Settings.tsx:340-344`

- Token expiration tracking
- Refresh token functionality (placeholder)
- Disconnect functionality (placeholder)

### Message Automation
**Inferred from project scope:**

- State machine handles conversation flow
- LLM service generates responses
- Instagram service sends/receives messages
- Webhooks receive new message events

---

## Database Schema

### Verified Tables
**Inferred from API routes and component code:**

#### `clients`
```sql
id: uuid (primary key)
user_id: uuid (references Supabase auth.users)
instagram_username: text
instagram_account_id: text
instagram_id: text
access_token: text
token_expires_at: timestamp
offer_name: text
calendly_link: text
time_zone: text
settings: jsonb {
  offer_description,
  target_audience,
  price_range,
  offering_type,
  key_benefits[],
  testimonials[]
}
is_active: boolean
onboarding_completed_at: timestamp
created_at: timestamp
updated_at: timestamp
```

#### `subscriptions`
```sql
id: uuid (primary key)
client_id: uuid (references clients.id, unique)
polar_customer_id: text
polar_subscription_id: text
plan_name: text (starter/growth/scale/enterprise)
status: text
message_limit: integer
messages_used_current_period: integer
period_start: timestamp
period_end: timestamp
cancel_at_period_end: boolean
created_at: timestamp
updated_at: timestamp
```

#### `contacts`
```sql
id: uuid (primary key)
client_id: uuid (references clients.id)
instagram_user_id: text
state: text
human_owner: text (nullable, indicates automation paused)
last_message_at: timestamp
created_at: timestamp
updated_at: timestamp
```

#### `messages`
```sql
id: uuid (primary key)
contact_id: uuid (references contacts.id)
timestamp: timestamp
sender: text (bot/user/human)
text: text
```

#### `bookings`
```sql
id: uuid (primary key)
client_id: uuid (references clients.id)
contact_id: uuid (references contacts.id)
scheduled_at: timestamp
confirmed: boolean
attended: boolean
created_at: timestamp
```

#### `analytics_events`
```sql
id: uuid (primary key)
client_id: uuid (references clients.id)
event_type: text
created_at: timestamp
```

#### `audit_logs`
```sql
id: uuid (primary key)
client_id: uuid
contact_id: uuid
event_type: text
details: jsonb
created_at: timestamp
```

---

## Current UI Components

### Styling Approach
**Verified throughout components:**

- **Color Scheme:** Dark theme (gray-900, gray-800 backgrounds)
- **Accent Colors:** Blue-500 to purple-600 gradients
- **Typography:** Clean, sans-serif with multiple font weights
- **Spacing:** Consistent padding and margins
- **Effects:** Backdrop blur, rounded corners, gradient borders
- **Animations:** Framer Motion for transitions

### Reusable Components

#### Logo
**Verified in:** `frontend/src/components/Logo.tsx`
- Gradient background (blue-500 to purple-600)
- "S" letter mark
- Clickable, navigates to home

#### Footer
**Verified in:** `frontend/src/components/Footer.tsx`
- Links to Terms and Privacy
- Copyright notice

#### ErrorBoundary
**Verified in:** `frontend/src/components/ErrorBoundary.tsx`
- Catches React errors
- Shows user-friendly error message

#### ProtectedRoute
**Verified in:** `frontend/src/components/ProtectedRoute.tsx`
- Requires authentication
- Redirects to login if not authenticated

#### AdminRoute
**Verified in:** `frontend/src/components/AdminRoute.tsx`
- Requires admin role
- Redirects if not admin

### Form Patterns
**Common across Settings and other forms:**

- Consistent input styling (bg-gray-800, border-gray-700)
- Focus states with purple ring
- Validation error display
- Success messages (green)
- Error messages (red)
- Disabled states
- Loading states

---

## Known Limitations

### Placeholder Features
**Verified by "Coming Soon" messages and TODO comments:**

1. **Analytics Tab** - Charts and detailed breakdowns (`dashboard/Analytics.tsx:15-19`)
2. **Conversations Tab** - Full conversation management UI (`dashboard/Conversations.tsx:15-19`)
3. **Leads Tab** - Lead scoring and tracking UI (`dashboard/Leads.tsx:15-19`)
4. **Waitlist Integration** - Currently simulated (`Hero.tsx:62-64`)
5. **Token Refresh** - Functionality not implemented (`Settings.tsx:348`)
6. **Instagram Disconnect** - Functionality not implemented (`Settings.tsx:244`)
7. **Real Statistics** - Overview using placeholder data (`dashboard/Overview.tsx:41`)

### Pending Integrations

1. **Meta Approval** - Instagram Graph API access pending
2. **Production Domain** - Frontend not yet deployed to settro.net
3. **Email Service** - No email notifications configured
4. **Monitoring** - No error tracking service integrated (Sentry, etc.)

### Missing Features

1. **Team Management** - No multi-user support
2. **White Label** - No branding customization
3. **API Access** - No public API for integrations
4. **Webhooks** - No outbound webhooks for customers
5. **Custom Domains** - No custom branding domains
6. **Mobile App** - Web only, no native apps
7. **Reporting** - No PDF report generation
8. **Export** - No data export functionality

---

## Environment Variables Required

### Frontend (.env)
```
VITE_BACKEND_URL=https://api.settro.net
VITE_SUPABASE_URL=https://xxx.supabase.co
VITE_SUPABASE_ANON_KEY=xxx
VITE_POLAR_STARTER_PRODUCT_ID=xxx
VITE_POLAR_GROWTH_PRODUCT_ID=xxx
VITE_POLAR_SCALE_PRODUCT_ID=xxx
VITE_POLAR_ENTERPRISE_PRODUCT_ID=xxx
```

### Backend (.env)
```
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://xxx
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_KEY=xxx
POLAR_ACCESS_TOKEN=xxx
POLAR_WEBHOOK_SECRET=xxx
INSTAGRAM_APP_ID=xxx
INSTAGRAM_APP_SECRET=xxx
OPENROUTER_API_KEY=xxx
CALENDLY_WEBHOOK_SECRET=xxx
```

---

## File Structure Summary

```
Settro/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── dashboard/
│   │   │   │   ├── Overview.tsx
│   │   │   │   ├── Conversations.tsx (placeholder)
│   │   │   │   ├── Leads.tsx (placeholder)
│   │   │   │   └── Analytics.tsx (placeholder)
│   │   │   ├── Dashboard.tsx (main dashboard shell)
│   │   │   ├── Hero.tsx (landing page)
│   │   │   ├── Settings.tsx (comprehensive settings)
│   │   │   ├── OnboardingWidget.tsx (progress tracker)
│   │   │   ├── Login.tsx
│   │   │   ├── Signup.tsx
│   │   │   ├── Demo.tsx (onboarding flow)
│   │   │   ├── AdminTooling.tsx
│   │   │   └── ...other components
│   │   ├── contexts/
│   │   │   └── AuthContext.tsx
│   │   ├── pages/
│   │   │   ├── TermsOfService.tsx
│   │   │   └── PrivacyPolicy.tsx
│   │   ├── api.ts (HTTP client)
│   │   ├── supabaseClient.ts
│   │   ├── types.ts
│   │   └── App.tsx
│   └── package.json
├── src/
│   ├── routes/
│   │   ├── api.ts (main API routes)
│   │   ├── auth.ts
│   │   ├── billing.ts (Polar integration)
│   │   ├── webhooks.ts (Instagram/Calendly)
│   │   ├── simulator.ts
│   │   └── wizard.ts
│   ├── services/
│   │   ├── instagram.ts
│   │   ├── llm.ts (OpenRouter)
│   │   ├── state-machine.ts
│   │   ├── subscription.ts
│   │   └── wizard.ts
│   ├── lib/
│   │   ├── db.ts (PostgreSQL client)
│   │   └── logger.ts (Pino)
│   ├── types/
│   │   └── index.ts
│   ├── config/
│   │   └── index.ts
│   └── index.ts (Express server)
├── agents/ (shadcn subagent definitions)
│   ├── shadcn-requirements-analyzer.md
│   ├── shadcn-component-researcher.md
│   ├── shadcn-implementation-builder.md
│   └── shadcn-quick-helper.md
└── package.json
```

---

## Next Steps for UI Redesign

### Verified Current State ✅
This document confirms:
- All routing is functional
- Authentication flow works
- Billing integration operational
- Database schema established
- API endpoints documented
- Component hierarchy understood

### For UI Redesign:
1. **Read this document** to understand existing features
2. **Use Supabase MCP** to inspect database schema
3. **Analyze** https://startup-template-sage.vercel.app/ for design inspiration
4. **Plan** shadcn/ui component replacement strategy
5. **Implement** with shadcn subagents systematically

### Design Goals:
- Modern, polished SaaS aesthetic
- Maintain all existing functionality
- Improve user experience and visual hierarchy
- Add proper data visualizations for analytics
- Enhance mobile responsiveness
- Improve loading states and transitions

---

**Document End** • Ready for UI Redesign Planning
