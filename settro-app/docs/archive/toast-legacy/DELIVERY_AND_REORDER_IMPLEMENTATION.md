# Delivery Support & Smart Reorder Implementation Plan

## Overview

This document outlines the complete implementation plan for:
1. **Delivery Support** - Allow restaurants that offer delivery to accept delivery orders via SMS
2. **Smart Reorder** - Returning customers can quickly reorder their last order with a single confirmation

### Design Principles
- **Minimize SMS messages** - Each message costs money; optimize the conversation flow
- **Production-ready** - Complete, unambiguous logic with all edge cases handled
- **Backward compatible** - Existing pickup-only restaurants continue working unchanged

---

## Part 1: Database Schema Changes

### 1.1 Update `order_type` Enum
```sql
-- Add 'delivery' to the order_type enum
ALTER TYPE order_type ADD VALUE 'delivery';
```

### 1.2 Add Columns to `restaurants` Table
```sql
ALTER TABLE restaurants ADD COLUMN fulfillment_modes TEXT[] DEFAULT ARRAY['pickup'];
-- Possible values: ['pickup'], ['delivery'], ['pickup', 'delivery']
-- Scraped during onboarding from Toast page

ALTER TABLE restaurants ADD COLUMN delivery_fee_cents INTEGER;
-- Scraped from Toast, null if no fee or unknown

ALTER TABLE restaurants ADD COLUMN delivery_minimum_cents INTEGER;
-- Scraped from Toast, null if no minimum or unknown

ALTER TABLE restaurants ADD COLUMN delivery_radius_miles NUMERIC(4,1);
-- Optional: scraped if available
```

### 1.3 Add Columns to `orders` Table
```sql
ALTER TABLE orders ADD COLUMN fulfillment_type TEXT DEFAULT 'pickup' CHECK (fulfillment_type IN ('pickup', 'delivery'));

ALTER TABLE orders ADD COLUMN delivery_address TEXT;
-- Full address string: "123 Main St, Apt 2B, Rochester, NY 14618"

ALTER TABLE orders ADD COLUMN delivery_address_validated BOOLEAN DEFAULT FALSE;
-- True if address was validated by Toast (agent entered it successfully)

ALTER TABLE orders ADD COLUMN delivery_instructions TEXT;
-- "Leave at door", "Call when arriving", etc.
```

### 1.4 Add Columns to `contacts` Table
```sql
ALTER TABLE contacts ADD COLUMN saved_delivery_address TEXT;
-- Most recent validated delivery address for this contact

ALTER TABLE contacts ADD COLUMN saved_delivery_instructions TEXT;
-- Most recent delivery instructions
```

### 1.5 Update `conversation_state` Enum
```sql
ALTER TYPE conversation_state ADD VALUE 'WAITING_FULFILLMENT_CHOICE';
-- New state: waiting for customer to choose pickup or delivery

ALTER TYPE conversation_state ADD VALUE 'WAITING_DELIVERY_ADDRESS';
-- New state: waiting for customer to provide delivery address
```

### 1.6 Update `order_type` Enum for Contacts
```sql
-- Current enum only has 'pickup', add 'delivery'
ALTER TYPE order_type ADD VALUE 'delivery';
```

---

## Part 2: Onboarding - Fulfillment Mode Detection

### 2.1 New Scraper Function: `detectFulfillmentModes`

**Location:** `/src/services/ordering-menu-scraper.js`

**Purpose:** During onboarding (Step 4), after the Toast URL is entered, scrape the page to detect if delivery is available.

```javascript
/**
 * Detect available fulfillment modes from a Toast ordering page.
 *
 * @param {string} orderingUrl - The Toast ordering URL
 * @returns {Promise<{modes: string[], deliveryFee: number|null, deliveryMinimum: number|null}>}
 */
export async function detectFulfillmentModes(orderingUrl) {
  const content = await fetchOrderingPage(orderingUrl);

  const systemPrompt = `You are an expert at analyzing restaurant ordering pages. Determine what fulfillment options are available.`;

  const userPrompt = `Analyze this ordering page text and determine:
1. Does this restaurant offer PICKUP? (Look for "pickup", "pick up", "takeout", "to go")
2. Does this restaurant offer DELIVERY? (Look for "delivery", "deliver", address input fields)
3. If delivery exists, what is the delivery fee? (e.g., "$4.99 delivery fee")
4. If delivery exists, what is the minimum order amount? (e.g., "$15 minimum")

