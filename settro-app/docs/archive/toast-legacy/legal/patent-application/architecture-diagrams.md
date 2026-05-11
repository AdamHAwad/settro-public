# Settro System Architecture Diagrams
## Patent Application Visual Documentation

**Format:** Mermaid (renders in GitHub, GitLab, Notion, VS Code, and most modern markdown viewers)

---

## 1. System Hierarchy Mindmap

High-level overview of Settro's component hierarchy:

```mermaid
mindmap
  root((Settro Platform))
    Customer Channels
      SMS via Twilio
      Facebook Messenger
      Instagram DM
    Backend Services
      State Machine
        19 Conversation States
        Timeout Handling
        Sentiment Analysis
        Language Detection
      Order Orchestrator
        Agent Lifecycle
        Stale Callback Detection
        Payment URL Generation
      AI Classification
        Intent Detection
        Yes/No Classification
        Name Extraction
      Order Matcher
        Menu Scraping
        Fuzzy Matching
        Availability Check
    Modal Agent
      Browser Automation
        Playwright Chromium
        Proxy Rotation
      Toast Deterministic
        ToastSelectors Class
        40+ Hardcoded Selectors
      Order Parser
        Claude Haiku LLM
        Structured Items Output
      Payment Handler
        RSA Decryption
        Form Filling
    Zero-Knowledge Payment
      RSA-2048 Keypair
        Per-Session Generation
        Public Key to Frontend
        Private Key to Agent
      Browser Encryption
        Web Crypto API
        RSA-OAEP + SHA-256
      Agent Decryption
        Isolated Environment
        Deterministic Form Fill
```

---

## 2. End-to-End Data Flow Diagram

Complete flow from customer message to order completion:

```mermaid
flowchart TB
    subgraph "Customer Channels"
        SMS[SMS via Twilio]
        FB[Facebook Messenger]
        IG[Instagram DM]
    end

    subgraph "Webhook Layer"
        TW[Twilio Webhook<br/>POST /sms]
        FBW[Facebook Webhook<br/>POST /api/webhooks/facebook]
        IGW[Instagram Webhook<br/>POST /api/webhooks/instagram]
    end

    subgraph "Backend Services"
        SM[State Machine<br/>19 States]
        AI[AI Classification<br/>Claude Haiku via OpenRouter]
        OM[Order Matcher<br/>Pre-match to Menu]
        OO[Order Orchestrator]
        MC[Modal Client]
    end

    subgraph "Modal.com Environment"
        AG[Playwright Agent]
        OP[Order Parser<br/>Claude Haiku Direct]
        TD[Toast Deterministic<br/>Hardcoded Selectors]
        PH[Payment Handler<br/>RSA Decrypt + Fill]
    end

    subgraph "Payment Flow"
        PF[Payment Form<br/>web/src/app/pay/token]
        ENC[RSA Encryption<br/>Web Crypto API]
        DB[(Database<br/>Encrypted Card)]
    end

    subgraph "Toast POS"
        TM[Toast Menu Page]
        TC[Toast Cart]
        TCO[Toast Checkout]
        CONF[Order Confirmation]
    end

    SMS --> TW
    FB --> FBW
    IG --> IGW

    TW --> SM
    FBW --> SM
    IGW --> SM

    SM <--> AI
    SM --> OM
    SM --> OO
    OO --> MC
    MC --> AG

    AG --> OP
    OP --> TD
    TD --> TM
    TD --> TC

    TC -->|cart_ready callback| OO
    OO -->|Payment URL| SMS

    PF --> ENC
    ENC --> DB
    DB --> PH

    PH --> TCO
    TCO --> CONF
    CONF -->|order_complete callback| OO
    OO -->|Confirmation SMS| SMS

    style SM fill:#4ecdc4
    style TD fill:#ff6b6b
    style PH fill:#ff6b6b
    style ENC fill:#95e1d3
```

---

## 3. Zero-Knowledge Payment Sequence Diagram

Detailed sequence showing cryptographic isolation of payment data from AI:

