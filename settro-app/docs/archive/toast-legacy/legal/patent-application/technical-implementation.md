# Settro Technical Implementation Specification
## Patent Application Documentation

**Version:** 1.0
**Date:** February 2026
**Classification:** Technical Specification for Patent Claims

---

# Page 1: System Architecture

## 1.1 Three-Tier Architecture Overview

Settro implements a distributed three-tier architecture for AI-powered restaurant ordering:

| Tier | Technology | Location | Function |
|------|------------|----------|----------|
| **Backend** | Node.js/Express | `src/` | Webhooks, state machine, orchestration |
| **Frontend** | Next.js 14 | `web/` | Dashboard, payment forms, admin panel |
| **Browser Agent** | Python/Playwright | `agent/` | POS automation on Modal.com |

### Key Architectural Files

| Component | File Path | Size |
|-----------|-----------|------|
| State Machine | `src/services/state-machine.js` | 5,883 lines |
| Order Orchestrator | `src/services/order-orchestrator.js` | 689 lines |
| Modal Client | `src/services/modal-client.js` | 400 lines |
| Toast Automation | `agent/toast_deterministic.py` | 1,500+ lines |
| Payment Handler | `agent/toast_payment_deterministic.py` | 700+ lines |

## 1.2 Conversation State Machine (19 States)

The system implements a **deterministic 19-state conversation orchestrator** defined in `src/services/state-machine.js` (lines 19-41):

```javascript
// State timeout configurations (in minutes)
const STATE_TIMEOUTS = {
  WAITING_MISSEDCALL_YN: 20,
  WAITING_GREETING_YN: 20,
  WAITING_REORDER_YN: 20,
  WAITING_PICKUP_INTENT: 20,
  WAITING_LINK_CLICK: 120,
  WAITING_NAME: 25,
  WAITING_DONE: 25,
  WAITING_FULFILLMENT_CHOICE: 20,
  WAITING_DELIVERY_ADDRESS: 20,
  WAITING_REORDER_CONFIRM: 20,
  WAITING_ORDER_DETAILS: 30,      // Customer describing order
  WAITING_ORDER_CONFIRM: 30,      // Pre-confirmation before agent
  PROCESSING_ORDER: 10,           // Agent building cart
  WAITING_CART_CONFIRM: 30,       // Customer confirms cart
  WAITING_MODIFICATION: 30,       // Customer wants changes
  WAITING_PAYMENT: 15,            // Payment form submission
  PLACING_ORDER: 5,               // Agent completing checkout
  WAITING_VERIFICATION_CODE: 5,   // 2FA code entry
};
```

### State Transition Flow for AI Ordering

```
IDLE
  ├─→ WAITING_FULFILLMENT_CHOICE (user indicates order intent)
  │     ├─→ WAITING_DELIVERY_ADDRESS (if delivery)
  │     └─→ WAITING_ORDER_DETAILS (if pickup)
  │
  ├─→ WAITING_ORDER_DETAILS (customer describes order in free text)
  │     └─→ WAITING_ORDER_CONFIRM (pre-match successful)
  │           └─→ PROCESSING_ORDER (customer confirms, agent spawns)
  │
  ├─→ PROCESSING_ORDER (agent building cart)
  │     └─→ WAITING_CART_CONFIRM (cart_ready callback)
  │           ├─→ WAITING_PAYMENT (customer confirms cart)
  │           └─→ PROCESSING_ORDER (customer says CHANGE)
  │
  ├─→ WAITING_PAYMENT (payment form link sent)
  │     └─→ PLACING_ORDER (payment submitted)
  │           ├─→ WAITING_VERIFICATION_CODE (if 2FA needed)
  │           └─→ IDLE (order_complete callback)
  │
  └─→ WAITING_VERIFICATION_CODE (2FA)
        └─→ PLACING_ORDER (code entered)
```

## 1.3 Multi-Channel Message Unification