Return JSON only:
{
  "has_pickup": true,
  "has_delivery": false,
  "delivery_fee_cents": null,
  "delivery_minimum_cents": null,
  "confidence": 0.9
}

Page text:
${content}`;

  const result = await generateJSONCompletion(systemPrompt, userPrompt, {
    maxTokens: 200,
    temperature: 0.2,
  });

  const modes = [];
  if (result.has_pickup) modes.push('pickup');
  if (result.has_delivery) modes.push('delivery');

  return {
    modes: modes.length > 0 ? modes : ['pickup'], // Default to pickup if detection fails
    deliveryFee: result.delivery_fee_cents,
    deliveryMinimum: result.delivery_minimum_cents,
  };
}
```

### 2.2 Update Onboarding Step 4 API

**Location:** `/src/routes/onboarding.js` (or web API route)

When `ordering_url` is saved, trigger fulfillment detection:

```javascript
// After saving ordering_url
if (orderingUrl && isToastTabUrl(orderingUrl)) {
  try {
    const { modes, deliveryFee, deliveryMinimum } = await detectFulfillmentModes(orderingUrl);

    await query(`
      UPDATE restaurants
      SET fulfillment_modes = $1,
          delivery_fee_cents = $2,
          delivery_minimum_cents = $3,
          ordering_site_type = 'toast'
      WHERE id = $4
    `, [modes, deliveryFee, deliveryMinimum, restaurantId]);
  } catch (error) {
    console.error('Fulfillment detection failed:', error);
    // Default to pickup-only on failure
    await query(`
      UPDATE restaurants
      SET fulfillment_modes = ARRAY['pickup'],
          ordering_site_type = 'toast'
      WHERE id = $1
    `, [restaurantId]);
  }
}
```

---

## Part 3: State Machine Changes

### 3.1 New State Timeouts

**Location:** `/src/services/state-machine.js`

```javascript
const STATE_TIMEOUTS_MINUTES = {
  // ... existing states ...
  WAITING_FULFILLMENT_CHOICE: 10, // 10 min to choose pickup or delivery
  WAITING_DELIVERY_ADDRESS: 15,   // 15 min to provide address
};
```

### 3.2 Updated Initial Message Flow

**Current flow:**
```
Missed Call → "Would you like to order for pickup? (Yes/No)" → WAITING_MISSEDCALL_YN
```

**New flow for restaurants with both pickup AND delivery:**
```
Missed Call → Check if contact has previous order →
  - If has previous order: "Hi! Would you like to reorder [last order summary] for [pickup/delivery]? (Yes/No/New)"
    → WAITING_REORDER_YN
  - If no previous order: "Hi! Would you like to place an order for pickup or delivery?"
    → WAITING_FULFILLMENT_CHOICE
```

**New flow for pickup-only restaurants:**
```
Missed Call → Check if contact has previous order →
  - If has previous order: "Hi! Would you like to reorder [last order summary] for pickup? (Yes/No/New)"
    → WAITING_REORDER_YN
  - If no previous order: "Hi! Would you like to order for pickup? (Yes/No)"
    → WAITING_MISSEDCALL_YN (unchanged)
```

### 3.3 Message Templates