```mermaid
sequenceDiagram
    autonumber
    participant C as Customer
    participant PF as Payment Form<br/>(Browser)
    participant BE as Backend<br/>Services
    participant DB as Database
    participant AG as Modal Agent<br/>(Isolated)
    participant TP as Toast POS

    Note over BE,AG: Phase 1: Keypair Generation (Agent Spawn)

    BE->>BE: Generate RSA-2048 Keypair
    BE->>DB: Store public_key in orders table
    BE->>AG: Send private_key to agent
    Note right of AG: Private key exists<br/>ONLY in agent environment

    Note over BE,AG: Phase 2: Cart Building (AI Involved)

    AG->>AG: Parse order with Claude Haiku
    AG->>TP: Build cart (deterministic selectors)
    TP-->>AG: Cart ready
    AG->>BE: Callback: cart_ready
    BE->>C: SMS: Confirm cart + payment link

    Note over C,PF: Phase 3: Payment Encryption (No AI)

    C->>PF: Open /pay/[token]
    PF->>BE: GET public_key
    BE->>DB: Fetch encryption_public_key
    DB-->>BE: Return public_key
    BE-->>PF: Return public_key
    C->>PF: Enter card details
    PF->>PF: Encrypt with RSA-OAEP<br/>SHA-256 padding
    Note right of PF: Card encrypted<br/>in browser
    PF->>BE: POST encrypted_card
    BE->>DB: Store encrypted blob
    Note right of DB: Encrypted only<br/>AI never sees

    Note over AG,TP: Phase 4: Decryption & Checkout (No AI)

    BE->>AG: Signal: payment_received
    AG->>DB: Fetch encrypted_card
    DB-->>AG: Return encrypted blob
    AG->>AG: Decrypt with private_key
    Note right of AG: Decryption in isolated<br/>Modal.com environment
    AG->>TP: Fill checkout form<br/>(deterministic selectors)
    Note right of TP: AI never involved<br/>in payment entry
    TP-->>AG: Order confirmation
    AG->>AG: Destroy private_key
    AG->>BE: Callback: order_complete
    BE->>C: SMS: Order confirmed
```

---

## 4. Conversation State Machine Diagram

All 19 states with transitions:

```mermaid
stateDiagram-v2
    [*] --> IDLE

    state "Entry States" as entry {
        IDLE --> WAITING_MISSEDCALL_YN: Missed call detected
        IDLE --> WAITING_GREETING_YN: Greeting SMS received
        IDLE --> WAITING_FULFILLMENT_CHOICE: Order intent detected
    }

    state "Pre-Order States" as preorder {
        WAITING_MISSEDCALL_YN --> WAITING_FULFILLMENT_CHOICE: YES
        WAITING_MISSEDCALL_YN --> IDLE: NO/timeout

        WAITING_GREETING_YN --> WAITING_FULFILLMENT_CHOICE: YES
        WAITING_GREETING_YN --> IDLE: NO/timeout

        WAITING_FULFILLMENT_CHOICE --> WAITING_ORDER_DETAILS: Pickup selected
        WAITING_FULFILLMENT_CHOICE --> WAITING_DELIVERY_ADDRESS: Delivery selected

        WAITING_DELIVERY_ADDRESS --> WAITING_ORDER_DETAILS: Address provided

        WAITING_REORDER_YN --> WAITING_REORDER_CONFIRM: YES
        WAITING_REORDER_YN --> WAITING_ORDER_DETAILS: NO
    }

    state "Order Flow States" as orderflow {
        WAITING_ORDER_DETAILS --> WAITING_ORDER_CONFIRM: Pre-match successful
        WAITING_ORDER_DETAILS --> PROCESSING_ORDER: Direct agent spawn

        WAITING_ORDER_CONFIRM --> PROCESSING_ORDER: Customer confirms YES
        WAITING_ORDER_CONFIRM --> WAITING_ORDER_DETAILS: Customer says CHANGE

        PROCESSING_ORDER --> WAITING_CART_CONFIRM: cart_ready callback
        PROCESSING_ORDER --> WAITING_ORDER_DETAILS: clarification_needed

        WAITING_CART_CONFIRM --> WAITING_PAYMENT: Customer confirms OK
        WAITING_CART_CONFIRM --> PROCESSING_ORDER: Customer says CHANGE

        WAITING_MODIFICATION --> PROCESSING_ORDER: Modification received
    }

    state "Payment States" as payment {
        WAITING_PAYMENT --> PLACING_ORDER: payment_received signal
        WAITING_PAYMENT --> WAITING_PAYMENT: Customer message (resend link)

        PLACING_ORDER --> WAITING_VERIFICATION_CODE: 2FA required
        PLACING_ORDER --> IDLE: order_complete callback

        WAITING_VERIFICATION_CODE --> PLACING_ORDER: Code entered
    }

    state "Utility States" as utility {
        WAITING_PICKUP_INTENT --> WAITING_FULFILLMENT_CHOICE: Intent confirmed
        WAITING_LINK_CLICK --> IDLE: Link clicked/timeout
        WAITING_NAME --> WAITING_FULFILLMENT_CHOICE: Name provided
        WAITING_DONE --> IDLE: Done confirmed
        WAITING_REORDER_CONFIRM --> PROCESSING_ORDER: Reorder confirmed
    }

    note right of PROCESSING_ORDER
        10 min timeout
        Agent building cart
    end note

    note right of WAITING_PAYMENT
        15 min timeout
        Payment form open
    end note

    note right of PLACING_ORDER
        5 min timeout
        Agent completing checkout
    end note
```