The system unifies three messaging channels into a single conversation flow:

| Channel | Webhook Handler | Message Sender |
|---------|-----------------|----------------|
| SMS | `src/routes/sms.js` | `src/services/sms.js` |
| Facebook Messenger | `web/src/app/api/webhooks/facebook/route.ts` | `src/services/facebook-messenger.js` |
| Instagram DM | `web/src/app/api/webhooks/instagram/route.ts` | `src/services/instagram-dm.js` |

### Channel Abstraction Layer

State machine handlers use unified methods:

```javascript
// Unified message sending (state-machine.js)
async function sendToChannel(channel, recipient, message, restaurantConfig) {
  switch (channel) {
    case 'sms':
      return sendSms(recipient, message, restaurantConfig);
    case 'facebook':
      return sendFacebookTextMessage(recipient, message, restaurantConfig);
    case 'instagram':
      return sendInstagramDirectMessage(recipient, message, restaurantConfig);
  }
}
```

## 1.4 Data Flow Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         CUSTOMER INTERACTION                             │
├─────────────────────────────────────────────────────────────────────────┤
│  SMS (Twilio)  │  Facebook Messenger  │  Instagram DM                   │
└───────┬────────────────┬───────────────────────┬────────────────────────┘
        │                │                       │
        ▼                ▼                       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         BACKEND SERVICES                                 │