```javascript
const MESSAGES = {
  // For restaurants with BOTH pickup and delivery (no previous order)
  FULFILLMENT_CHOICE: (restaurantName) =>
    `Hi, this is ${restaurantName}! Would you like to place an order for pickup or delivery?`,

  // For pickup-only restaurants (no previous order) - EXISTING
  PICKUP_ONLY: (restaurantName) =>
    `Hi, this is ${restaurantName}! Sorry we missed your call. Would you like to order for pickup over text? (Yes/No)`,

  // Reorder prompt - pickup only restaurant
  REORDER_PICKUP: (restaurantName, orderSummary) =>
    `Hi, this is ${restaurantName}! Would you like to reorder your last order (${orderSummary}) for pickup?\n\nReply YES to reorder, or NEW to start a new order.`,

  // Reorder prompt - restaurant with delivery, last order was pickup
  REORDER_WITH_DELIVERY_OPTION: (restaurantName, orderSummary, lastFulfillment) =>
    `Hi, this is ${restaurantName}! Would you like to reorder your last order (${orderSummary}) for ${lastFulfillment}?\n\nReply YES to reorder, DELIVERY/PICKUP to change, or NEW for a new order.`,

  // Ask for delivery address
  ASK_DELIVERY_ADDRESS: (hasSavedAddress, savedAddress) =>
    hasSavedAddress
      ? `Got it! Delivery to ${savedAddress}?\n\nReply YES to confirm, or send your full delivery address.`
      : `Please send your full delivery address (street, city, state, zip).`,

  // Delivery fee/minimum warning
  DELIVERY_INFO: (fee, minimum, currentTotal) => {
    const parts = [];
    if (fee) parts.push(`$${(fee/100).toFixed(2)} delivery fee`);
    if (minimum && currentTotal < minimum) {
      parts.push(`$${(minimum/100).toFixed(2)} minimum order (you have $${(currentTotal/100).toFixed(2)})`);
    }
    return parts.length > 0 ? `Note: ${parts.join(', ')}.` : '';
  },

  // Ask for delivery instructions (optional, combined with address confirmation)
  CONFIRM_ADDRESS: (address) =>
    `Delivering to: ${address}\n\nAny delivery instructions? (e.g., "Leave at door") Or reply OK to continue.`,

  // Address validation failed
  ADDRESS_INVALID: () =>
    `Sorry, that address isn't in the delivery area. Would you like to switch to pickup instead? (Yes/No)`,
};
```

### 3.4 Handler: `handleMissedCall` (Updated)

```javascript
async function handleMissedCall(restaurant, contact, conversation, callSid) {
  // Check if AI ordering is enabled
  if (!isAIOrderingEnabled(restaurant)) {
    // Use existing non-AI flow
    return handleNonAIOrderMissedCall(restaurant, contact, conversation, callSid);
  }

  const hasBothModes = restaurant.fulfillment_modes?.includes('pickup') &&
                       restaurant.fulfillment_modes?.includes('delivery');
  const hasDeliveryOnly = restaurant.fulfillment_modes?.length === 1 &&
                          restaurant.fulfillment_modes[0] === 'delivery';

  // Check for previous completed order
  const lastOrder = await getLastCompletedOrder(contact.id);

  if (lastOrder) {
    // REORDER FLOW
    const orderSummary = formatOrderSummaryShort(lastOrder.cart_summary);
    const lastFulfillment = lastOrder.fulfillment_type || 'pickup';

    let message;
    if (hasBothModes) {
      message = MESSAGES.REORDER_WITH_DELIVERY_OPTION(restaurant.name, orderSummary, lastFulfillment);
    } else {
      message = MESSAGES.REORDER_PICKUP(restaurant.name, orderSummary);
    }

    await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: message, ... });
    await transitionState(conversation.id, 'WAITING_REORDER_YN');

    return { action: 'reorder_prompt_sent', lastOrderId: lastOrder.id };
  }

  // NEW ORDER FLOW
  if (hasBothModes || hasDeliveryOnly) {
    // Ask pickup or delivery
    const message = MESSAGES.FULFILLMENT_CHOICE(restaurant.name);
    await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: message, ... });
    await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');

    return { action: 'fulfillment_choice_sent' };
  } else {
    // Pickup only - use existing flow
    const message = MESSAGES.PICKUP_ONLY(restaurant.name);
    await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: message, ... });
    await transitionState(conversation.id, 'WAITING_MISSEDCALL_YN');

    return { action: 'pickup_prompt_sent' };
  }
}
```

### 3.5 New Handler: `handleFulfillmentChoiceResponse`

```javascript
async function handleFulfillmentChoiceResponse(restaurant, contact, conversation, message) {
  const classification = await classifyFulfillmentChoice(message);
  // classification: { choice: 'pickup' | 'delivery' | 'unclear', confidence: number }

  if (classification.choice === 'pickup') {
    // Proceed to order details
    await query(`UPDATE contacts SET last_order_type = 'pickup' WHERE id = $1`, [contact.id]);

    // Create pending order with fulfillment_type = 'pickup'
    const orderId = await createPendingOrder(restaurant, contact, conversation, 'pickup');

    const message = `Great! What would you like to order for pickup?`;
    await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: message, ... });
    await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');

    return { action: 'pickup_selected', orderId };
  }

  if (classification.choice === 'delivery') {
    await query(`UPDATE contacts SET last_order_type = 'delivery' WHERE id = $1`, [contact.id]);

    // Check if contact has saved address
    if (contact.saved_delivery_address) {
      const message = MESSAGES.ASK_DELIVERY_ADDRESS(true, contact.saved_delivery_address);
      await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: message, ... });
    } else {
      const message = MESSAGES.ASK_DELIVERY_ADDRESS(false, null);
      await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: message, ... });
    }

    await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
    return { action: 'delivery_selected_awaiting_address' };
  }

  // Unclear response - ask again once, then escalate
  const message = `Please reply with PICKUP or DELIVERY to let us know how you'd like your order.`;
  await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: message, ... });

  return { action: 'fulfillment_unclear' };
}
```

### 3.6 New Handler: `handleDeliveryAddressResponse`

```javascript
async function handleDeliveryAddressResponse(restaurant, contact, conversation, message) {
  const trimmed = message.trim().toLowerCase();

  // Check if confirming saved address
  if (contact.saved_delivery_address && (trimmed === 'yes' || trimmed === 'y' || trimmed === 'ok')) {
    // Use saved address
    return await proceedWithDeliveryAddress(restaurant, contact, conversation, contact.saved_delivery_address);
  }

  // Parse the address
  const addressValidation = await validateDeliveryAddress(message);
  // addressValidation: { isValid: boolean, normalizedAddress: string, confidence: number }

  if (!addressValidation.isValid) {
    const msg = `I couldn't understand that address. Please send your full address like: 123 Main St, Rochester, NY 14618`;
    await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: msg, ... });
    return { action: 'address_unclear' };
  }

  return await proceedWithDeliveryAddress(restaurant, contact, conversation, addressValidation.normalizedAddress);
}