---

## 5. State Machine - Simplified AI Ordering Flow

Focused view on the AI ordering states:

```mermaid
flowchart TD
    START([Customer sends order text]) --> WOD[WAITING_ORDER_DETAILS<br/>30 min timeout]

    WOD -->|Pre-match successful| WOC[WAITING_ORDER_CONFIRM<br/>Shows matched items]
    WOD -->|Pre-match fails| PO1[PROCESSING_ORDER<br/>Direct agent spawn]

    WOC -->|"YES"| PO2[PROCESSING_ORDER<br/>Agent builds cart]
    WOC -->|"CHANGE"| WOD

    PO1 --> CR1{cart_ready?}
    PO2 --> CR2{cart_ready?}

    CR1 -->|Success| WCC[WAITING_CART_CONFIRM<br/>Customer reviews cart]
    CR2 -->|Success| WCC

    CR1 -->|Clarification needed| WOD
    CR2 -->|Clarification needed| WOD

    WCC -->|"OK"| WP[WAITING_PAYMENT<br/>15 min timeout]
    WCC -->|"CHANGE"| PO3[PROCESSING_ORDER<br/>New agent + modification]

    PO3 --> CR3{cart_ready?}
    CR3 --> WCC

    WP -->|Payment submitted| PLO[PLACING_ORDER<br/>5 min timeout]

    PLO -->|2FA needed| WVC[WAITING_VERIFICATION_CODE]
    WVC -->|Code entered| PLO

    PLO -->|order_complete| DONE([Order Complete])

    style WOD fill:#e1f5fe
    style PO1 fill:#fff3e0
    style PO2 fill:#fff3e0
    style PO3 fill:#fff3e0
    style WP fill:#e8f5e9
    style PLO fill:#fce4ec
```

---

## 6. Dual-Layer Architecture: AI vs. Deterministic

Critical patent diagram showing separation of concerns:

```mermaid
flowchart TB
    subgraph "Input Layer"
        MSG[Customer Message<br/>"2 lamb kebabs extra spicy,<br/>one hummus, make it hot"]
    end

    subgraph AI_LAYER ["AI INTERPRETATION LAYER"]
        direction TB
        LLM[Claude Haiku LLM<br/>via Anthropic API]
        PARSE[Order Parser]
        EXTRACT[Extract Cart Totals<br/>from Screenshot]

        MSG --> LLM
        LLM --> PARSE
        PARSE --> STRUCT

        STRUCT[/"Structured Output:<br/>[{name: 'Lamb Kebab', qty: 2, mods: ['Extra Spicy']},<br/>{name: 'Hummus', qty: 1, mods: ['Hot']}]"/]
    end

    subgraph DET_LAYER ["DETERMINISTIC EXECUTION LAYER"]
        direction TB
        SEL[ToastSelectors Class<br/>40+ Hardcoded CSS Selectors]
        PW[Playwright Actions<br/>click, fill, wait]

        STRUCT --> SEL
        SEL --> PW

        subgraph "Selector Examples"
            S1["search_input = '[data-testid=\"oo-search-input\"]'"]
            S2["menu_item_card = '[data-testid=\"menu-item-card\"]'"]
            S3["add_to_cart = 'button:has-text(\"Add to Cart\")'"]
            S4["checkout_button = 'button:has-text(\"Checkout\")'"]
        end
    end

    subgraph "Toast POS UI"
        MENU[Menu Page]
        CART[Cart]
        CHECK[Checkout]
    end

    PW --> MENU
    PW --> CART
    PW --> CHECK

    style AI_LAYER fill:#e3f2fd
    style DET_LAYER fill:#e8f5e9
    style LLM fill:#bbdefb
    style SEL fill:#c8e6c9
```