├─────────────────────────────────────────────────────────────────────────┤
│  Webhook Handler → State Machine → AI Classification → Order Orchestrator│
│                         │                                    │          │
│                         │ (Intent, YesNo, Name, Sentiment)   │          │
│                         ▼                                    ▼          │
│                   Order Matcher ──────────────────→ Modal Client        │
│                   (Pre-match to menu)              (Spawn agent)        │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      MODAL.COM AGENT ENVIRONMENT                         │
├─────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐    ┌──────────────────┐    ┌───────────────────┐  │
│  │  Order Parser   │ →  │ Toast Automation │ →  │ Payment Handler   │  │
│  │  (Claude Haiku) │    │ (Deterministic)  │    │ (Deterministic)   │  │
│  └─────────────────┘    └──────────────────┘    └───────────────────┘  │
│                                │                          │             │
│                                ▼                          ▼             │
│                         ┌─────────────────────────────────────────┐    │
│                         │           TOAST POS WEBSITE             │    │
│                         │  (order.toasttab.com/online/...)        │    │
│                         └─────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────────┘
```

---

# Page 2: Zero-Knowledge Payment Architecture

## 2.1 Core Innovation: AI-Payment Cryptographic Isolation

The system implements cryptographic isolation ensuring the AI language model **never receives payment credentials in any form** (plaintext or encrypted). This is achieved through:

1. **Per-session RSA-2048 keypair generation**
2. **Browser-side encryption using RSA-OAEP + SHA-256**
3. **Agent-side decryption in isolated Modal.com environment**
4. **Deterministic form filling without AI involvement**

### Security Guarantee

| Component | Sees Card Data? | Reason |
|-----------|-----------------|--------|
| Customer Browser | Yes (plaintext) | User input |
| Payment Form | Yes (for encryption) | Encrypts immediately |
| Backend Database | No (encrypted only) | Stores ciphertext |
| AI Language Model | **Never** | Processes conversation, not payment |
| Modal Agent | Yes (decrypted) | Isolated environment, fills form |
| Toast POS | Yes (via form) | Payment processor |

## 2.2 RSA Keypair Generation

Each order session generates a unique RSA-2048 keypair. The private key exists **only** in the Modal.com agent environment.

**Implementation:** `src/services/modal-client.js`

```javascript
// RSA keypair is generated when spawning the agent
// Public key stored in orders.encryption_public_key
// Private key passed ONLY to Modal agent environment
```

## 2.3 Browser-Side Encryption

**Implementation:** `web/src/app/pay/[token]/page.tsx`

The payment form encrypts card data in the customer's browser using the Web Crypto API:

```javascript
// Customer enters card → encrypted with RSA-OAEP before leaving browser
// Uses public key retrieved from backend
// Encrypted payload sent to backend via HTTPS POST
```

### Encryption Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    PAYMENT FORM (Customer's Browser)                     │
├─────────────────────────────────────────────────────────────────────────┤
│  1. Customer enters: card_number, expiry, cvv, zip                      │
│  2. Fetch public key: GET /api/pay/[token] → encryption_public_key      │
│  3. Encrypt payload: RSA-OAEP with SHA-256                              │
│     └─→ encrypted_card = RSA_Encrypt(public_key, card_data)             │
│  4. Submit: POST /api/pay/[token] → { encrypted_card }                  │
│  5. Card data NEVER leaves browser in plaintext                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## 2.4 Agent-Side Decryption

**Implementation:** `agent/modal_app.py` (lines 758-774)

```python
# RSA decryption in Modal agent environment
private_key = serialization.load_pem_private_key(
    encryption_private_key.encode(), password=None, backend=default_backend()
)
encrypted_bytes = base64.b64decode(encrypted_card)
decrypted = private_key.decrypt(
    encrypted_bytes,
    padding.OAEP(
        mgf=padding.MGF1(algorithm=hashes.SHA256()),
        algorithm=hashes.SHA256(),
        label=None,
    ),
)
payment_data = json.loads(decrypted.decode("utf-8"))
```

### Key Technical Details

| Parameter | Value | Purpose |
|-----------|-------|---------|
| Algorithm | RSA-2048 | Asymmetric encryption |
| Padding | OAEP | Optimal Asymmetric Encryption Padding |
| Hash | SHA-256 | Used in OAEP padding |
| Key Lifetime | Single order | Destroyed after checkout |

## 2.5 Deterministic Payment Form Filling

**Implementation:** `agent/toast_payment_deterministic.py`

After decryption, the agent fills Toast's checkout form using **hardcoded selectors** — no AI involvement:

```python
class ToastCheckoutSelectors:
    # Contact fields
    email_input = '#yourInfoEmail, input[name="yourInfoEmail"]'
    phone_input = '#yourInfoPhone, input[name="yourInfoPhone"]'
    first_name_input = '#yourInfoFirstName'
    last_name_input = '#yourInfoLastName'

    # Payment iframe (Stripe)
    payment_iframe = 'iframe#toast-checkout'
    iframe_card_number = 'input[name="cardNumber"]'
    iframe_card_expiry = 'input[name="cardExpiry"]'
    iframe_card_cvc = 'input[name="cardCvc"]'
    iframe_billing_zip = 'input[name="postalCode"]'

    # Submission
    submit_button = '[data-testid="basicSubmitButton"]'
```

## 2.6 Payment Isolation Sequence Diagram

```
Customer          Payment Form       Backend         Modal Agent        Toast
   │                   │               │                 │                │
   │ Enter card data   │               │                 │                │
   │──────────────────▶│               │                 │                │
   │                   │               │                 │                │
   │                   │ Fetch pubkey  │                 │                │
   │                   │──────────────▶│                 │                │
   │                   │◀──────────────│                 │                │
   │                   │               │                 │                │
   │                   │ Encrypt (RSA) │                 │                │
   │                   │───────────────│                 │                │
   │                   │               │                 │                │
   │                   │ Submit encrypted               │                │
   │                   │──────────────▶│                 │                │
   │                   │               │                 │                │
   │                   │               │ Signal: payment_received        │
   │                   │               │────────────────▶│                │
   │                   │               │                 │                │
   │                   │               │                 │ Decrypt (RSA)  │
   │                   │               │                 │───────────────▶│
   │                   │               │                 │                │
   │                   │               │                 │ Fill form      │
   │                   │               │                 │───────────────▶│
   │                   │               │                 │                │
   │                   │               │                 │◀───────────────│
   │                   │               │                 │ Confirmation   │
