# Conversational Flow Fixes

## Safety & Compatibility Requirements

**All fixes must be implemented:**
1. **Safely** - Without breaking existing functionality or customer conversations in progress
2. **Compatibly** - Working with the existing architecture patterns (state machine, agent callbacks, SMS service)
3. **Incrementally** - Small, testable changes that can be rolled back if issues arise
4. **With backward compatibility** - Any architecture changes must support existing data and flows

---

## Priority 1: Breaking Issues / Bad UX (Must Fix)

### FIX 1.1 - FLOW 4: Silent NONE Intent Response
**Problem:** When AI classifies intent as `NONE`, the customer receives no response at all.

**Impact:** Customer thinks the system is broken or ignoring them.

**Fix:** Add a fallback response for NONE intent that acknowledges the message and offers help.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// In handleIdleStateResponse(), add case for NONE intent
if (classification.intent === 'NONE') {
  response = `I'm not sure I understood that. You can:\n- Text your order (e.g., "2 burgers and fries")\n- Say "menu" to see options\n- Say "reorder" to repeat a past order`;
  // Stay in IDLE state
}
```

---

### FIX 1.2 - FLOW 6: No Acknowledgment When Agent Spawns Directly
**Problem:** When menu matching fails and agent is spawned directly, customer waits with no feedback.

**Impact:** Customer doesn't know their order is being processed.

**Fix:** Send acknowledgment message before spawning agent when direct spawn path is taken.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// Before spawning agent when menu match fails, send acknowledgment
await sendSms({
  to: contact.phone,
  from: restaurant.twilio_number,
  body: formatMessageBody("Got it! Working on your order now...", restaurant.name, outboundCount),
  // ... other params
});
```

---

### FIX 1.3 - FLOW 11a: Cannot Modify Cart From Payment State
**Problem:** When customer asks a question or wants changes during WAITING_PAYMENT, the system only responds "sure, go ahead" but doesn't actually allow modifications.

**Impact:** Customer is stuck and can't modify their order.

**Fix:** Detect modification requests in WAITING_PAYMENT and properly transition back to appropriate state.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// In handleWaitingPaymentResponse(), detect modification intent
const modificationPhrases = ['change', 'modify', 'remove', 'add', 'different', 'cancel'];
const isModificationRequest = modificationPhrases.some(phrase =>
  messageText.toLowerCase().includes(phrase)
);

if (isModificationRequest) {
  // Cancel current order, transition to new order flow
  await orderOrchestrator.cancelOrder(order.id, 'customer_modification');
  response = "No problem! What changes would you like to make to your order?";
  newState = 'WAITING_ORDER_DETAILS';
}
```

---

### FIX 1.4 - FLOW 11b: Customer Questions Ignored During Payment
**Problem:** Questions like "what's in the burger?" during WAITING_PAYMENT get generic responses instead of answers.

**Impact:** Customer can't get information they need to complete order.

**Fix:** Detect questions and either answer them (if simple) or acknowledge and provide help.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// In handleWaitingPaymentResponse(), detect questions
const isQuestion = messageText.includes('?') ||
  messageText.toLowerCase().startsWith('what') ||
  messageText.toLowerCase().startsWith('how') ||
  messageText.toLowerCase().startsWith('can');

if (isQuestion) {
  response = "I can help with that after your order is placed, or you can check the restaurant's menu online. Ready to pay? Just reply with your card number.";
}
```

---

### FIX 1.5 - FLOW 3: Redundant Question After Declining Reorder
**Problem:** After customer declines reorder ("No"), system asks "Want to order for pickup?" which is redundant.

**Impact:** Extra unnecessary message, confusing UX.

**Fix:** Skip the pickup question and go directly to order prompt.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// In reorder decline handling, change response to:
response = "No problem! What would you like to order today?";
newState = 'WAITING_ORDER_DETAILS';
// Remove the fulfillment type question - will ask later when order is placed
```

---

## Priority 2: Functional Issues (Should Fix)

### FIX 2.1 - FLOW 9: Clarification Callback Path Potentially Broken
**Problem:** When agent sends `clarification_needed` callback, the flow transitions to WAITING_ORDER_DETAILS but may not properly reconnect customer response to the waiting agent.

**Impact:** Customer answers clarification but agent may not receive it.

**Investigation Needed:**
1. Verify agent session is still alive when clarification is sent
2. Verify customer response routes back to correct agent session
3. Add session ID tracking if needed

**File:** `src/services/state-machine.js`, `src/routes/agent-callbacks.js`

**Implementation:** Requires investigation first - add logging to trace flow.

---

### FIX 2.2 - FLOW 14: No Retry Limit on Verification Codes
**Problem:** Customer can enter wrong verification codes indefinitely with no limit.

**Impact:** Security concern, potential for abuse, frustrating UX for confused customers.

**Fix:** Add retry counter and limit (e.g., 3 attempts), then fail gracefully.

**Files:** `src/services/state-machine.js`, database (add retry counter field)

**Implementation:**
```javascript
// Track verification attempts in order record
// After 3 failed attempts:
response = "Too many incorrect codes. Your order has been cancelled for security. Please try ordering again.";
await orderOrchestrator.cancelOrder(order.id, 'verification_failed');
newState = 'IDLE';
```

---

### FIX 2.3 - FLOW 16/17: Dead-Ends After Escalation
**Problem:** After escalation (GENERAL_INQUIRY → "Forwarding to staff"), customer gets no follow-up and conversation is stuck.

**Impact:** Customer abandoned with no resolution path.

**Fix:** Add timeout check and follow-up message, or transition back to IDLE with prompt.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// After escalation, set shorter timeout and follow-up:
// In state expiration handler for ESCALATED state:
response = "Just checking in - were you helped? Let me know if you'd like to place an order!";
newState = 'IDLE';
```

