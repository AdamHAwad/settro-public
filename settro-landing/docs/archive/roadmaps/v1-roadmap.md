# Settro v1 Roadmap

**Current Status:** Core functionality complete (Instagram DM automation working), Payments fully integrated with enforcement and critical checkout bugs fixed, Onboarding wizard complete, Pre-launch features added (waitlist + auth toggle), 1-2 critical tasks remain before v1 launch

**Last Updated:** 2025-11-02 (Evening - Post Pre-Launch Features)

**Progress:** 5/6 critical tasks complete (83%)

---

## 🔴 Phase 1: Critical Blockers (P0)
*Must complete before ANY user testing. Product is non-functional without these.*

### 1.1 Instagram Send API Integration ✅ COMPLETE
**Priority:** 🔴 CRITICAL | **Complexity:** HIGH | **Completed:** 2025-10-28

**Problem:** Bot cannot send Instagram DMs. Only receives messages via webhooks.

**Tasks:**
- [x] Implement `sendMessage()` in `/src/services/instagram.ts`
  - Use Instagram Graph API `POST /{page-id}/messages`
  - Handle text messages with `message.text` field
  - Add proper error handling for API failures
  - Log all sent messages to database
- [x] Add Instagram API response handling
  - Parse message ID from response
  - Store `instagram_message_id` in messages table
  - Handle rate limit errors (190, 80004)
  - Handle user blocked bot scenarios
- [x] Integrate with state machine
  - Call `sendMessage()` from `/src/services/state-machine.ts` after LLM generates response
  - Update contact state after successful send
  - Handle send failures without breaking conversation state
- [x] Add retry logic with exponential backoff
  - Basic error handling implemented
  - ⚠️ Advanced queue system deferred to Phase 2.1

**Acceptance Criteria:**
- ✅ Bot can send text messages via Instagram Graph API
- ✅ All sent messages logged to database with `instagram_message_id`
- ✅ Rate limit errors handled gracefully
- ⚠️ Advanced retry logic pending (see Phase 2.1)

**Production Status:**
- Deployed to Railway at api.settro.net
- Instagram OAuth working end-to-end
- Webhook processing working (fixed Instagram ID mismatch issue with comprehensive OAuth refactoring)
- DM automation tested and confirmed working
- Multiple Instagram ID types now properly tracked (instagram_id, instagram_account_id, instagram_scoped_user_id)
- Duplicate client prevention working with cascading lookup strategy
- Self-healing mechanism enhanced for automatic ID correction

**Technical Notes:**
- Instagram Graph API endpoint: `https://graph.facebook.com/v18.0/{page-id}/messages`
- Requires `pages_messaging` permission
- Rate limits: 200 requests per hour per user
- Webhook verification required before sending

**Files to Modify:**
- `/src/services/instagram.ts` (add sendMessage method)
- `/src/services/state-machine.ts` (integrate sending)
- `/src/types.ts` (add send response types)

**Dependencies:** None

---

### 1.2 User Settings UI ✅ COMPLETE
**Priority:** 🔴 CRITICAL | **Complexity:** MEDIUM | **Completed:** 2025-10-28

**Problem:** No way to update offer details, Calendly link, or timezone after wizard. Users are stuck with initial config.

**Tasks:**
- [x] Create Settings page component
  - `/frontend/src/components/Settings.tsx` (already existed, fixed integration)
  - Route already added in `/frontend/src/App.tsx`
  - Navigation link exists in header
- [x] Build Settings form
  - Offer name (text input) ✅
  - Offer description (textarea) ✅
  - Target audience (textarea) ✅
  - Price range (text input) ✅
  - Key benefits (dynamic list input) ✅
  - Testimonials (dynamic list input) ✅
  - Calendly link (URL input with validation) ✅
  - Timezone (dropdown select) ✅
  - Offering type (dropdown: Italian, Pizza, Fine Dining, Fast Food, other) ✅
  - Instagram OAuth integration section ✅
- [x] Add Settings API endpoints
  - `GET /api/settings` - Accepts user_id OR client_id parameter
  - `PATCH /api/settings` - Accepts user_id OR client_id parameter
  - Routes implemented in `/src/routes/api.ts`
  - Uses authenticated user's user_id from session
- [x] Add form validation
  - Required field: offer_name ✅
  - URL validation for Calendly link ✅
  - Timezone dropdown with valid IANA zones ✅
