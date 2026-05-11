# Settro Workflow Architecture

This document provides a comprehensive overview of the Settro SMS ordering platform architecture, including data flows, system components, and integrations.

## Table of Contents

1. [System Overview](#system-overview)
2. [SMS Ordering Flow](#sms-ordering-flow)
3. [Modal Agent Order Placement](#modal-agent-order-placement)
4. [Frontend Dashboard](#frontend-dashboard)
5. [Admin Panel](#admin-panel)
6. [Twilio Webhook Processing](#twilio-webhook-processing)
7. [Database Schema](#database-schema)
8. [API Routes](#api-routes)
9. [System Flowchart](#system-flowchart)

---

## System Overview

Settro is an SMS-based ordering platform that enables restaurants to accept orders via text message. The system consists of:

- **Backend API** (Node.js/Express) - Handles Twilio webhooks, conversation state, and order processing
- **Frontend Dashboard** (Next.js) - Admin panel and payment forms
- **Modal Agent** (Python/Playwright) - Browser automation for placing orders on restaurant websites
- **Database** (Supabase/PostgreSQL) - Persistent storage with row-level security

### Technology Stack

| Component | Technology |
|-----------|------------|
| Backend | Node.js, Express |
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS |
| Database | PostgreSQL (Supabase) |
| SMS/Voice | Twilio |
| Social DMs | Facebook Messenger API, Instagram Graph API |
| Browser Automation | Playwright (via Modal.com) |
| AI (Backend) | Claude 4.5 Haiku (via OpenRouter API) |
| AI (Modal Agent) | Claude 4.5 Haiku (via Anthropic API) |
| Payments | Stripe (subscriptions), RSA-encrypted card entry (Toast orders), Square Web Payments + Payments API (Square orders) |

### Subscription Tiers

| Plan | Price | Key Features |
|------|-------|--------------|
| Minimal | $29/mo | Social DMs only (Facebook, Instagram) |
| Growth | $59/mo | + Dedicated phone number, SMS ordering |
| Scale | $99/mo | + Bulk SMS campaigns, priority support |

---

## SMS Ordering Flow

### Overview

The SMS ordering flow is managed by a finite state machine that tracks conversation progress and handles timeouts.

### Entry Point

**File**: `src/routes/sms.js`
**Endpoint**: `POST /sms/incoming`

### Conversation States (19 Total)

#### Pre-Ordering States
| State | Description | Timeout |
|-------|-------------|---------|
| `IDLE` | No active conversation | - |
| `WAITING_MISSEDCALL_YN` | Missed call prompt | 20 min |
| `WAITING_GREETING_YN` | Initial greeting prompt | 20 min |
| `WAITING_REORDER_YN` | Reorder offer | 20 min |
| `WAITING_PICKUP_INTENT` | Pickup confirmation | 20 min |
| `WAITING_LINK_CLICK` | Waiting for link click (legacy) | 2 hours |
| `WAITING_NAME` | Waiting for customer name | 25 min |
| `WAITING_DONE` | Waiting for done confirmation | 25 min |

#### AI Ordering Agent States
| State | Description | Timeout |
|-------|-------------|---------|
| `WAITING_ORDER_DETAILS` | Customer describing order in natural language | 30 min |
| `WAITING_ORDER_CONFIRM` | Confirming parsed items before agent runs | 30 min |
| `PROCESSING_ORDER` | Agent building cart on POS | 10 min |
| `WAITING_CART_CONFIRM` | Customer confirming cart total | 30 min |
| `WAITING_MODIFICATION` | Customer providing modification instructions | 30 min |
| `WAITING_PAYMENT` | Waiting for payment submission | 15 min |
| `PLACING_ORDER` | Agent completing checkout | 5 min |
| `WAITING_VERIFICATION_CODE` | Waiting for SMS 2FA code | 5 min |

#### Fulfillment States
| State | Description | Timeout |
|-------|-------------|---------|
| `WAITING_FULFILLMENT_CHOICE` | Choosing pickup or delivery | 20 min |
| `WAITING_DELIVERY_ADDRESS` | Waiting for delivery address | 25 min |
| `WAITING_SCHEDULING` | Selecting pickup/delivery time | 25 min |

### Key Files

| File | Purpose |
|------|---------|
| `src/routes/sms.js` | Webhook handler, initial processing |
| `src/services/state-machine.js` | State transitions, message handling |
| `src/services/sms.js` | Send SMS via Twilio |
| `src/utils/phone.js` | Phone number normalization (E.164) |
| `src/middleware/twilio-signature.js` | Webhook signature verification |

### SMS Processing Flow

1. Twilio sends inbound SMS to `/sms/incoming`
2. Signature verification via middleware
3. Phone number normalized to E.164 format
4. Restaurant lookup by Twilio number
5. Subscription/service status check
6. Contact retrieved or created
7. Opt-out check performed
8. **Immediate response** to Twilio (empty TwiML to avoid 15-second timeout)
9. **Async processing** via `stateMachine.handleInboundSms()`

### Message Formatting

- Restaurant signature appended to messages
- "Reply BYE to end." added every 8 messages
- All SMS events logged to `events` table

---

## Modal Agent Order Placement

### Overview

The Modal agent is a Python-based browser automation service that places orders on restaurant ordering websites (Toast). It uses Playwright for deterministic UI interactions. For Square restaurants, Settro uses direct Square APIs and does not spawn the agent.

### Key Files

| File | Purpose |
|------|---------|
| `agent/modal_app.py` | Main Modal.com deployment |
| `agent/toast_deterministic.py` | Toast-specific order flow |
| `agent/toast_payment_deterministic.py` | Toast payment form handling |
| `src/services/modal-client.js` | Agent spawning from Node backend |

### Agent Spawning

**File**: `src/services/modal-client.js`
**Method**: `spawnOrderingAgent()`

1. RSA keypair generated for this order session
2. Public key stored in `orders.encryption_public_key`
3. Agent spawned via Modal HTTP endpoint
4. Request payload includes:
   - `order_id`, `ordering_url`, `order_text`
   - `site_type` ('toast', 'square', 'generic')
   - `siteConfig` - Site-specific CSS selectors
   - `callbackUrl` - Webhook for progress updates
   - `fulfillmentType` - 'pickup' or 'delivery'
   - `normalizedItems` - Pre-matched menu items

### Agent Workflow (Free-Text Ordering)

1. **Receive Order**: Customer describes order in natural language via SMS/DM
   - Example: "2 chicken kebab wraps with hummus and a large pepsi"
2. **Parse with LLM**: Claude 4.5 Haiku extracts structured items from free text
   - Matches items to live menu (scraped from Toast)
   - Normalizes modifiers (e.g., "bbq sauce" → "BBQ")
   - Handles nested modifiers (e.g., "Hummus (Traditional)")
3. **Pre-Confirmation**: Customer confirms parsed items before agent runs
4. **Navigate**: Open restaurant's Toast ordering URL
5. **Dismiss Popups**: Close cookie banners, modals, fulfillment prompts
6. **Build Cart** (Deterministic):
   - Search menu for each item
   - Click item to open customization modal
   - Select modifiers from dropdowns/checkboxes
   - Set quantity and add to cart
   - All UI interactions use hardcoded Toast selectors (no LLM loop)
7. **Extract Totals**: Screenshot cart, use LLM to extract prices
8. **Cart Ready**: Send `cart_ready` callback with item breakdown and total
9. **Customer Confirms**: Customer reviews cart and confirms or requests changes
10. **Wait for Payment**: Polls for RSA-encrypted card data
11. **Checkout**:
    - Fill contact info (email, name, phone)
    - Decrypt card with RSA private key (held only in Modal)
    - Fill Toast checkout form (card data never seen by AI)
    - Handle 2FA verification if required
    - Submit order
12. **Complete**: Send `order_complete` callback with confirmation number

### Supported POS Providers

| Provider | Status | Implementation |
|----------|--------|----------------|
| Toast | Full Support | `toast_deterministic.py` - Deterministic browser automation |
| Square | Full Support | Direct API integration (no browser automation). See `docs/SQUARE_POS_INTEGRATION.md` |

**Note:** The Modal agent is Toast-only. Square is implemented entirely in Node/Next via Square APIs.

### Agent Callbacks

**Endpoint**: `POST /api/agent-callback`

| Callback Type | Description |
|---------------|-------------|
| `cart_ready` | Cart built, awaiting confirmation |
| `clarification_needed` | Agent couldn't find item |
| `order_complete` | Order placed successfully |
| `error` | Order failed |
| `verification_code_needed` | 2FA code required |

---

## Frontend Dashboard

### Overview

The frontend is a Next.js 14 application with App Router, providing admin functionality and payment forms.

### Directory Structure

```
web/src/
├── app/
│   ├── admin/                 # Restaurant admin panel
│   │   ├── page.tsx          # Admin dashboard
│   │   ├── restaurants/      # Restaurant management
│   │   ├── conversations/    # SMS conversation search
│   │   ├── users/            # User/staff management
│   │   ├── billing/          # Stripe subscriptions
│   │   └── logs/             # System event logs
│   ├── r/[slug]/             # Public restaurant pages
│   │   ├── page.tsx          # Landing page
│   │   └── menu/             # Menu display
│   └── api/
│       ├── admin/            # Admin API routes
│       ├── pay/[token]/      # Payment form
│       ├── menu/             # Menu management
│       └── billing/          # Stripe webhooks
├── lib/
│   ├── supabase/             # Supabase clients
│   ├── stripe.ts             # Stripe initialization
│   └── admin-auth.ts         # Admin sessions
└── components/               # Reusable components
```

### Dashboard Metrics

**File**: `web/src/app/admin/page.tsx`

Displays:
- **Business Metrics**: MRR, active subscriptions, trials, users
- **System Metrics**: Messages (24h), active conversations, missed calls, orders
- **Recent Activity**: SMS/call event feed
- **Alerts**: Past-due payment notices

### Payment Form

**Files**: `web/src/app/api/pay/[token]/route.ts`

**Endpoints**:
- `GET /api/pay/[token]` - Fetch order details
- `POST /api/pay/[token]` - Submit payment
- `GET /api/pay/[token]/status` - Poll order status

**Security**:
- Payment token is time-limited
- Card data encrypted with RSA public key in browser
- Agent decrypts with private key (only place private key exists)

---

## Admin Panel

### Authentication

**File**: `web/src/lib/admin-auth.ts`

- Username/password authentication
- HMAC-signed session tokens stored in cookies
- 24-hour session duration
- Timing-safe comparison prevents timing attacks

### Restaurant Management

**File**: `web/src/app/admin/restaurants/page.tsx`

**Features**:
- List restaurants with search by name or phone
- View subscription status, conversation counts, order counts
- Detail view with settings, users, statistics
- A2P registration status
- Menu scraping configuration

**Available Actions**:
- Regenerate Twilio number
- Download configuration
- Update settings
- Manage A2P compliance

### Restaurant Fields

| Field | Description |
|-------|-------------|
| `name` | Restaurant name |
| `timezone` | Default 'America/New_York' |
| `open_hours` | JSONB day-of-week hours |
| `primary_forward_number` | Real restaurant phone |
| `twilio_number` | Settro tracking number |
| `ordering_url` | Restaurant's ordering website |
| `ordering_site_type` | 'toast', 'square', etc. |
| `ordering_site_config` | Site-specific CSS selectors |
| `subscription_status` | 'active', 'trial', 'past_due', 'canceled' |

---

## Twilio Webhook Processing

### Voice Webhook

**File**: `src/routes/voice.js`
**Endpoint**: `POST /voice/incoming`

**Process**:
1. Verify Twilio signature
2. Find restaurant by Twilio number
3. Check service is active
4. Log `inbound_call` event
5. Generate TwiML dial response (forward to primary number)
6. Ring timeout: 12 seconds

### Dial Result (Missed Call Detection)

**Endpoint**: `POST /voice/dial-result`

**Process**:
1. Receive `DialCallStatus` (no-answer, busy, failed, canceled, completed)
2. Idempotency check using `idempotency_key`
3. Log dial result event
4. If missed: Trigger `stateMachine.handleMissedCall()`

### Missed Call Flow

1. Create conversation with `WAITING_MISSEDCALL_YN` state
2. Send SMS: "Hi! You just missed a call from [Restaurant]. Text YES to order..."
3. Wait for response (20 min timeout)
4. On YES: Transition to ordering flow
5. On NO: Mark contact as opted out

### Link Click Tracking

**File**: `src/routes/links.js`
**Endpoint**: `GET /l/:token`

**Process**:
1. Lookup token in `link_tokens` table
2. Mark as clicked, set `clicked_at`
3. Trigger state transition to `WAITING_DONE`
4. Send SMS: "Great! Let me know when you're ready..."
5. Redirect to ordering URL

---

## Database Schema

### Core Tables

#### restaurants
```sql
id UUID PRIMARY KEY
name VARCHAR(255) NOT NULL
timezone VARCHAR(100)
open_hours JSONB
primary_forward_number VARCHAR(20)
twilio_number VARCHAR(20) UNIQUE
ordering_url VARCHAR(500)
ordering_site_type TEXT
ordering_site_config JSONB
subscription_status TEXT
trial_ends_at TIMESTAMPTZ
staff_notification_targets JSONB
```

#### contacts
```sql
id UUID PRIMARY KEY
restaurant_id UUID REFERENCES restaurants(id)
phone_e164 VARCHAR(20)
name VARCHAR(255)
last_order_id UUID
order_counter INTEGER
opted_out BOOLEAN
UNIQUE(restaurant_id, phone_e164)
```

#### conversations
```sql
id UUID PRIMARY KEY
restaurant_id UUID REFERENCES restaurants(id)
contact_id UUID REFERENCES contacts(id)
state conversation_state
state_expires_at TIMESTAMPTZ
last_trigger_source trigger_source
last_order_status order_status
assigned_staff VARCHAR(255)
```

#### orders
```sql
id UUID PRIMARY KEY
restaurant_id UUID
contact_id UUID
conversation_id UUID
order_text TEXT
normalized_items JSONB
fulfillment_type TEXT
status TEXT
cart_summary JSONB
total_cents INTEGER
pos_confirmation TEXT
payment_token VARCHAR UNIQUE
encryption_public_key TEXT
```

#### agent_sessions
```sql
id UUID PRIMARY KEY
order_id UUID REFERENCES orders(id)
modal_call_id TEXT
status TEXT
logs JSONB
screenshots JSONB
error_message TEXT
```

#### events
```sql
id UUID PRIMARY KEY
restaurant_id UUID
conversation_id UUID
contact_id UUID
type event_type
payload JSONB
idempotency_key VARCHAR
```

---

## API Routes

### Backend (Node.js/Express)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/voice/incoming` | POST | Twilio inbound call |
| `/voice/dial-result` | POST | Missed call detection |
| `/sms/incoming` | POST | Twilio inbound SMS |
| `/api/agent-callback` | POST | Agent status updates |
| `/api/agent-callback` | GET | Agent polls for payment/verification |
| `/l/:token` | GET | Link click tracking |

### Frontend (Next.js)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/admin/login` | POST | Admin authentication |
| `/api/admin/restaurants/[id]` | GET/POST | Restaurant CRUD |
| `/api/pay/[token]` | GET/POST | Payment form |
| `/api/pay/[token]/status` | GET | Order status polling |
| `/api/menu/scrape` | POST | Menu scraping |
| `/api/billing/webhook` | POST | Stripe webhook |

---

## System Flowchart

```mermaid
flowchart TD
    subgraph Customer
        A[Customer Phone]
    end

    subgraph Twilio
        B[Twilio SMS/Voice]
    end

    subgraph Backend["Backend (Node.js)"]
        C[/sms/incoming\n/voice/incoming]
        D[State Machine]
        E[Order Matcher]
        F[Modal Client]
    end

    subgraph Database["Supabase (PostgreSQL)"]
        G[(restaurants)]
        H[(contacts)]
        I[(conversations)]
        J[(orders)]
        K[(events)]
    end

    subgraph ModalAgent["Modal.com Agent"]
        L[Playwright Browser]
        M[Toast Deterministic Flow]
        N[Payment Handler]
    end

    subgraph Restaurant
        O[Restaurant Ordering Website]
    end

    subgraph Frontend["Frontend (Next.js)"]
        P[Admin Dashboard]
        Q[Payment Form /api/pay]
        R[Restaurant Pages /r/slug]
    end

    %% Customer to Twilio
    A -->|SMS/Call| B
    B -->|Webhook| C

    %% Backend Processing
    C --> D
    D -->|Query/Update| G
    D -->|Query/Update| H
    D -->|Query/Update| I
    D -->|Log Events| K
    D --> E
    E -->|Create Order| J
    D --> F

    %% Modal Agent
    F -->|Spawn Agent| L
    L --> M
    M -->|Navigate & Build Cart| O
    M -->|Callback| C
    L --> N
    N -->|Submit Payment| O
    N -->|order_complete| C

    %% Payment Flow
    D -->|Send Payment Link| A
    A -->|Open Link| Q
    Q -->|Encrypted Card| J
    L -->|Poll for Payment| J

    %% Admin & Dashboard
    P -->|Query| G
    P -->|Query| I
    P -->|Query| J
    P -->|Query| K

    %% SMS Response
    D -->|Send SMS| B
    B -->|Deliver| A

    %% Styles
    classDef primary fill:#4F46E5,stroke:#312E81,color:#fff
    classDef secondary fill:#10B981,stroke:#065F46,color:#fff
    classDef database fill:#F59E0B,stroke:#92400E,color:#fff
    classDef external fill:#6366F1,stroke:#4338CA,color:#fff

    class C,D,E,F primary
    class G,H,I,J,K database
    class L,M,N secondary
    class O,P,Q,R external
```

### Complete Order Flow Sequence

```mermaid
sequenceDiagram
    participant C as Customer
    participant T as Twilio
    participant B as Backend
    participant DB as Database
    participant M as Modal Agent
    participant R as Restaurant Website
    participant F as Frontend

    C->>T: Send SMS "I want a burger"
    T->>B: POST /sms/incoming
    B->>DB: Get restaurant, contact
    B->>DB: Update conversation state
    B->>T: Empty TwiML (async processing)

    B->>DB: Match order to menu
    B->>T: "I found: 1x Burger. Reply OK to confirm"
    T->>C: SMS delivered

    C->>T: "OK"
    T->>B: POST /sms/incoming
    B->>DB: Create order record
    B->>DB: Generate RSA keypair
    B->>M: Spawn agent with order details

    M->>R: Open ordering URL
    M->>R: Add items to cart
    M->>B: POST /api/agent-callback (cart_ready)
    B->>DB: Update order status
    B->>T: "Cart ready! Total: $15.99"
    T->>C: SMS with payment link

    C->>F: Open payment link
    F->>DB: GET order details
    F->>C: Show payment form
    C->>F: Submit card (encrypted)
    F->>DB: Store encrypted card
    F->>DB: Update status to "placing"

    M->>B: GET /api/agent-callback?check=payment
    B->>M: Return encrypted card data
    M->>M: Decrypt with private key
    M->>R: Fill payment form
    M->>R: Submit order
    R->>M: Confirmation #12345
    M->>B: POST /api/agent-callback (order_complete)
    B->>DB: Update order, store confirmation
    B->>T: "Order placed! Confirmation: #12345"
    T->>C: SMS delivered
```

### Missed Call Flow

```mermaid
sequenceDiagram
    participant C as Customer
    participant T as Twilio
    participant B as Backend
    participant DB as Database

    C->>T: Call restaurant number
    T->>B: POST /voice/incoming
    B->>DB: Log inbound_call event
    B->>T: TwiML: Dial primary_forward_number

    T->>T: Ring for 12 seconds
    Note over T: No answer

    T->>B: POST /voice/dial-result (no-answer)
    B->>DB: Log dial_result event
    B->>DB: Create/get contact
    B->>DB: Create conversation (WAITING_MISSEDCALL_YN)
    B->>T: "You missed a call from [Restaurant]. Text YES to order"
    T->>C: SMS delivered

    alt Customer texts YES
        C->>T: "YES"
        T->>B: POST /sms/incoming
        B->>DB: Transition to WAITING_ORDER_DETAILS
        B->>T: "Great! What would you like to order?"
        T->>C: SMS delivered
    else Customer texts NO
        C->>T: "NO"
        T->>B: POST /sms/incoming
        B->>DB: Mark contact as opted_out
        B->>DB: Transition to IDLE
        B->>T: "No problem. You won't receive these messages."
        T->>C: SMS delivered
    else Timeout (20 min)
        B->>DB: Transition to IDLE
        B->>T: "This chat is now closed."
        T->>C: SMS delivered
    end
```

---

## Security Considerations

| Area | Implementation |
|------|----------------|
| Twilio Webhooks | HMAC signature verification |
| Card Data | RSA-OAEP encryption, decrypted only in Modal |
| Admin Sessions | HMAC-signed tokens, 24-hour expiration |
| Idempotency | Event deduplication via `idempotency_key` |
| Opt-out | `contacts.opted_out` prevents messaging |
| Database | Supabase RLS policies for multi-tenant security |

---

## Configuration

### Backend Environment Variables

```env
DATABASE_URL=postgresql://...
TWILIO_ACCOUNT_SID=ACxxxx
TWILIO_AUTH_TOKEN=xxxx
MODAL_WORKSPACE=workspace
AGENT_CALLBACK_SECRET=xxxx
OPENROUTER_API_KEY=replace-with-openrouter-api-key
ADMIN_USERNAME=admin
ADMIN_PASSWORD=password
ADMIN_SESSION_SECRET=xxxx
```

### Frontend Environment Variables

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyxxx
SUPABASE_SERVICE_ROLE_KEY=eyxxx
STRIPE_SECRET_KEY=replace-with-stripe-secret-key
SETTRO_API_URL=https://api.settro.net
```

---

## Key Services

| Service | File | Purpose |
|---------|------|---------|
| State Machine | `src/services/state-machine.js` | Conversation state management (19 states) |
| Order Orchestrator | `src/services/order-orchestrator.js` | Order lifecycle, agent coordination |
| Order Matcher | `src/services/order-matcher.js` | Free-text to menu items (pre-confirmation) |
| Modal Client | `src/services/modal-client.js` | Spawn ordering agents on Modal.com |
| SMS Service | `src/services/sms.js` | Twilio SMS sending |
| Facebook Messenger | `src/services/facebook-messenger.js` | Facebook Send API |
| Instagram DM | `src/services/instagram-dm.js` | Instagram Graph API messaging |
| Unified Messaging | `src/services/messaging.js` | Abstract multi-channel messaging |
| Business Hours | `src/services/business-hours.js` | Open/closed checks |
| AI Service | `src/services/ai.js` | Claude 4.5 Haiku via OpenRouter API |

### Modal Agent Services

| Service | File | Purpose |
|---------|------|---------|
| Modal App | `agent/modal_app.py` | Main agent orchestrator |
| Toast Flow | `agent/toast_deterministic.py` | Toast-specific browser automation |
| Payment Handler | `agent/toast_payment_deterministic.py` | Fills Toast checkout with decrypted card |
| Order Parser | `toast_deterministic.py::parse_order_with_llm()` | LLM-based order text formatting |
| Price Extractor | `toast_deterministic.py::extract_cart_totals_with_llm()` | Vision-based total extraction |