```

---

# Page 3: Deterministic Browser Automation

## 3.1 Core Innovation: AI-Deterministic Hybrid Architecture

The system implements a **strict separation** between AI interpretation and UI execution:

| Layer | Responsibility | Technology | AI Involved? |
|-------|----------------|------------|--------------|
| **Interpretation** | Parse natural language to structured items | Claude Haiku | Yes |
| **Execution** | Interact with Toast POS UI | Playwright + Hardcoded Selectors | **No** |

### Why This Matters

- **Reliability:** Hardcoded selectors never hallucinate or guess
- **Auditability:** Every UI action is deterministic and logged
- **Speed:** Single LLM call for interpretation, no retry loops
- **Security:** AI never controls payment-related UI

## 3.2 ToastSelectors Class

**Implementation:** `agent/toast_deterministic.py` (lines 83-154)

```python
@dataclass
class ToastSelectors:
    """All Toast selectors in one place - the single source of truth."""

    # Cookie consent
    cookie_accept = '#onetrust-accept-btn-handler'
    cookie_banner = '#onetrust-banner-sdk'

    # Scheduling modal
    schedule_banner = "button.fulfillmentWarningBanner"
    schedule_modal = '.orderTimingModal, [data-testid="order-timing-modal"]'
    schedule_confirm = '.orderTimingModal button:has-text("Confirm")'

    # Search
    search_input = '[data-testid="oo-search-input"]'
    search_clear = '.searchClearIcon'

    # Menu navigation
    menu_item_card = '[data-testid="menu-item-card"]'
    menu_item_link = '[data-testid^="add-to-cart-"]'

    # Item modal
    item_modal = '.itemModal, [role="dialog"]:not(#onetrust-banner-sdk)'
    required_section_header = '.modifierGroupHeader:has-text("Required")'
    modifier_label = 'label'
    add_to_cart = 'button:has-text("Add to Cart")'

    # Cart
    cart_button = 'button[aria-label*="Cart with"]'
    checkout_button = 'button:has-text("Checkout")'

    # Store status
    closed_banner = '.closedBanner, [data-testid="store-closed-banner"]'
    time_slot_button = '.timeSlot, [data-testid*="time-slot"]'
```

### Selector Count: 40+ hardcoded CSS selectors

## 3.3 Order Item Data Structure

**Implementation:** `agent/toast_deterministic.py` (lines 32-51)

```python
@dataclass
class OrderItem:
    """Represents a single item to order."""
    name: str
    quantity: int = 1
    modifiers: List[str] = field(default_factory=list)
    nested_modifiers: List[NestedModifierSelection] = field(default_factory=list)
    notes: str = ""
    parent_item: str = ""  # For items under categories
    is_modifier_item: bool = False
```

## 3.4 Deterministic Execution Flow

```python
class ToastDeterministicFlow:
    """
    Executes a fully deterministic ordering flow on Toast.
    No LLM calls during execution - only hardcoded Playwright actions.
    """

    async def add_item_to_cart(self, item: OrderItem):
        # 1. Search for item (hardcoded selector)
        await self.page.fill(self.sel.search_input, item.name)

        # 2. Click item card (hardcoded selector)
        card = self.page.locator(self.sel.menu_item_card).filter(has_text=item.name)
        await card.click()

        # 3. Wait for modal (hardcoded selector)
        await self.page.wait_for_selector(self.sel.item_modal)

        # 4. Select required modifiers (hardcoded selector)
        for modifier in item.modifiers:
            label = self.page.locator(self.sel.modifier_label).filter(has_text=modifier)
            await label.click()

        # 5. Add to cart (hardcoded selector)
        await self.page.click(self.sel.add_to_cart)