- [x] Add save confirmation and error handling
  - Success message shown on save ✅
  - Error messages for validation failures ✅
  - Form disabled during save ✅
  - Data reloaded after successful save ✅

**Acceptance Criteria:**
- ✅ User can access Settings page from dashboard
- ✅ All client configuration fields are editable
- ✅ Changes persist to database
- ✅ Form validation prevents invalid data
- ✅ Success/error feedback shown to user
- ✅ Tested end-to-end with Playwright MCP

**Production Status:**
- Settings page working end-to-end
- Data loads correctly from Supabase
- Save functionality working properly
- Backend API supports both user_id and client_id for backward compatibility
- Fixed useEffect dependency to properly reload when user authenticates

**Implementation Notes:**
- Settings component already existed but wasn't properly hooked up to backend
- Backend APIs now support user_id lookup from authenticated session
- Eliminated inefficient workaround of fetching conversations to get client_id
- Maintained backward compatibility with client_id parameter

**Files Modified:**
- `/frontend/src/components/Settings.tsx` (fixed data fetching logic, useEffect dependencies)
- `/src/routes/api.ts` (added user_id support to GET and PATCH endpoints)

**Dependencies:** None

---

## 🟡 Phase 2: Production Readiness (P1)
*Required before launching to real users. Product can be tested internally without these.*

### 2.1 Error Recovery & Retry Logic
**Priority:** 🟡 HIGH | **Complexity:** MEDIUM | **Estimated:** 2-3 days

**Problem:** When Instagram API fails, conversations get stuck. No automatic recovery.

**Tasks:**
- [ ] Add message queue system
  - Create `message_queue` table in database
  - Fields: id, contact_id, message_text, attempt_count, status, scheduled_at
  - Statuses: pending, sending, sent, failed, abandoned
- [ ] Implement queue worker
  - Background job that processes pending messages
  - Run every 30 seconds
  - Exponential backoff: 1min, 5min, 15min, 1hr
  - Mark as abandoned after 3 failed attempts
- [ ] Add error recovery to state machine
  - Catch Instagram API errors
  - Queue message for retry instead of failing conversation
  - Log error details for debugging
- [ ] Add admin visibility
  - Show failed messages in dashboard
  - Add "Retry" button for manual intervention
  - Alert when messages are abandoned
- [ ] Handle common error scenarios
  - Instagram API down (retry later)
  - User blocked bot (mark contact as disqualified)
  - Invalid access token (alert admin to re-authenticate)
  - Rate limit hit (queue until window resets)

**Acceptance Criteria:**
- Failed messages automatically retry with backoff
- Administrators can see and manually retry failed messages
- Conversations don't break when Instagram API has issues
- Proper logging for all error scenarios