---

### FIX 2.4 - FLOW 17: Limited Recognition of Common Phrases
**Problem:** Common phrases like "thank you", "thanks", "goodbye" may not be recognized properly.

**Impact:** Poor UX when customer tries to end conversation politely.

**Fix:** Add explicit handling for gratitude/goodbye phrases.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// Add to IDLE state handler or as universal handler:
const gratitudePhrases = ['thank', 'thanks', 'thx', 'goodbye', 'bye', 'later', 'appreciate'];
const isGratitude = gratitudePhrases.some(phrase =>
  messageText.toLowerCase().includes(phrase)
);

if (isGratitude) {
  response = "You're welcome! Text us anytime you'd like to order.";
  // Stay in IDLE
}
```

---

## Priority 3: Optimizations / Message Reduction (Nice to Have)

### FIX 3.1 - FLOW 6+8: Combine Acknowledgment with Cart Summary
**Problem:** Two separate messages: "Got it, working on order" → then later → "Here's your cart"

**Optimization:** If cart can be built quickly, combine into single message.

**Files:** `src/services/state-machine.js`, `src/routes/agent-callbacks.js`

**Consideration:** Only combine if latency is low; otherwise keep acknowledgment for UX.

---

### FIX 3.2 - FLOW 10: Streamline Payment Flow Messages
**Problem:** Multiple messages during payment: "Please reply with card" → "Got it" → "Placing order"

**Optimization:** Reduce to essential messages only.

**Files:** `src/services/state-machine.js`

---

### FIX 3.3 - FLOW 3: Smart Fulfillment Detection
**Problem:** Always asks "pickup or delivery?" even when restaurant only offers one option.

**Optimization:** Skip question if restaurant only supports one fulfillment type.

**File:** `src/services/state-machine.js`

**Implementation:**
```javascript
// Check restaurant capabilities before asking
if (restaurant.supports_delivery && restaurant.supports_pickup) {
  response = "Pickup or delivery?";
  newState = 'WAITING_FULFILLMENT_CHOICE';
} else {
  // Auto-select the only option
  const fulfillmentType = restaurant.supports_delivery ? 'delivery' : 'pickup';
  // Continue to next step
}
```

---

### FIX 3.4 - FLOW 5: Reorder with Modifications
**Problem:** If customer says "reorder but with extra cheese", system may not handle the modification.

**Optimization:** Parse modification requests during reorder flow.

**File:** `src/services/state-machine.js`

---

### FIX 3.5 - FLOW 13: Confirmation Number Formatting
**Problem:** Confirmation message could be more concise.

**Optimization:** Streamline completion message format.

**File:** `src/routes/agent-callbacks.js`

---

## Implementation Batches

### Batch 1: Critical Fixes (Do First) - COMPLETED
- [x] FIX 1.1 - NONE intent response ✅
- [x] FIX 1.2 - Acknowledgment before agent spawn ✅
- [x] FIX 1.3 - Cart modification from payment state ✅
- [x] FIX 1.4 - Question handling during payment ✅
- [x] FIX 1.5 - Remove redundant pickup question ✅

### Batch 2: Functional Improvements (Do Second) - COMPLETED
- [x] FIX 2.1 - Investigate clarification callback flow ✅ (Known limitation: agent doesn't poll for response)
- [x] FIX 2.2 - Verification code retry limit (3 attempts max) ✅
- [x] FIX 2.3 - Escalation follow-up (improved message + IDLE transition) ✅
- [x] FIX 2.4 - Gratitude/goodbye handling ✅

### Batch 3: Optimizations (Do Last) - COMPLETED
- [~] FIX 3.1 - Combine acknowledgment messages (Deferred - UX trade-off, acknowledgment helps user know we're working)
- [~] FIX 3.2 - Streamline payment messages (Deferred - already minimal)
- [x] FIX 3.3 - Smart fulfillment detection ✅ (Added helpers + skip asking for single-option restaurants)
- [~] FIX 3.4 - Reorder with modifications (Deferred - complex feature, lower priority)
- [~] FIX 3.5 - Confirmation formatting (Deferred - already concise)

---

## Testing Requirements

For each fix:
1. Test the specific flow being fixed
2. Test adjacent flows to ensure no regressions
3. Test with active conversations (if possible in staging)
4. Verify state transitions are correct
5. Check database state after each transition

## Rollback Plan

Each fix should be:
1. Committed separately with clear commit message
2. Easily revertable via git revert
3. Feature-flagged if the change is significant