async function proceedWithDeliveryAddress(restaurant, contact, conversation, address) {
  // Create pending order with delivery info
  const orderId = await createPendingOrder(restaurant, contact, conversation, 'delivery', address);

  // Save address to contact for future orders
  await query(`
    UPDATE contacts SET saved_delivery_address = $1, updated_at = NOW() WHERE id = $2
  `, [address, contact.id]);

  // Ask for delivery instructions (optional) OR go straight to order
  // To minimize messages, combine: ask for order + mention delivery instructions are optional
  const msg = `Delivering to: ${address}\n\nWhat would you like to order? (You can also add delivery instructions like "leave at door" at the end)`;
  await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: msg, ... });
  await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');

  return { action: 'delivery_address_confirmed', orderId };
}
```

### 3.7 Updated Handler: `handleReorderResponse`

```javascript
async function handleReorderResponse(restaurant, contact, conversation, message) {
  const classification = await classifyReorderResponse(message);
  // classification: { intent: 'yes' | 'no' | 'new' | 'pickup' | 'delivery' | 'unclear' }

  const lastOrder = await getLastCompletedOrder(contact.id);
  if (!lastOrder) {
    // Edge case: order was deleted
    return await startNewOrderFlow(restaurant, contact, conversation);
  }

  switch (classification.intent) {
    case 'yes':
      // Reorder with same fulfillment type
      return await startReorder(restaurant, contact, conversation, lastOrder, lastOrder.fulfillment_type);

    case 'pickup':
      // Change to pickup
      return await startReorder(restaurant, contact, conversation, lastOrder, 'pickup');

    case 'delivery':
      // Change to delivery - need address
      if (lastOrder.fulfillment_type === 'delivery' && lastOrder.delivery_address) {
        // Had delivery before, use same address
        return await startReorder(restaurant, contact, conversation, lastOrder, 'delivery', lastOrder.delivery_address);
      }
      // Need to collect address
      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
      const msg = contact.saved_delivery_address
        ? MESSAGES.ASK_DELIVERY_ADDRESS(true, contact.saved_delivery_address)
        : MESSAGES.ASK_DELIVERY_ADDRESS(false, null);
      await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: msg, ... });
      return { action: 'reorder_delivery_needs_address' };

    case 'new':
    case 'no':
      // Start fresh order flow
      return await startNewOrderFlow(restaurant, contact, conversation);

    default:
      // Unclear - try once more
      const clarifyMsg = `Reply YES to reorder, NEW for a new order, or PICKUP/DELIVERY to change how you get it.`;
      await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: clarifyMsg, ... });
      return { action: 'reorder_unclear' };
  }
}