```

## 3.5 Stale Callback Detection

**Implementation:** `src/services/order-orchestrator.js` (lines 322-364)

When customers modify orders, the system spawns new agents while old agents may still be running. Stale callback detection prevents race conditions:

```javascript
async handleAgentCallback(orderId, callbackType, data, signature, timestamp) {
  // Verify HMAC signature
  if (!this.verifyCallbackSignature(orderId, timestamp, signature)) {
    throw new Error('Invalid callback signature');
  }

  // Check for recently cancelled sessions
  const sessionCheck = await query(`
    SELECT COUNT(*) as cancelled_count
    FROM agent_sessions
    WHERE order_id = $1
      AND status = 'cancelled'
      AND completed_at > NOW() - INTERVAL '5 minutes'
  `, [orderId]);

  // Check running sessions
  const runningCheck = await query(`
    SELECT COUNT(*) as running_count
    FROM agent_sessions
    WHERE order_id = $1 AND status = 'running'
  `, [orderId]);

  // If cancelled + running sessions exist, check timestamp
  if (cancelledCount > 0 && runningCount > 0) {
    const latestSession = await query(`
      SELECT started_at FROM agent_sessions
      WHERE order_id = $1 AND status = 'running'
      ORDER BY started_at DESC LIMIT 1
    `, [orderId]);

    const latestStartedAt = new Date(latestSession.rows[0].started_at);
    const callbackTs = new Date(timestamp);

    // Reject if callback is from before latest session
    if (callbackTs < latestStartedAt) {
      console.log(`Ignoring stale callback - newer session exists`);
      return { action: 'ignored', reason: 'stale_session' };
    }
  }
  // ... handle callback
}
```

### Stale Callback Flow

```
Customer: "CHANGE the order"
    │
    ▼
┌───────────────────────────────────────────────────────────────┐
│  1. Backend marks old agent session as 'cancelled'            │
│  2. Backend spawns NEW agent session with modification        │
│  3. Old agent may still be running in Modal container         │
└───────────────────────────────────────────────────────────────┘
    │
    ▼
┌───────────────────────────────────────────────────────────────┐
│  OLD AGENT sends cart_ready callback                          │
│  │                                                            │
│  ▼                                                            │
│  Backend checks: Is callback.timestamp < new_session.start?   │
│  │                                                            │
│  ├─→ YES: Ignore callback (stale)                             │
│  └─→ NO: Process callback (valid)                             │
└───────────────────────────────────────────────────────────────┘
```

## 3.6 Summary: AI vs. Deterministic Responsibilities

| Task | AI (Claude Haiku) | Deterministic Code |
|------|-------------------|-------------------|
| Parse "2 lamb kebabs extra spicy" | ✅ | |
| Click menu item card | | ✅ |
| Select modifier checkbox | | ✅ |
| Extract cart total from screenshot | ✅ | |
| Fill payment form fields | | ✅ |
| Click checkout button | | ✅ |
| Detect if store is closed | | ✅ |

---

## Appendix: File Reference Summary

| File | Lines | Key Contents |
|------|-------|--------------|
| `src/services/state-machine.js` | 5,883 | 19-state orchestrator, timeout configs |
| `src/services/order-orchestrator.js` | 689 | Order lifecycle, stale callback detection (322-364) |
| `src/services/modal-client.js` | 400 | RSA keypair generation, agent spawn |
| `agent/modal_app.py` | 1,200+ | Modal deployment, RSA decryption (758-774) |
| `agent/toast_deterministic.py` | 1,500+ | ToastSelectors (83-154), deterministic flow |
| `agent/toast_payment_deterministic.py` | 700+ | Payment form selectors, deterministic checkout |
| `web/src/app/pay/[token]/page.tsx` | 300+ | Browser-side RSA encryption |
| `web/src/lib/pci-compliance.ts` | 270+ | PCI utilities, card masking |

---

**Document Prepared For:** Patent Application
**Technical Accuracy:** Verified against codebase February 2026
**Confidentiality:** Contains proprietary implementation details