---

## 7. Component Architecture Diagram

Detailed component relationships:

```mermaid
graph TB
    subgraph "Frontend (Next.js 14)"
        DASH[Dashboard<br/>app.settro.net]
        ADMIN[Admin Panel<br/>/admin]
        PAY[Payment Form<br/>/pay/token]

        subgraph "Frontend Libs"
            SUPABASE_FE[Supabase Client]
            STRIPE_FE[Stripe.js]
            PCI[PCI Compliance Utils]
        end
    end

    subgraph "Backend (Node.js/Express)"
        ROUTES[Route Handlers]

        subgraph "Core Services"
            SM[State Machine]
            OO[Order Orchestrator]
            OM[Order Matcher]
            MSG[Messaging Service]
        end

        subgraph "Integration Services"
            AI_SVC[AI Service<br/>OpenRouter API]
            MC[Modal Client]
            TWILIO[Twilio SDK]
            FB_SDK[Facebook Graph API]
        end
    end

    subgraph "Modal.com (Python)"
        MODAL_APP[modal_app.py]

        subgraph "Agent Components"
            TOAST_DET[toast_deterministic.py]
            TOAST_PAY[toast_payment_deterministic.py]
            PROXY[Proxy Manager]
        end

        ANTHROPIC[Anthropic API<br/>Claude Haiku Direct]
    end

    subgraph "Data Layer"
        SUPABASE[(Supabase PostgreSQL)]

        subgraph "Key Tables"
            T_REST[restaurants]
            T_CONV[conversations]
            T_ORD[orders]
            T_SESS[agent_sessions]
            T_EVT[events]
        end
    end

    subgraph "External Services"
        TOAST[Toast POS<br/>order.toasttab.com]
        TWILIO_EXT[Twilio<br/>SMS Gateway]
        META[Meta APIs<br/>FB + IG]
    end

    PAY --> PCI
    PCI --> ROUTES

    ROUTES --> SM
    SM --> OO
    SM --> AI_SVC
    OO --> MC
    OO --> OM

    MC --> MODAL_APP
    MODAL_APP --> TOAST_DET
    MODAL_APP --> TOAST_PAY
    TOAST_DET --> ANTHROPIC
    TOAST_DET --> TOAST
    TOAST_PAY --> TOAST

    MSG --> TWILIO
    MSG --> FB_SDK
    TWILIO --> TWILIO_EXT
    FB_SDK --> META

    SM --> SUPABASE
    OO --> SUPABASE

    style SM fill:#4ecdc4
    style TOAST_DET fill:#ff6b6b
    style TOAST_PAY fill:#ff6b6b
    style PCI fill:#95e1d3
```

---

## 8. Stale Callback Detection Flow

Novel mechanism for preventing race conditions:

```mermaid
sequenceDiagram
    participant C as Customer
    participant BE as Backend
    participant AG1 as Agent Session 1<br/>(Original)
    participant AG2 as Agent Session 2<br/>(After CHANGE)
    participant DB as Database

    C->>BE: "Build my cart"
    BE->>AG1: Spawn agent session 1
    AG1->>DB: status = 'running', started_at = T1

    Note over AG1: Building cart...

    C->>BE: "CHANGE the order"
    BE->>DB: Mark session 1 as 'cancelled'
    BE->>AG2: Spawn agent session 2
    AG2->>DB: status = 'running', started_at = T2

    Note over AG2: Building NEW cart...

    AG1->>BE: cart_ready callback<br/>timestamp = T1.5

    BE->>DB: Check for cancelled sessions
    DB-->>BE: cancelled_count = 1
    BE->>DB: Check for running sessions
    DB-->>BE: running_count = 1
    BE->>DB: Get latest session started_at
    DB-->>BE: T2

    BE->>BE: Compare: T1.5 < T2?
    Note right of BE: T1.5 < T2 = TRUE<br/>Callback is STALE

    BE-->>AG1: Ignored (stale_session)

    AG2->>BE: cart_ready callback<br/>timestamp = T2.5

    BE->>BE: Compare: T2.5 < T2?
    Note right of BE: T2.5 < T2 = FALSE<br/>Callback is VALID

    BE->>C: SMS: New cart ready
```