async function startReorder(restaurant, contact, conversation, lastOrder, fulfillmentType, deliveryAddress = null) {
  // Create new order based on previous
  const newOrderId = uuid();
  await query(`
    INSERT INTO orders (
      id, restaurant_id, contact_id, conversation_id,
      order_text, normalized_items, cart_summary,
      fulfillment_type, delivery_address,
      status, reorder_of_id, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10, NOW(), NOW())
  `, [
    newOrderId, restaurant.id, contact.id, conversation.id,
    lastOrder.order_text, lastOrder.normalized_items, lastOrder.cart_summary,
    fulfillmentType, deliveryAddress,
    lastOrder.id
  ]);

  // Spawn agent to rebuild cart
  const sessionId = await spawnModalAgent({
    orderId: newOrderId,
    orderText: lastOrder.order_text,
    previousItems: lastOrder.cart_summary?.items || [],
    fulfillmentType,
    deliveryAddress,
    // ... other params
  });

  await query(`UPDATE orders SET agent_session_id = $1, status = 'processing' WHERE id = $2`, [sessionId, newOrderId]);

  const msg = `Placing your ${fulfillmentType} order now! I'll send the cart summary shortly.`;
  await sendSms({ to: contact.phone_e164, from: restaurant.twilio_number, body: msg, ... });
  await transitionState(conversation.id, 'PROCESSING_ORDER');

  return { action: 'reorder_started', orderId: newOrderId };
}
```

### 3.8 New Classification Function: `classifyFulfillmentChoice`

**Location:** `/execution/classify_fulfillment_choice.js`

```javascript
import { classifyWithAI } from '../src/services/ai.js';

export async function classifyFulfillmentChoice(message) {
  const prompt = `Classify this customer message as their fulfillment preference.

Message: "${message}"

Return JSON:
{
  "choice": "pickup" | "delivery" | "unclear",
  "confidence": 0.0-1.0
}

Examples:
- "pickup" → pickup
- "delivery please" → delivery
- "I'll pick it up" → pickup
- "deliver to my house" → delivery
- "can you deliver" → delivery
- "yes" → unclear (need more context)
- "hello" → unclear`;

  return await classifyWithAI(prompt);
}
```

### 3.9 New Classification Function: `classifyReorderResponse`

**Location:** `/execution/classify_reorder_response.js`

```javascript
export async function classifyReorderResponse(message) {
  const prompt = `Classify this customer's response to a reorder prompt.

Message: "${message}"

Return JSON:
{
  "intent": "yes" | "no" | "new" | "pickup" | "delivery" | "unclear",
  "confidence": 0.0-1.0
}

Meanings:
- "yes" = wants to reorder same as before
- "no" = doesn't want to order
- "new" = wants a new/different order
- "pickup" = wants to change fulfillment to pickup
- "delivery" = wants to change fulfillment to delivery
- "unclear" = can't determine intent

Examples:
- "yes" → yes
- "yeah same thing" → yes
- "no thanks" → no
- "new order" → new
- "something different" → new
- "make it delivery this time" → delivery
- "I'll pick it up" → pickup
- "hello" → unclear`;

  return await classifyWithAI(prompt);
}
```

---

## Part 4: Agent (Modal) Changes

### 4.1 Update `toast_deterministic.py`

**New method: `select_fulfillment_mode`**

```python
async def select_fulfillment_mode(self, mode: str, address: str = None) -> bool:
    """
    Select pickup or delivery on the Toast page.

    Args:
        mode: 'pickup' or 'delivery'
        address: Delivery address (required if mode is 'delivery')

    Returns:
        True if successful, False if failed
    """
    self.log(f"Selecting fulfillment mode: {mode}")

    if mode == 'pickup':
        return await self.ensure_pickup_selected()

    if mode == 'delivery':
        if not address:
            self.log("ERROR: Delivery address required for delivery mode")
            return False

        # Click delivery toggle
        delivery_toggle = self.page.locator(self.sel.delivery_toggle)
        if await delivery_toggle.count() == 0:
            self.log("Delivery toggle not found - restaurant may not support delivery")
            return False

        is_selected = await delivery_toggle.get_attribute("aria-pressed")
        if is_selected != "true":
            await delivery_toggle.click(timeout=3000)
            await self.wait_short()

        self.log("Delivery mode selected")

        # Enter delivery address
        return await self.enter_delivery_address(address)

    return False