**Database Migration:**
```sql
CREATE TABLE message_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
  message_text TEXT NOT NULL,
  attempt_count INTEGER DEFAULT 0,
  status TEXT CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'abandoned')),
  last_error TEXT,
  scheduled_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Files to Create:**
- `/supabase/migrations/00X_message_queue.sql`
- `/src/services/queue-worker.ts`

**Files to Modify:**
- `/src/services/state-machine.ts`
- `/src/services/instagram.ts`

**Dependencies:** 1.1 (Instagram Send API must exist first)

---

### 2.2 Rate Limiting ⏸️ DEFERRED
**Priority:** 🟡 HIGH | **Complexity:** MEDIUM | **Estimated:** 1-2 days | **Status:** Deferred pending confirmation

**Problem:** Instagram has strict rate limits (200 req/hr). No throttling implemented. Could get banned.

**Why Deferred:** Basic rate limiting already implemented via config and database tracking. Meta Developer Portal shows 0% usage despite 20+ messages sent. Need confirmation on actual limits before building more sophisticated system. Current implementation sufficient for v1.

**Tasks:**
- [ ] Implement token bucket rate limiter
  - Track requests per client per hour
  - Use Redis or in-memory store (start with in-memory)
  - 200 requests per hour limit
  - Track send API calls and read API calls separately
- [ ] Add rate limit checking before sends
  - Check available tokens before calling Instagram API
  - Queue message if rate limit exceeded
  - Log rate limit hits
- [ ] Add rate limit headers monitoring
  - Parse `X-Business-Use-Case-Usage` header from Instagram responses
  - Adjust throttling based on actual usage
  - Alert when approaching limits (>80% usage)
- [ ] Add admin dashboard visibility
  - Show current rate limit usage
  - Show estimated time until window reset
  - Show queued messages waiting for rate limit

**Acceptance Criteria:**
- Instagram API calls stay under 200/hour per client
- Messages queue automatically when rate limit hit
- Dashboard shows rate limit status
- No Instagram API bans due to rate limiting

**Technical Notes:**
- Instagram rate limit window: 1 hour sliding window
- Response header: `X-Business-Use-Case-Usage`
- Format: `{"call_count":X,"total_cputime":Y,"total_time":Z}`

**Files to Create:**
- `/src/services/rate-limiter.ts`

**Files to Modify:**
- `/src/services/instagram.ts`
- `/frontend/src/components/Dashboard.tsx` (add rate limit widget)

**Dependencies:** 1.1 (Instagram Send API)

---

### 2.3 Set Up Payments with Polar ✅ COMPLETE
**Priority:** 🟡 HIGH | **Complexity:** MEDIUM | **Completed:** 2025-10-29

**Problem:** No monetization system. Need subscription plans with different message limits before launching to paying users.

**Tasks:**
- [x] Set up Polar.sh account and integration
  - Polar account created and configured in sandbox mode
  - Products and subscription plans configured
  - API keys and webhook secret added to Railway env vars
- [x] Design subscription tiers
  - **Starter**: 5,000 messages/month
  - **Growth**: 10,000 messages/month
  - **Scale**: 20,000 messages/month
  - **Enterprise**: 50,000 messages/month
  - Trial: 100 messages
- [x] Add subscription tracking to database
  - `subscriptions` table created via migration 007_subscriptions.sql
  - Fields: client_id, polar_customer_id, polar_subscription_id, plan_name, status, message_limit, messages_used_current_period, period_start, period_end, cancel_at_period_end
  - Indexes on client_id, polar_subscription_id, and status
- [x] Implement Polar API integration
  - Polar SDK integrated via @polar-sh/express and @polar-sh/sdk
  - Checkout session creation implemented
  - Customer Portal integration working
  - Webhook handling for customer.state_changed and order.created events
- [x] Add subscription endpoints
  - `GET /api/billing/status?client_id=xxx` - Get current subscription details
  - `GET /api/billing/checkout?client_id=xxx&product_id=xxx` - Redirect to Polar checkout
  - `GET /api/billing/portal?client_id=xxx` - Redirect to customer portal
  - `POST /api/billing/webhooks` - Handle Polar webhook events
- [x] Implement message limit tracking infrastructure
  - Database tracks messages_used_current_period per subscription
  - Message counter resets on subscription renewal (billingReason === 'subscription_cycle')
  - ⚠️ Enforcement logic (blocking sends when limit reached) to be added in Phase 2.5
- [ ] Add subscription UI
  - ⚠️ Deferred to Phase 2.5 - Basic checkout flow working via direct URLs
  - Need to add Pricing page component
  - Need to add subscription status widget in dashboard
  - Need to add usage meter visualization
- [x] Handle subscription lifecycle
  - Webhooks properly handle subscription creation, updates, and cancellations
  - Status tracked: trialing, active, past_due, canceled, paused
  - Period tracking working with normalization for various date field formats
  - Subscription data keyed on client_id with UPSERT logic

**Acceptance Criteria:**
- ✅ Users can subscribe to plans via Polar checkout
- ⚠️ Message limits tracked but not yet enforced (see Phase 2.5)
- ⏳ Bot sends regardless of limit (enforcement pending)
- ⏳ Dashboard subscription status UI pending
- ✅ Webhook events properly update subscription status in database
- ✅ Customer portal integration working for managing subscriptions

**Production Status:**
- Deployed to Railway at api.settro.net
- Polar sandbox webhook configured with secret: polar_whs_oF994uY0ajkrJFmA1YlCOFyZAC9XJ6LTwvU1O4WKQmR
- Checkout flow redirects to frontend after successful payment
- Webhooks successfully create subscription records in Supabase
- Verified end-to-end: checkout → webhook → database record creation
- ✅ **Bug Fix 1 (2025-10-29):** Migration 008 - Made Instagram fields nullable to allow stub client creation during checkout
- ✅ **Bug Fix 2 (2025-10-29):** Fixed webhook race condition - `customer.state_changed` webhook no longer incorrectly marks new subscriptions as canceled

**Technical Implementation:**
- Helper functions for normalizing subscription periods (handles various date field formats)
- Shared upsertSubscriptionRecord() function for consistent database updates
- Both customer.state_changed and order.created webhooks use same upsert logic
- Primary subscription data captured from order.created (customer.state_changed arrives with empty activeSubscriptions initially)
- UPSERT keyed on client_id to handle subscription changes for same client

**Database Migration:**
```sql
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES clients(id) ON DELETE CASCADE UNIQUE,
  polar_subscription_id TEXT UNIQUE,
  polar_customer_id TEXT,
  plan_name TEXT NOT NULL CHECK (plan_name IN ('trial', 'starter', 'growth', 'scale', 'enterprise')),
  message_limit INTEGER NOT NULL,
  messages_used_current_period INTEGER DEFAULT 0,
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('trial', 'active', 'past_due', 'canceled', 'paused')),
  cancel_at_period_end BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_subscriptions_client_id ON subscriptions(client_id);
