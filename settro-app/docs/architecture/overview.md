# Settro Architecture (Square + Clover)

Settro is a B2B SaaS platform that helps restaurants recover missed calls and accept orders via SMS, Facebook Messenger, and Instagram DMs. Customers describe orders in natural language; Settro parses and confirms the order, then places it via POS APIs.

Supported POS providers:
- Square (API-based)
- Clover (API-based)

Legacy restaurants may have `ordering_site_type='generic'` for link-only ordering (no in-app payments, no AI ordering).

## High-Level Data Flow

```text
Customer SMS/DM -> Twilio/Meta webhook -> State Machine -> Order Orchestrator
  -> POS API (Square/Clover) to build cart + calculate totals
  -> Customer confirms cart
  -> Payment link (/pay/[token]) -> provider tokenization -> backend captures payment
  -> Order Orchestrator submits/updates the POS order
```

## System Flow (Diagram)

```mermaid
flowchart LR
  C["Customer"] -->|"SMS/DM"| W["Webhook Ingress"]
  W --> SM["State Machine"]
  SM --> OO["Order Orchestrator"]
  OO -->|"Menu/Cart APIs"| POS["POS API (Square/Clover)"]
  SM -->|"Payment Link"| P["Hosted Pay Page (/pay/[token])"]
  P -->|"Tokenized Payment"| API["Payment API (/api/pay/[token])"]
  API --> OO
  OO -->|"Finalize Order"| POS
  OO -->|"Customer Updates"| C
```

```mermaid
sequenceDiagram
  participant Customer
  participant Web as Web App
  participant Backend
  participant POS as POS API

  Customer->>Backend: SMS/DM order text
  Backend->>POS: Build cart + calculate totals
  Backend->>Customer: Cart summary (OK/CHANGE)
  Customer->>Backend: OK
  Backend->>Customer: Payment link
  Customer->>Web: Open /pay/[token]
  Web->>Web: Provider tokenization (Square/Clover)
  Web->>Web: POST /api/pay/[token] (token)
  Web->>Backend: Provider payment + finalize order
  Backend->>POS: Capture payment / place order
  Backend->>Customer: Confirmation text
```

## Components

1. Backend (Node.js/Express) - `src/`
   - Webhook ingestion (Twilio + Meta)
   - Conversation state machine
   - Order lifecycle + POS integrations
2. Frontend (Next.js) - `web/`
   - Dashboard and admin tools
   - Hosted payment page `/pay/[token]`
   - Menu sync callback endpoints

## Conversation State Machine

The state machine lives at `src/services/state-machine.js`. Key states for ordering:
- `IDLE`
- `WAITING_ORDER_DETAILS`
- `PROCESSING_ORDER`
- `WAITING_CART_CONFIRM`
- `WAITING_PAYMENT`
- `PLACING_ORDER`

## POS Integrations

### Square
- OAuth connection is stored under `restaurants.ordering_site_config`.
- Menu sync:
  - Backend fetches Catalog + inventory and stores a normalized `menu_data` payload in `restaurant_menu_cache` (`pos_type='square'`).
- Orders + payments:
  - Hosted payment page uses Square Web Payments SDK tokenization.
  - Backend charges via Square Payments API and finalizes orders via Square Orders APIs.

### Clover
- OAuth connection is stored under `restaurants.ordering_site_config`.
- Menu sync:
  - Backend fetches menu entities and stores a normalized `menu_data` payload in `restaurant_menu_cache` (`pos_type='clover'`).
- Orders + payments:
  - Hosted payment page uses Clover tokenization (hosted fields/ecommerce).
  - Backend captures payment and finalizes orders via Clover APIs.

## Database

PostgreSQL via Supabase.

Core tables:
- `restaurants`
- `contacts`
- `conversations`
- `orders`
- `events`
- `restaurant_menu_cache`

## Key Endpoints

Backend (Express):
- `/sms/incoming` (Twilio SMS webhook)
- `/voice/incoming` (Twilio voice webhook)
- `/api/square/webhooks`
- `/api/clover/webhooks`
- `/api/square/*` (Square API integration endpoints)
- `/api/clover/*` (Clover API integration endpoints)

Web (Next.js):
- `/api/menu/scrape` (trigger menu sync)
- `/api/menu/callback` (persist menu sync results)
- `/api/pay/[token]` (provider payment submission)
- `/pay/[token]` (hosted payment page)