async def enter_delivery_address(self, address: str) -> bool:
    """Enter delivery address in Toast's address input."""
    self.log(f"Entering delivery address...")

    # Toast address input selectors (need to verify with actual page)
    address_selectors = [
        'input[placeholder*="address"]',
        'input[placeholder*="Address"]',
        'input[name*="address"]',
        '[data-testid="delivery-address-input"]',
        '.deliveryAddressInput input',
    ]

    address_input = None
    for selector in address_selectors:
        el = self.page.locator(selector).first
        if await el.count() > 0 and await el.is_visible():
            address_input = el
            break

    if not address_input:
        self.log("Could not find address input field")
        return False

    await address_input.clear()
    await address_input.fill(address)
    await self.wait_short()

    # Wait for address validation/autocomplete
    await self.page.wait_for_timeout(1500)

    # Check for address suggestions dropdown and select first if present
    suggestion_selectors = [
        '.addressSuggestion',
        '[data-testid="address-suggestion"]',
        '.pac-item',  # Google Places autocomplete
    ]

    for selector in suggestion_selectors:
        suggestions = self.page.locator(selector)
        if await suggestions.count() > 0:
            await suggestions.first.click()
            self.log("Selected address suggestion")
            await self.wait_short()
            break

    # Verify address was accepted (no error messages)
    error_selectors = [
        '.addressError',
        '[data-testid="address-error"]',
        '.deliveryError',
    ]

    for selector in error_selectors:
        error = self.page.locator(selector)
        if await error.count() > 0 and await error.is_visible():
            error_text = await error.text_content()
            self.log(f"Address error: {error_text}")
            return False

    self.log("Delivery address entered successfully")
    return True
```

### 4.2 Update `run_order` Method

Modify to accept `fulfillment_type` and `delivery_address` parameters:

```python
async def run_order(
    self,
    items: List[Dict[str, Any]],
    fulfillment_type: str = 'pickup',  # NEW
    delivery_address: str = None,       # NEW
) -> Dict[str, Any]:
    """
    Run the full deterministic ordering flow.

    Args:
        items: List of items to add to cart
        fulfillment_type: 'pickup' or 'delivery'
        delivery_address: Required if fulfillment_type is 'delivery'
    """
    # Step 1: Dismiss overlays
    await self.dismiss_overlays()

    # Step 2: Select fulfillment mode (UPDATED)
    if not await self.select_fulfillment_mode(fulfillment_type, delivery_address):
        return {
            'status': 'error',
            'error': f'Failed to select {fulfillment_type} mode' +
                     (f' or address invalid' if fulfillment_type == 'delivery' else ''),
            'screenshots': self.screenshots,
        }

    # Step 3-onwards: unchanged...
```

### 4.3 Update `modal_app.py` Entry Point

Pass fulfillment parameters from the spawn request:

```python
@web_app.post("/order")
async def run_ordering_agent(request: OrderRequest):
    # ... existing code ...

    # Extract fulfillment info from request
    fulfillment_type = request.fulfillment_type or 'pickup'
    delivery_address = request.delivery_address

    # Pass to deterministic flow
    result = await toast_flow.run_order(
        items=parsed_items,
        fulfillment_type=fulfillment_type,
        delivery_address=delivery_address,
    )
```

---

## Part 5: Checkout Flow Updates

### 5.1 Update `toast_payment_deterministic.py`

The checkout page for delivery may have additional fields. Update `fill_contact_info`:

```python
async def fill_contact_info(self, contact: ContactInfo, delivery_instructions: str = None) -> bool:
    """Fill contact info, including delivery instructions if provided."""
    # ... existing code ...

    # If delivery instructions provided, fill that field
    if delivery_instructions:
        instructions_field = self.page.locator(
            'textarea[placeholder*="instruction"], ' +
            'textarea[name*="instruction"], ' +
            'input[placeholder*="instruction"], ' +
            '[data-testid="delivery-instructions"]'
        ).first

        if await instructions_field.count() > 0 and await instructions_field.is_visible():
            await instructions_field.clear()
            await instructions_field.fill(delivery_instructions)
            self.log(f"Filled delivery instructions")