CREATE INDEX idx_subscriptions_polar_id ON subscriptions(polar_subscription_id);
CREATE INDEX idx_subscriptions_status ON subscriptions(status);
```

**Technical Notes:**
- Polar API docs: https://docs.polar.sh/api
- Polar webhook events: subscription.created, subscription.updated, subscription.canceled, checkout.completed
- Webhook signature verification required for security
- Message counting: Increment `messages_used_current_period` on each bot send
- Reset counter on period_start each billing cycle

**Files to Create:**
- `/src/services/polar.ts`
- `/src/routes/subscription.ts`
- `/supabase/migrations/00X_subscriptions.sql`
- `/frontend/src/components/Pricing.tsx`
- `/frontend/src/components/SubscriptionStatus.tsx`

**Files to Modify:**
- `/src/routes/webhooks.ts` (add Polar webhook handler, add message limit check)
- `/src/index.ts` (register subscription routes)
- `/frontend/src/App.tsx` (add pricing route)
- `/frontend/src/components/Dashboard.tsx` (add subscription widget)
- `/src/config/index.ts` (add Polar API config)

**Dependencies:**
- 1.1 (Instagram Send API - need to track message sending)
- 2.2 (Rate Limiting - similar tracking pattern)

---

### 2.4 Onboarding Flow ✅ COMPLETE (Dashboard Widget Deferred)
**Priority:** 🟡 HIGH | **Complexity:** LOW | **Completed:** 2025-10-28 | **Status:** Core onboarding complete

**Problem:** Wizard saves config but doesn't guide user to Instagram OAuth. Dead end experience.

**Tasks:**
- [x] Add Instagram connection to wizard
  - Instagram connection is Step 1 of DemoWizard (lines 314-385) ✅
  - Shows checklist of requirements (Business Account, Facebook Page, Admin Access) ✅
  - "Connect Instagram Business Account" button with OAuth redirect ✅
  - Can skip for demo mode ✅
  - Permissions info displayed ✅
- [x] Update wizard state management
  - `instagramConnected` state exists ✅
  - OAuth callback handling implemented (lines 59-77) ✅
  - Handles ?oauth=success redirect parameter ✅
- [~] Add onboarding checklist widget to dashboard ⚠️ DEFERRED (not critical for v1)
  - Dashboard widget showing progress deferred to v2
  - Current wizard flow is sufficient for v1 launch
  - Users can access all features directly from dashboard

**Acceptance Criteria:**
- ✅ Wizard flows naturally with Instagram OAuth at beginning
- ✅ Users see requirements checklist before connecting
- ✅ OAuth completion redirects back to wizard
- ⚠️ Dashboard onboarding widget deferred to v2 (not blocking)

**What's Complete:**
- DemoWizard.tsx has complete 5-step flow (Welcome → Instagram → Offering Type → URL → Confirmation)
- Instagram OAuth integration functional with handleInstagramConnect() (line 227)
- OAuth callback handling with success redirect (lines 59-77)
- State management for connection status
- Skip option for demo testing
- Full onboarding experience functional end-to-end

**What's Deferred (v2):**
- Dashboard onboarding progress widget (nice-to-have, not blocking)
- Onboarding status API endpoint (optional)

**Files Already Complete:**
- ✅ `/frontend/src/components/DemoWizard.tsx` (Instagram connection at Step 1)
- ✅ `/frontend/src/components/InstagramConnect.tsx` (standalone connection component)
- ✅ `/src/routes/auth.ts` (OAuth flow working)

**Dependencies:** None

---

### 2.5 Subscription UI & Enforcement ✅ COMPLETE
**Priority:** 🟡 HIGH | **Complexity:** LOW | **Completed:** 2025-10-29

**Problem:** Subscription tracking works but users can't see status/usage, and message limits aren't enforced.

**Tasks:**
- [x] Add subscription status widget to dashboard
  - Show current plan name ✅
  - Show usage meter: "X / Y messages used this period" ✅
  - Show period end date ✅
  - "Manage Subscription" button linking to customer portal ✅
  - Warning when approaching limit (>80%, >90%) ✅
  - Implemented in Settings.tsx lines 437-462
- [x] Implement message limit enforcement
  - Check subscription status before sending DM (webhooks.ts:278) ✅
  - If limit exceeded, pause bot and log warning ✅
  - If no active subscription, pause bot ✅
  - If subscription is past_due or canceled, pause bot ✅
  - Service: `canSendMessage(client_id)` in subscription.ts ✅
- [x] Increment message counter on send
  - Update `messages_used_current_period` atomically (webhooks.ts:334) ✅
  - Ensure counter increments atomically ✅
  - Log when limits are hit for analytics ✅
- [ ] Add Pricing page component (optional marketing page)
  - ⚠️ Deferred - users can checkout via direct URLs
  - Display 4 subscription tiers with features
  - Link to checkout URLs with product_id and client_id
  - Mobile-responsive design
- [ ] Add admin notification system (optional, nice-to-have)
  - Email user when reaching 80% of limit
  - Email user when reaching 90% of limit
  - Email user when limit exceeded
  - Suggest upgrade to higher tier

**Acceptance Criteria:**
- ✅ Dashboard shows subscription status and usage
- ✅ Message limits enforced: bot stops when limit reached
- ✅ Users can manage subscription via customer portal link
- ✅ Message counter increments correctly with each send
- ⏳ Pricing page pending (optional)

**Implementation Details:**
- Enforcement: src/services/subscription.ts (canSendMessage, incrementMessageCount)
- Integration: src/routes/webhooks.ts:278-285, 334
- UI: frontend/src/components/Settings.tsx:437-462
- Fail-safe: System fails open on errors to prevent disruption

**Dependencies:** 2.3 (Subscription tracking - COMPLETE)

---

## 🟢 Pre-Launch Features (Marketing & Testing)
*Features added to support pre-launch marketing and testing workflows.*

### Waitlist Feature ✅ COMPLETE
**Priority:** 🟢 MARKETING | **Complexity:** LOW | **Completed:** 2025-11-01

**Tasks:**
- [x] Create waitlist table in Supabase
  - Table with id, email, created_at, updated_at
  - Unique constraint on email
  - Indexes for performance
  - RLS policies for public insert, authenticated read
- [x] Add backend API endpoint
  - `POST /api/waitlist` endpoint
  - Email validation and duplicate checking
  - Returns success even for duplicates (prevent enumeration)
- [x] Update Hero component with API integration
  - Replace simulated submission with real API call
  - Form validation and error handling
  - Success/error state management
- [x] Add VITE_SHOW_WAITLIST environment variable
  - Toggle to show/hide waitlist section on landing page
  - Updated .env and .env.example

**Acceptance Criteria:**
- ✅ Waitlist emails stored in Supabase
- ✅ Environment variable controls visibility
- ✅ Email validation and duplicate prevention
- ✅ Success/error feedback to users

**Files Created:**
- `/supabase/migrations/009_waitlist.sql`

**Files Modified:**
- `/src/routes/api.ts` (added POST /api/waitlist endpoint)
- `/frontend/src/components/Hero.tsx` (API integration and conditional rendering)
- `/frontend/.env` and `/frontend/.env.example` (added VITE_SHOW_WAITLIST)

---

### Solo Testing Mode ✅ COMPLETE
**Priority:** 🟢 TESTING | **Complexity:** LOW | **Completed:** 2025-11-02

**Problem:** Need ability to disable authentication for solo testing and development workflows.

**Tasks:**
- [x] Add VITE_ENABLE_AUTH environment variable
  - Toggle to enable/disable authentication functionality
  - Updated .env and .env.example
- [x] Update Hero component
  - Hide/show auth buttons in navigation based on flag
  - Disable pricing "Get Started" buttons when auth off
  - Change button text to "Sign Up Disabled" when disabled
- [x] Update Login component
  - Add warning banner when auth disabled
  - Disable submit button when auth off
  - Hide signup link when auth disabled
- [x] Update Signup component
  - Add warning banner when auth disabled
  - Disable submit button when auth off
  - Hide login link when auth disabled

**Acceptance Criteria:**
- ✅ Environment variable controls auth visibility
- ✅ Navigation hides auth buttons when disabled
- ✅ Login/Signup pages show warning banners
- ✅ Forms disabled when auth is off
- ✅ Clear messaging to users about disabled state

**Files Modified:**
- `/frontend/.env.example` (added VITE_ENABLE_AUTH documentation)
- `/frontend/src/components/Hero.tsx` (conditional auth UI and disabled pricing buttons)
- `/frontend/src/components/Login.tsx` (warning banner and disabled state)
- `/frontend/src/components/Signup.tsx` (warning banner and disabled state)

---

## 🟠 Phase 3: Optimization (P2)
*Important for scaling and cost control, but product works without these.*

### 3.1 Message Templates & Caching
**Priority:** 🟡 HIGH | **Complexity:** MEDIUM | **Estimated:** 2-3 days

**Problem:** LLM generates every response from scratch. Expensive (~$0.01-0.05 per message) and slow (2-5s latency).

**Tasks:**
- [ ] Identify template-able messages
  - Opening messages ("Hi! Thanks for reaching out...")
  - Disqualification messages
  - Booking confirmation messages
  - Standard follow-ups
- [ ] Create template system
  - Define templates in database or config
  - Support variable interpolation: `{{contact_name}}`, `{{offer_name}}`
  - Templates per phase and state
- [ ] Add template selection logic
  - Use LLM to classify incoming message intent
  - Match intent to appropriate template
  - Only use full LLM generation for complex responses
- [ ] Implement response caching
  - Cache LLM responses by contact state + message similarity
  - Use embeddings for semantic similarity matching
  - Cache hit rate target: >50%
- [ ] Add template management UI (future)
  - Admin can edit templates
  - Preview templates with sample data
  - A/B test different templates

**Acceptance Criteria:**
- Common message types use templates instead of full LLM generation
- LLM cost reduced by >50%
- Response latency reduced by >60%
- Template responses feel natural and personalized

**Cost Analysis:**
- Current: ~$0.02 per message × 1000 messages = $20
- With templates: ~$0.001 per message × 1000 messages = $1
- **Savings: $19 per 1000 messages (95% reduction)**

**Files to Create:**
- `/src/services/templates.ts`
- `/supabase/migrations/00X_message_templates.sql`

**Files to Modify:**
- `/src/services/state-machine.ts`
- `/src/services/llm.ts`

**Dependencies:** 1.1 (Send API must work first)

---

### 3.2 Multi-Client Support UI
**Priority:** 🟠 MEDIUM | **Complexity:** MEDIUM | **Estimated:** 2 days

**Problem:** Database supports multiple clients per user, but no UI to switch between them.

**Tasks:**
- [ ] Add client selector to dashboard header
  - Dropdown showing all user's clients
  - Display: Instagram username + offer name
  - Persist selected client in localStorage
- [ ] Add "New Client" flow
  - Button to start wizard for additional client
  - Re-use existing wizard component
  - Associate new client with current user
- [ ] Update all API calls to use selected client
  - Add `client_id` to API request context
  - Filter conversations, bookings, metrics by client
  - Ensure RLS policies respect client isolation
- [ ] Add client management page
  - List all user's clients
  - Edit, pause, or delete clients
  - View per-client analytics

**Acceptance Criteria:**
- Users can manage multiple Instagram accounts
- Dashboard correctly filters data by selected client
- Switching clients updates all dashboard data
- Each client's data is isolated

**Files to Modify:**
- `/frontend/src/components/Dashboard.tsx`
- `/frontend/src/contexts/AuthContext.tsx` (add client context)
- `/src/routes/api.ts` (add client_id filtering)

**Files to Create:**
- `/frontend/src/components/ClientSelector.tsx`
- `/frontend/src/components/ClientManagement.tsx`

**Dependencies:** 1.2 (Settings UI patterns)

---

## 🔵 Phase 4: Simplification (P3)
*Remove over-engineering. Can be done anytime, improves maintainability.*

### 4.1 Simplify Analytics Events
**Priority:** 🔵 LOW | **Complexity:** LOW | **Estimated:** 1 day

**Problem:** Separate `analytics_events` table is over-engineered. Metrics can be derived from existing tables.

**Tasks:**
- [ ] Audit current analytics_events usage
  - Check if any critical queries depend on it
  - Document what metrics are tracked
- [ ] Refactor metrics queries
  - Derive conversation metrics from `contacts` table (state column)
  - Derive booking metrics from `bookings` table
  - Remove analytics_events queries
- [ ] Drop analytics_events table
  - Create migration to drop table
  - Keep for 1 week in staging before production drop
- [ ] Update metrics API
  - Ensure `/api/metrics` still returns same data structure
  - Verify dashboard visualizations still work

**Acceptance Criteria:**
- All metrics derive from core tables
- No functionality lost
- Database simpler and easier to maintain
- Metrics queries faster (no JOIN to analytics_events)

**Files to Modify:**
- `/src/routes/api.ts` (metrics endpoint)
- `/supabase/migrations/00X_remove_analytics_events.sql`

**Dependencies:** None (safe refactor)

---

### 4.2 Simplify Lead Scoring
**Priority:** 🔵 LOW | **Complexity:** LOW | **Estimated:** 0.5 day

**Problem:** Dynamic -10 to +10 scoring adds complexity without clear v1 value.

**Tasks:**
- [ ] Replace lead scoring with binary qualification
  - Change `lead_score` column to `is_qualified` boolean
  - Update state machine logic to set true/false based on conversation
  - Remove scoring calculation complexity
- [ ] Update database schema
  - Add `is_qualified` column to contacts
  - Migrate existing scores: score > 0 → true, score <= 0 → false
  - Drop `lead_score` column
- [ ] Update dashboard filters
  - Replace score-based filtering with qualified/unqualified
  - Simpler UI: "Show Qualified Only" checkbox

**Acceptance Criteria:**
- Qualification is binary: qualified or not qualified
- State machine logic simpler
- Dashboard filtering clearer

**Files to Modify:**
- `/supabase/migrations/00X_simplify_lead_scoring.sql`
- `/src/services/state-machine.ts`
- `/src/services/llm.ts`
- `/frontend/src/components/Dashboard.tsx`

**Dependencies:** None

---

### 4.3 Simplify Phase Detection
**Priority:** 🔵 LOW | **Complexity:** MEDIUM | **Estimated:** 1-2 days

**Problem:** 7 conversation phases is sophisticated. Could work with fewer initially.

**Tasks:**
- [ ] Reduce to 4 phases
  - **greeting** (opening + initial discovery)
  - **qualification** (discovery + challenge)
  - **offering** (decision + offering)
  - **closing** (booking + final decision)
- [ ] Update LLM prompts
  - Simplify phase-specific instructions
  - Remove phase-transition logic complexity
  - Focus on state-based transitions instead
- [ ] Update phase detection in `/src/services/llm.ts`
  - Simpler classification: fewer options = more accurate
  - Reduce hallucination risk
- [ ] Test conversation flow
  - Ensure reduced phases don't break conversations
  - Verify state transitions still work correctly

**Acceptance Criteria:**
- Phase detection simplified to 4 phases
- Conversations flow naturally
- Code easier to maintain
- Phase detection more accurate (fewer options)

**Files to Modify:**
- `/src/services/llm.ts`
- `/src/types.ts` (update Phase enum)

**Dependencies:** None

---

### 4.4 Simplify Conversation Simulator
**Priority:** 🔵 LOW | **Complexity:** MEDIUM | **Estimated:** 1 day

**Problem:** Full demo mode with isolated sessions is overkill. Could be simpler test mode.

**Tasks:**
- [ ] Option A: Remove simulator entirely
  - Delete `/src/routes/simulator.ts`
  - Delete simulator frontend components
  - Remove `simulator_sessions` table
  - Use real Instagram webhooks for testing
- [ ] Option B: Simplify to basic test mode
  - Keep single test conversation per user
  - Remove session isolation complexity
  - Use same database tables as production
  - Just mark test contacts with `is_test: true` flag
- [ ] Decide which option with product owner

**Acceptance Criteria:**
- If removed: No simulator code remains
- If simplified: Single test conversation per user, no session management
- Testing still possible for development

**Files to Consider Deleting:**
- `/src/routes/simulator.ts`
- `/supabase/migrations/00X_simulator_sessions.sql`
- `/frontend/src/components/Simulator.tsx`

**Dependencies:** None (can delete safely if not used)

---

### 4.5 Remove/Simplify Audit Logs
**Priority:** 🔵 LOW | **Complexity:** LOW | **Estimated:** 0.5 day

**Problem:** Comprehensive audit trail nice-to-have but not critical for v1 MVP.

**Tasks:**
- [ ] Option A: Remove audit logs entirely
  - Drop `audit_logs` table
  - Remove audit logging calls throughout codebase
  - Rely on application logs instead
- [ ] Option B: Keep but simplify
  - Only log critical events: OAuth, config changes, manual interventions
  - Remove verbose action logging
  - Reduce table bloat
- [ ] Decide which option

**Acceptance Criteria:**
- If removed: No audit_logs table or code
- If simplified: Only critical events logged
- Application still debuggable via regular logs

**Files to Modify:**
- `/supabase/migrations/00X_simplify_audit_logs.sql`
- Remove audit log calls from various services

**Dependencies:** None

---

## 📋 Summary

### Critical Path to v1 (Must Do)
1. ✅ Instagram Send API Integration (1.1) - **COMPLETE**
2. ✅ User Settings UI (1.2) - **COMPLETE**
3. ✅ Set Up Payments with Polar (2.3) - **COMPLETE**
4. ✅ Subscription UI & Enforcement (2.5) - **COMPLETE**
5. ✅ Onboarding Flow (2.4) - **COMPLETE** (dashboard widget deferred to v2)
6. ⏳ Error Recovery & Retry Logic (2.1) - **2-3 days** ⭐ RECOMMENDED NEXT
7. ⏳ Rate Limiting (2.2) - **1-2 days** (deferred pending confirmation)

**Remaining Estimated Time: 2-5 days**

**Next Step Recommendation:**
- **Production Reliability:** Implement error recovery (2.1) - Takes 2-3 days, critical for handling Instagram API failures in production
- **Rate Limiting:** Implement Instagram rate limiting (2.2) - Takes 1-2 days, prevents API bans (currently deferred pending usage confirmation)

### Cost Optimization (Should Do Soon)
6. Message Templates (3.1) - **2-3 days** → Saves $19 per 1000 messages

### Nice to Have (Later)
7. Multi-Client Support (3.2) - **2 days**
8. Simplification Tasks (4.1-4.5) - **3-5 days total**

---

## 🎯 Definition of v1 Complete

**v1 is ready when:**
- ✅ Bot can send AND receive Instagram DMs **(COMPLETE)**
- ✅ Users can update their settings post-wizard **(COMPLETE)**
- ✅ Payment system integrated with subscription plans **(COMPLETE)**
- ✅ Message limits enforced per subscription tier **(COMPLETE)**
- ✅ Dashboard shows subscription status and usage **(COMPLETE - in Settings page)**
- ✅ Onboarding flows naturally: Wizard → OAuth → Dashboard **(COMPLETE - dashboard widget deferred to v2)**
- ✅ Waitlist feature for pre-launch marketing **(COMPLETE)**
- ✅ Solo testing mode for development/testing **(COMPLETE)**
- ⏳ Error handling prevents conversation breakage
- ⏳ Rate limiting prevents Instagram bans (deferred pending confirmation)
- ⏳ System runs stably for 1 week with test users
- ⏳ No critical bugs in conversation flow

**Success Metrics:**
- 5+ test users complete onboarding
- 20+ automated conversations handled successfully
- <5% message send failures
- <2s average response time
- Zero Instagram API bans
- Subscription limits properly enforced

---

## 📝 Notes

### Developer Best Practices
1. **Start with blocking issues** - Tasks 1.1 and 1.2 must be done first
2. **Test thoroughly** - Each task should have integration tests
3. **Deploy incrementally** - Don't wait to deploy all tasks at once
4. **Monitor in production** - Use Railway logs to catch issues early
5. **Simplify last** - Phase 4 tasks can wait until core functionality proven

### Risk Mitigation
- **Instagram API changes** - Follow official docs, use latest Graph API version
- **Rate limits** - Start conservative, monitor usage closely
- **LLM costs** - Implement templates early (task 3.1) if costs spike
- **User confusion** - Get feedback on onboarding flow (task 2.3) quickly

### Open Questions
- [ ] Should we keep simulator or remove it? (Task 4.4)
- [ ] Do we need audit logs for compliance? (Task 4.5)
- [ ] What's the acceptable LLM cost per conversation?
- [ ] Should multi-client support be v1 or v2?