---

## 9. Deployment Architecture

Infrastructure view:

```mermaid
graph TB
    subgraph "Internet"
        USERS[Customers<br/>SMS/Facebook/Instagram]
        ADMIN_USER[Restaurant Admins<br/>Dashboard]
    end

    subgraph "Edge Layer"
        VERCEL[Vercel Edge Network<br/>Next.js Frontend]
        TWILIO_GW[Twilio Gateway]
        META_GW[Meta Webhooks]
    end

    subgraph "Compute Layer"
        subgraph "Vercel Functions"
            API[API Routes<br/>Serverless]
        end

        subgraph "Railway/Render"
            EXPRESS[Express Server<br/>State Machine]
            WORKER[Background Worker<br/>Timeout Handler]
        end

        subgraph "Modal.com"
            MODAL[Playwright Agent<br/>Serverless Container]
        end
    end

    subgraph "Data Layer"
        SUPABASE[(Supabase<br/>PostgreSQL + Auth)]
    end

    subgraph "External APIs"
        OPENROUTER[OpenRouter<br/>Claude Haiku]
        ANTHROPIC[Anthropic<br/>Claude Haiku Direct]
        TOAST[Toast POS Sites]
        STRIPE[Stripe<br/>Billing]
    end

    USERS --> TWILIO_GW
    USERS --> META_GW
    ADMIN_USER --> VERCEL

    TWILIO_GW --> EXPRESS
    META_GW --> VERCEL
    VERCEL --> API
    API --> EXPRESS

    EXPRESS --> SUPABASE
    EXPRESS --> OPENROUTER
    EXPRESS --> MODAL

    MODAL --> ANTHROPIC
    MODAL --> TOAST

    WORKER --> SUPABASE
    VERCEL --> STRIPE

    style EXPRESS fill:#4ecdc4
    style MODAL fill:#ff6b6b
```

---

## 10. Security Architecture

Payment and callback security:

```mermaid
flowchart TB
    subgraph "Cryptographic Security"
        RSA[RSA-2048 Encryption]
        OAEP[OAEP Padding + SHA-256]

        RSA --> |Per-session keypair| OAEP
    end

    subgraph "Callback Security"
        HMAC[HMAC-SHA256 Signature]
        TS[Timestamp Verification<br/>Max 10 min age]
        STALE[Stale Session Detection]

        HMAC --> TS
        TS --> STALE
    end

    subgraph "Data Protection"
        MASK[Card Number Masking<br/>Show last 4 only]
        LOG[Sanitized Logging<br/>No sensitive patterns]
        TTL[24-hour Data Retention]
    end

    subgraph "Environment Isolation"
        MODAL_ENV[Modal.com Secrets<br/>Private key storage]
        ENV_VAR[Environment Variables<br/>API keys encrypted]
    end

    style RSA fill:#e8f5e9
    style HMAC fill:#fff3e0
    style MASK fill:#fce4ec
    style MODAL_ENV fill:#e3f2fd
```

---

## Diagram Rendering Notes

These diagrams are written in Mermaid syntax and can be rendered in:

- **GitHub/GitLab:** Automatic rendering in markdown files
- **VS Code:** Mermaid extension or built-in preview
- **Notion:** Paste as code block with `mermaid` language
- **Obsidian:** Native Mermaid support
- **Online:** https://mermaid.live/ for editing and export

### Export Options

1. **PNG/SVG:** Use mermaid.live or Mermaid CLI
2. **PDF:** Print from browser after rendering
3. **Editable:** Diagrams are code, version control friendly

---

**Document Prepared For:** Patent Application
**Diagram Format:** Mermaid (text-based, version-controllable)
**Total Diagrams:** 10