```

---

## Part 6: Order Orchestrator Updates

### 6.1 Update `spawnModalAgent`

**Location:** `/src/services/order-orchestrator.js`

```javascript
async spawnModalAgent(orderId, orderText, restaurantId, {
  previousItems = [],
  fulfillmentType = 'pickup',  // NEW
  deliveryAddress = null,      // NEW
  deliveryInstructions = null, // NEW
} = {}) {
  const restaurant = await this.getRestaurant(restaurantId);

  const payload = {
    order_id: orderId,
    order_text: orderText,
    ordering_url: restaurant.ordering_url,
    restaurant_name: restaurant.name,
    callback_url: `${process.env.BASE_URL}/api/agent-callback`,
    previous_items: previousItems,
    fulfillment_type: fulfillmentType,        // NEW
    delivery_address: deliveryAddress,         // NEW
    delivery_instructions: deliveryInstructions, // NEW
  };

  // ... rest unchanged ...
}
```

### 6.2 Update Order Completion

When order completes, save delivery address to contact if it was validated:

```javascript
async handleOrderComplete(orderId, completionData) {
  const order = await this.getOrder(orderId);

  // ... existing completion logic ...

  // If delivery order with address, save to contact for future reorders
  if (order.fulfillment_type === 'delivery' && order.delivery_address) {
    await query(`
      UPDATE contacts
      SET saved_delivery_address = $1,
          saved_delivery_instructions = $2,
          updated_at = NOW()
      WHERE id = $3
    `, [order.delivery_address, order.delivery_instructions, order.contact_id]);
  }
}
```

---

## Part 7: Helper Functions

### 7.1 `getLastCompletedOrder`

```javascript
async function getLastCompletedOrder(contactId) {
  const result = await query(`
    SELECT
      id, order_text, cart_summary, fulfillment_type,
      delivery_address, delivery_instructions, total_cents,
      completed_at
    FROM orders
    WHERE contact_id = $1
      AND status = 'completed'
    ORDER BY completed_at DESC
    LIMIT 1
  `, [contactId]);

  return result.rows[0] || null;
}
```

### 7.2 `formatOrderSummaryShort`

```javascript
function formatOrderSummaryShort(cartSummary, maxLength = 50) {
  if (!cartSummary?.items?.length) return 'your previous items';

  const items = cartSummary.items;
  let summary = items.map(i => `${i.quantity}x ${i.name}`).join(', ');

  if (summary.length > maxLength) {
    summary = summary.slice(0, maxLength - 3) + '...';
  }

  return summary;
}
```

### 7.3 `validateDeliveryAddress`

```javascript
async function validateDeliveryAddress(addressText) {
  // Use AI to normalize and validate address format
  const result = await generateJSONCompletion(
    'You are an address parser. Extract and normalize US addresses.',
    `Parse this address text into a normalized format.

Input: "${addressText}"

Return JSON:
{
  "isValid": true/false,
  "normalizedAddress": "123 Main St, City, ST 12345",
  "street": "123 Main St",
  "city": "City",
  "state": "ST",
  "zip": "12345",
  "confidence": 0.0-1.0
}

If the text doesn't look like a US address, set isValid to false.`,
    { maxTokens: 150, temperature: 0.1 }
  );

  return result;
}
```

---

## Part 8: Migration Script

**File:** `/src/db/migrations/003_delivery_support.sql`

```sql
-- Migration: Add delivery support

-- 1. Update order_type enum to include delivery
ALTER TYPE order_type ADD VALUE IF NOT EXISTS 'delivery';

-- 2. Add fulfillment columns to restaurants
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS fulfillment_modes TEXT[] DEFAULT ARRAY['pickup'],
  ADD COLUMN IF NOT EXISTS delivery_fee_cents INTEGER,
  ADD COLUMN IF NOT EXISTS delivery_minimum_cents INTEGER,
  ADD COLUMN IF NOT EXISTS delivery_radius_miles NUMERIC(4,1);

-- 3. Add fulfillment columns to orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS fulfillment_type TEXT DEFAULT 'pickup'
    CHECK (fulfillment_type IN ('pickup', 'delivery')),
  ADD COLUMN IF NOT EXISTS delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS delivery_address_validated BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS delivery_instructions TEXT;

-- 4. Add saved delivery info to contacts
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS saved_delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS saved_delivery_instructions TEXT;

-- 5. Add new conversation states
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_FULFILLMENT_CHOICE';
ALTER TYPE conversation_state ADD VALUE IF NOT EXISTS 'WAITING_DELIVERY_ADDRESS';

-- 6. Update existing restaurants to have pickup in fulfillment_modes
UPDATE restaurants
SET fulfillment_modes = ARRAY['pickup']
WHERE fulfillment_modes IS NULL;

-- 7. Update existing orders to have fulfillment_type = 'pickup'
UPDATE orders
SET fulfillment_type = 'pickup'
WHERE fulfillment_type IS NULL;
```

---

## Part 9: Implementation Order

### Phase 1: Database & Foundation
- [ ] Run database migration (Part 8)
- [ ] Update TypeScript types in web app if applicable
- [ ] Add new classification functions (Part 3.8, 3.9)

### Phase 2: Onboarding Detection
- [ ] Implement `detectFulfillmentModes` scraper (Part 2.1)
- [ ] Update onboarding API to detect fulfillment modes (Part 2.2)
- [ ] Test with various Toast URLs

### Phase 3: State Machine - Reorder Flow
- [ ] Add `getLastCompletedOrder` helper (Part 7.1)
- [ ] Add `formatOrderSummaryShort` helper (Part 7.2)
- [ ] Update `handleMissedCall` for reorder detection (Part 3.4)
- [ ] Implement `handleReorderResponse` (Part 3.7)
- [ ] Test reorder flow for pickup-only restaurants

### Phase 4: State Machine - Delivery Flow
- [ ] Add new state timeouts (Part 3.1)
- [ ] Update `handleMissedCall` for fulfillment choice (Part 3.4)
- [ ] Implement `handleFulfillmentChoiceResponse` (Part 3.5)
- [ ] Implement `handleDeliveryAddressResponse` (Part 3.6)
- [ ] Add `validateDeliveryAddress` helper (Part 7.3)
- [ ] Test delivery address collection flow

### Phase 5: Agent Updates
- [ ] Update `toast_deterministic.py` with `select_fulfillment_mode` (Part 4.1)
- [ ] Update `run_order` to accept fulfillment params (Part 4.2)
- [ ] Update `modal_app.py` entry point (Part 4.3)
- [ ] Update `toast_payment_deterministic.py` for delivery instructions (Part 5.1)
- [ ] Test delivery mode selection on Toast

### Phase 6: Integration & Testing
- [ ] Update order orchestrator to pass fulfillment params (Part 6)
- [ ] End-to-end test: new customer pickup order
- [ ] End-to-end test: new customer delivery order
- [ ] End-to-end test: returning customer reorder (same fulfillment)
- [ ] End-to-end test: returning customer reorder (change to delivery)
- [ ] End-to-end test: returning customer new order

### Phase 7: Cleanup
- [ ] Remove debug logging from `toast_payment_deterministic.py`
- [ ] Deploy to Modal
- [ ] Deploy Railway
- [ ] Monitor first live orders

---

## Message Count Analysis

### Current Flow (Pickup Only, New Customer)
1. "Would you like to order for pickup? (Yes/No)" ← BOT
2. "Yes" → CUSTOMER
3. "What would you like to order?" ← BOT
4. "2 chicken basha" → CUSTOMER
5. "Here's your cart... OK/CHANGE?" ← BOT
6. "OK" → CUSTOMER
7. "Payment link..." ← BOT
8. (payment submitted)
9. "Order confirmed!" ← BOT

**Total: 5 bot messages, 3 customer messages = 8 messages**

### New Flow (Delivery, New Customer)
1. "Would you like pickup or delivery?" ← BOT
2. "Delivery" → CUSTOMER
3. "Send your delivery address" ← BOT
4. "123 Main St..." → CUSTOMER
5. "Delivering to X. What would you like to order?" ← BOT
6. "2 chicken basha" → CUSTOMER
7. "Here's your cart... OK/CHANGE?" ← BOT
8. "OK" → CUSTOMER
9. "Payment link..." ← BOT
10. (payment submitted)
11. "Order confirmed!" ← BOT

**Total: 6 bot messages, 4 customer messages = 10 messages (+2 from pickup)**

### Reorder Flow (Returning Customer)
1. "Want to reorder [summary] for pickup? YES/NEW" ← BOT
2. "Yes" → CUSTOMER
3. "Placing your order now!" ← BOT
4. "Here's your cart... OK/CHANGE?" ← BOT
5. "OK" → CUSTOMER
6. "Payment link..." ← BOT
7. (payment submitted)
8. "Order confirmed!" ← BOT

**Total: 5 bot messages, 2 customer messages = 7 messages (-1 from new order)**

---

## Edge Cases Handled

1. **Restaurant has delivery but customer address out of range** → Offer to switch to pickup
2. **Customer changes fulfillment mid-flow** → Allow PICKUP/DELIVERY keywords at most steps
3. **Customer has saved address but wants different one** → They can just type new address
4. **Reorder but menu item no longer available** → Agent handles gracefully, shows what's available
5. **Delivery minimum not met** → Inform customer, let them add items
6. **Customer says "yes" at fulfillment choice** → Ask to clarify (pickup or delivery?)
7. **Returning customer but last order was cancelled** → Start fresh order flow
8. **Address validation fails** → Ask for address again, offer pickup fallback after 2 attempts
