# Settro Conversational Flow Paths

This document maps every possible path through the Settro conversational flow state machine.

## State Reference

| State | Description | Timeout |
|-------|-------------|---------|
| `IDLE` | No active conversation | - |
| `WAITING_MISSEDCALL_YN` | Waiting for Yes/No after missed call (pickup only) | 20 min |
| `WAITING_GREETING_YN` | Waiting for Yes/No after greeting (pickup only) | 20 min |
| `WAITING_FULFILLMENT_CHOICE` | Waiting for PICKUP or DELIVERY choice | 20 min |
| `WAITING_DELIVERY_ADDRESS` | Waiting for delivery address | 20 min |
| `WAITING_REORDER_CONFIRM` | Waiting for reorder confirmation | 20 min |
| `WAITING_LINK_CLICK` | Waiting for customer to click ordering link | 120 min |
| `WAITING_NAME` | Waiting for customer name after ordering | 25 min |
| `WAITING_DONE` | Waiting for "done" confirmation (re-click flow) | 25 min |
| `WAITING_ORDER_DETAILS` | Waiting for order description (AI flow) | 30 min |
| `WAITING_ORDER_CONFIRM` | Waiting for pre-order confirmation (AI flow) | 30 min |
| `PROCESSING_ORDER` | Agent is building cart | 10 min |
| `WAITING_CART_CONFIRM` | Waiting for cart OK/CHANGE | 30 min |
| `WAITING_MODIFICATION` | Waiting for modification description | 30 min |
| `WAITING_PAYMENT` | Waiting for payment submission | 15 min |
| `PLACING_ORDER` | Agent is completing checkout | 5 min |
| `WAITING_VERIFICATION_CODE` | Waiting for Toast verification code | 5 min |
| `WAITING_PICKUP_INTENT` | Legacy: Waiting for pickup intent | 20 min |
| `WAITING_REORDER_YN` | Legacy: Waiting for reorder yes/no | 20 min |

---

## Entry Points

### 1. Missed Call Entry
**Trigger:** Customer calls, call is missed

### 2. Inbound SMS Entry
**Trigger:** Customer sends SMS with no active conversation

### 3. Link Click Entry
**Trigger:** Customer clicks tracked ordering link

---

## Flow Diagrams (Text Format)

### FLOW 1: Missed Call → New Customer → Pickup Only Restaurant (AI Ordering Disabled)

```
[MISSED CALL]
    │
    ▼
┌─────────────────────────────────────────────────────────┐
│ System: "Hi, this is {restaurant}! Sorry we missed     │
│ your call. Would you like to order for pickup over     │
│ text? (Yes/No)"                                        │
└─────────────────────────────────────────────────────────┘
    │
    ▼
[State: WAITING_MISSEDCALL_YN]
    │
    ├── Customer: "Yes" ─────────────────────────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Great! Tap here to order for       │  │
    │   │ pickup: {link}. After ordering, reply with  │  │
    │   │ your name so we can match it."              │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_LINK_CLICK] ──────────────────────│
    │                                                     │
    ├── Customer: "No" ──────────────────────────────────┐
    │                                                     │
    │   [State: IDLE] (conversation ended)               │
    │                                                     │
    └── Customer: (unclear) ─────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "A staff member will help you       │  │
        │ shortly."                                   │  │
        │ [Staff notified]                            │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [Escalated - state unchanged]                    │
```

---

### FLOW 2: Missed Call → New Customer → Delivery-Enabled Restaurant (AI Ordering)

```
[MISSED CALL]
    │
    ▼
┌─────────────────────────────────────────────────────────┐
│ System: "Hi, this is {restaurant}! Sorry we missed     │
│ your call. Would you like to order for pickup or       │
│ delivery? (Delivery fees apply at checkout)            │
│ Reply: PICKUP or DELIVERY"                             │
└─────────────────────────────────────────────────────────┘
    │
    ▼
[State: WAITING_FULFILLMENT_CHOICE]
    │
    ├── Customer: "PICKUP" ──────────────────────────────┐
    │                                                     │
    │   [→ Go to FLOW 6: AI Order Start (Pickup)]        │
    │                                                     │
    ├── Customer: "DELIVERY" ────────────────────────────┐
    │                                                     │
    │   ┌── Has saved address? ──────────────────────┐   │
    │   │                                            │   │
    │   │ YES:                                       │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "Great! Should I deliver    │   │   │
    │   │ │ to {saved_address}? (Yes/No)"       │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_DELIVERY_ADDRESS]        │   │
    │   │                                            │   │
    │   │ NO:                                        │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "Great! What's your         │   │   │
    │   │ │ delivery address?"                  │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_DELIVERY_ADDRESS]        │   │
    │   └────────────────────────────────────────────┘   │
    │                                                     │
    └── Customer: (unclear) ─────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "Sorry, I didn't catch that.        │  │
        │ Would you like PICKUP or DELIVERY?"         │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: WAITING_FULFILLMENT_CHOICE] (retry)      │
```

---

### FLOW 3: Missed Call → Returning Customer (Has Previous Order)

```
[MISSED CALL]
    │
    ▼
┌── Has completed order history? ────────────────────────┐
│                                                         │
│ YES + Restaurant supports delivery:                    │
│ ┌─────────────────────────────────────────────────┐   │
│ │ System: "Hi, this is {restaurant}! Sorry we     │   │
│ │ missed your call. Would you like to reorder     │   │
│ │ '{order_summary}' for pickup or delivery?       │   │
│ │ (Delivery fees apply at checkout)               │   │
│ │ Reply: REORDER PICKUP, REORDER DELIVERY,        │   │
│ │ or NEW ORDER"                                   │   │
│ └─────────────────────────────────────────────────┘   │
│                                                         │
│ YES + Pickup only:                                     │
│ ┌─────────────────────────────────────────────────┐   │
│ │ System: "Hi, this is {restaurant}! Sorry we     │   │
│ │ missed your call. Would you like to reorder     │   │
│ │ '{order_summary}' for pickup? (Yes/No/New Order)"│   │
│ └─────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
    │
    ▼
[State: WAITING_REORDER_CONFIRM]
    │
    ├── Customer: "REORDER PICKUP" / "PICKUP" / "YES" ───┐
    │                                                     │
    │   [→ Go to FLOW 7: Reorder Processing]             │
    │                                                     │
    ├── Customer: "REORDER DELIVERY" / "DELIVERY" ───────┐
    │                                                     │
    │   ┌── Has saved address? ──────────────────────┐   │
    │   │                                            │   │
    │   │ YES: [→ Go to FLOW 7: Reorder Processing   │   │
    │   │       with delivery address]               │   │
    │   │                                            │   │
    │   │ NO:                                        │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "Great! What's your delivery│   │   │
    │   │ │ address for delivery?"              │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_DELIVERY_ADDRESS]        │   │
    │   └────────────────────────────────────────────┘   │
    │                                                     │
    ├── Customer: "NEW ORDER" / "SOMETHING ELSE" ────────┐
    │                                                     │
    │   ┌── Restaurant supports delivery? ───────────┐   │
    │   │                                            │   │
    │   │ YES:                                       │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "No problem! Would you like │   │   │
    │   │ │ pickup or delivery?"                │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_FULFILLMENT_CHOICE]      │   │
    │   │                                            │   │
    │   │ NO:                                        │   │
    │   │ [→ Go to FLOW 6: AI Order Start (Pickup)]│   │
    │   └────────────────────────────────────────────┘   │
    │                                                     │
    ├── Customer: "NO" ──────────────────────────────────┐
    │                                                     │
    │   ┌── Restaurant supports delivery? ───────────┐   │
    │   │                                            │   │
    │   │ YES:                                       │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "No problem! Would you like │   │   │
    │   │ │ to order something else for pickup  │   │   │
    │   │ │ or delivery?"                       │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_FULFILLMENT_CHOICE]      │   │
    │   │                                            │   │
    │   │ NO:                                        │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "No problem! Would you like │   │   │
    │   │ │ to order something else for pickup? │   │   │
    │   │ │ (Yes/No)"                           │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_GREETING_YN]             │   │
    │   └────────────────────────────────────────────┘   │
    │                                                     │
    └── Customer: (unclear) ─────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System (delivery): "Sorry, I didn't catch   │  │
        │ that. Reply REORDER PICKUP, REORDER         │  │
        │ DELIVERY, or NEW ORDER."                    │  │
        │                                             │  │
        │ System (pickup only): "Sorry, I didn't      │  │
        │ catch that. Reply YES to reorder, or        │  │
        │ NEW ORDER for something different."         │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: WAITING_REORDER_CONFIRM] (retry)         │
```

---

### FLOW 4: Inbound SMS → Intent Classification

```
[INBOUND SMS - No Active Conversation]
    │
    ▼
[AI classifies message intent]
    │
    ├── Intent: ORDER ───────────────────────────────────┐
    │                                                     │
    │   [→ Go to FLOW 6: AI Order Start (Pickup)]        │
    │   (or FLOW 2 entry if delivery-enabled)            │
    │                                                     │
    ├── Intent: GREETING ────────────────────────────────┐
    │                                                     │
    │   ┌── Restaurant supports delivery? ───────────┐   │
    │   │                                            │   │
    │   │ YES:                                       │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "Hi there! Would you like   │   │   │
    │   │ │ to order for pickup or delivery?    │   │   │
    │   │ │ Reply: PICKUP or DELIVERY"          │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_FULFILLMENT_CHOICE]      │   │
    │   │                                            │   │
    │   │ NO:                                        │   │
    │   │ ┌─────────────────────────────────────┐   │   │
    │   │ │ System: "Hi there! Would you like   │   │   │
    │   │ │ to order for pickup? (Yes/No)"      │   │   │
    │   │ └─────────────────────────────────────┘   │   │
    │   │     │                                     │   │
    │   │     ▼                                     │   │
    │   │ [State: WAITING_GREETING_YN]             │   │
    │   └────────────────────────────────────────────┘   │
    │                                                     │
    └── Intent: NONE ────────────────────────────────────┐
                                                          │
        [No action - conversation not started]           │
```

---

### FLOW 5: Delivery Address Collection

```
[State: WAITING_DELIVERY_ADDRESS]
    │
    ├── (Saved address confirmation - "Yes") ────────────┐
    │                                                     │
    │   [→ Go to FLOW 6: AI Order Start (Delivery)]      │
    │                                                     │
    ├── (Saved address confirmation - "No") ─────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "No problem! What's your delivery   │  │
    │   │ address?"                                   │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_DELIVERY_ADDRESS] (cleared addr) │
    │                                                     │
    ├── Customer: (provides address) ────────────────────┐
    │                                                     │
    │   [AI extracts address]                            │
    │       │                                             │
    │       ├── Address extracted successfully ──────────┐
    │       │                                            │
    │       │   [Save address for future]                │
    │       │   [→ Go to FLOW 6: AI Order Start         │
    │       │      (Delivery with address)]             │
    │       │                                            │
    │       └── Address extraction failed ───────────────┐
    │                                                     │
    │           ┌─────────────────────────────────────┐  │
    │           │ System: "I couldn't quite get that │  │
    │           │ address. Please reply with your    │  │
    │           │ full street address."              │  │
    │           └─────────────────────────────────────┘  │
    │               │                                     │
    │               ▼                                     │
    │           [State: WAITING_DELIVERY_ADDRESS] (retry)│
```

---

### FLOW 6: AI Order Start

```
[AI Ordering Enabled - Starting Order]
    │
    ▼
┌─────────────────────────────────────────────────────────┐
│ System: "Great! What would you like to order from      │
│ {restaurant} for {pickup/delivery}? Just text me your  │
│ order (e.g., '2 chicken sandwiches and a large fries')"│
└─────────────────────────────────────────────────────────┘
    │
    ▼
[State: WAITING_ORDER_DETAILS]
    │
    ├── Customer: (describes order) ─────────────────────┐
    │                                                     │
    │   [System attempts menu matching]                  │
    │       │                                             │
    │       ├── Menu match successful ───────────────────┐
    │       │                                            │
    │       │   ┌─────────────────────────────────────┐  │
    │       │   │ System: "I found these on           │  │
    │       │   │ {restaurant}'s menu:                │  │
    │       │   │ - 2x Chicken Sandwich - $12.99      │  │
    │       │   │ - 1x Large Fries - $4.99            │  │
    │       │   │                                     │  │
    │       │   │ Reply YES to proceed or CHANGE if   │  │
    │       │   │ you want to adjust anything."       │  │
    │       │   └─────────────────────────────────────┘  │
    │       │       │                                    │
    │       │       ▼                                    │
    │       │   [State: WAITING_ORDER_CONFIRM]          │
    │       │   [→ Go to FLOW 8: Pre-Order Confirm]     │
    │       │                                            │
    │       └── Menu match failed ───────────────────────┐
    │                                                     │
    │           [Spawn agent directly]                   │
    │           [State: PROCESSING_ORDER]                │
    │           [→ Go to FLOW 9: Agent Processing]       │
    │                                                     │
    └── [Timeout: 30 min] ───────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 7: Reorder Processing

```
[Reorder Confirmed]
    │
    ▼
┌─────────────────────────────────────────────────────────┐
│ System: "Great! I'm rebuilding your previous order     │
│ for {pickup/delivery}. I'll send you a summary to      │
│ confirm shortly."                                      │
└─────────────────────────────────────────────────────────┘
    │
    ▼
[State: PROCESSING_ORDER]
[Agent spawned with previous order items]
    │
    ▼
[→ Go to FLOW 9: Agent Processing]
```

---

### FLOW 8: Pre-Order Confirmation

```
[State: WAITING_ORDER_CONFIRM]
    │
    ├── Customer: "YES" ─────────────────────────────────┐
    │                                                     │
    │   [Spawn agent with matched items]                 │
    │   [State: PROCESSING_ORDER]                        │
    │   [→ Go to FLOW 9: Agent Processing]               │
    │                                                     │
    ├── Customer: "NO" / "CHANGE" ───────────────────────┐
    │                                                     │
    │   [Cancel pending order]                           │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "No problem. What would you like to │  │
    │   │ change? You can re-list the items and I'll  │  │
    │   │ match them again."                          │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_ORDER_DETAILS]                   │
    │   [→ Back to FLOW 6]                               │
    │                                                     │
    └── Customer: (unclear) ─────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "Sorry, I didn't catch that. Reply  │  │
        │ YES to proceed with these items, or CHANGE  │  │
        │ to adjust them."                            │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: WAITING_ORDER_CONFIRM] (retry)           │
```

---

### FLOW 9: Agent Processing (Cart Building)

```
[State: PROCESSING_ORDER]
[Agent building cart...]
    │
    ├── Customer sends message during processing ────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "I'm still putting your order       │  │
    │   │ together. I'll text you back shortly with   │  │
    │   │ a summary!"                                 │  │
    │   └─────────────────────────────────────────────┘  │
    │   [State: PROCESSING_ORDER] (unchanged)            │
    │                                                     │
    ├── Agent callback: cart_ready ──────────────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Here's your order:                 │  │
    │   │   - 2x Chicken Sandwich - $25.98            │  │
    │   │   - 1x Large Fries - $4.99                  │  │
    │   │                                             │  │
    │   │ Subtotal: $30.97                            │  │
    │   │ Tax: $2.55                                  │  │
    │   │ Total: $33.52                               │  │
    │   │                                             │  │
    │   │ Reply OK to continue or CHANGE to modify."  │  │
    │   │                                             │  │
    │   │ (Delivery): "...or CHANGE to modify. Reply  │  │
    │   │ OK $X to add a driver tip (e.g., 'OK $5')." │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_CART_CONFIRM]                    │
    │   [→ Go to FLOW 10: Cart Confirmation]             │
    │                                                     │
    ├── Agent callback: clarification_needed ────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "{agent's clarification question}"  │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_ORDER_DETAILS]                   │
    │   [→ Back to FLOW 6]                               │
    │                                                     │
    ├── Agent callback: error ───────────────────────────┐
    │                                                     │
    │   ┌── Error type: ─────────────────────────────┐   │
    │   │                                            │   │
    │   │ STORE_CLOSED:                              │   │
    │   │ System: "Sorry, {restaurant} is not        │   │
    │   │ accepting orders right now. Please text    │   │
    │   │ us again during business hours!"           │   │
    │   │                                            │   │
    │   │ ITEM_NOT_FOUND:                            │   │
    │   │ System: "Sorry, we couldn't find some of   │   │
    │   │ the items you requested..."                │   │
    │   │                                            │   │
    │   │ Other:                                     │   │
    │   │ System: "Sorry, something went wrong..."   │   │
    │   └────────────────────────────────────────────┘   │
    │       │                                             │
    │       ▼                                             │
    │   [State: IDLE]                                    │
    │                                                     │
    └── [Timeout: 10 min] ───────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 10: Cart Confirmation

```
[State: WAITING_CART_CONFIRM]
    │
    ├── Customer: "OK" ──────────────────────────────────┐
    │                                                     │
    │   [Generate payment URL]                           │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Perfect! Tap here to pay $33.52    │  │
    │   │ and complete your order:                    │  │
    │   │                                             │  │
    │   │ {payment_url}                               │  │
    │   │                                             │  │
    │   │ This link expires in 15 minutes."           │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_PAYMENT]                         │
    │   [→ Go to FLOW 11: Payment]                       │
    │                                                     │
    ├── Customer: "OK $5" (delivery w/ tip) ─────────────┐
    │                                                     │
    │   [Save driver tip, generate payment URL]          │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Perfect! Your $5.00 driver tip     │  │
    │   │ will be added at checkout. Tap here to pay  │  │
    │   │ and complete your order:                    │  │
    │   │                                             │  │
    │   │ {payment_url}                               │  │
    │   │                                             │  │
    │   │ This link expires in 15 minutes."           │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_PAYMENT]                         │
    │   [→ Go to FLOW 11: Payment]                       │
    │                                                     │
    ├── Customer: "CHANGE" / "NO" ───────────────────────┐
    │                                                     │
    │   [Mark order for modification]                    │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "No problem! What would you like    │  │
    │   │ to change? (e.g., 'remove the fries' or     │  │
    │   │ 'add a drink')"                             │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_MODIFICATION]                    │
    │   [→ Go to FLOW 12: Modification]                  │
    │                                                     │
    └── Customer: (unclear) ─────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "Sorry, I didn't catch that. Reply  │  │
        │ OK to confirm your order, or CHANGE if you  │  │
        │ want to modify it."                         │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: WAITING_CART_CONFIRM] (retry)            │
```

---

### FLOW 11: Payment

```
[State: WAITING_PAYMENT]
    │
    ├── Customer clicks payment link, submits card ──────┐
    │                                                     │
    │   [Order status: placing]                          │
    │   [Signal agent with encrypted card]               │
    │   [State: PLACING_ORDER]                           │
    │   [→ Go to FLOW 13: Order Placement]               │
    │                                                     │
    ├── Customer sends message (not cancel) ─────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Your order is ready! Tap here to   │  │
    │   │ pay $33.52:                                 │  │
    │   │                                             │  │
    │   │ {payment_url}                               │  │
    │   │                                             │  │
    │   │ Or reply CANCEL to cancel your order."      │  │
    │   └─────────────────────────────────────────────┘  │
    │   [State: WAITING_PAYMENT] (unchanged)             │
    │                                                     │
    ├── Customer: "CANCEL" / "NEVERMIND" ────────────────┐
    │                                                     │
    │   [Cancel order]                                   │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "No problem, your order has been    │  │
    │   │ cancelled. Text us anytime if you'd like    │  │
    │   │ to order!"                                  │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: IDLE]                                    │
    │                                                     │
    └── [Timeout: 15 min] ───────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 12: Order Modification

```
[State: WAITING_MODIFICATION]
    │
    ├── Customer: (describes modification) ──────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Got it! I'm updating your order    │  │
    │   │ now. I'll text you the updated cart to      │  │
    │   │ confirm."                                   │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [Spawn agent with modification context]          │
    │   [State: PROCESSING_ORDER]                        │
    │   [→ Go to FLOW 9: Agent Processing]               │
    │                                                     │
    └── [Timeout: 30 min] ───────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 13: Order Placement (Checkout)

```
[State: PLACING_ORDER]
[Agent completing checkout...]
    │
    ├── Customer sends message during placement ─────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "I'm completing your order now.     │  │
    │   │ You'll get a confirmation in just a moment!"│  │
    │   └─────────────────────────────────────────────┘  │
    │   [State: PLACING_ORDER] (unchanged)               │
    │                                                     │
    ├── Agent callback: verification_code_needed ────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "{restaurant} sent you a            │  │
    │   │ verification code via text message.         │  │
    │   │                                             │  │
    │   │ Please reply with that code to complete     │  │
    │   │ your order."                                │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_VERIFICATION_CODE]               │
    │   [→ Go to FLOW 14: Verification Code]             │
    │                                                     │
    ├── Agent callback: order_complete ──────────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Order confirmed!                   │  │
    │   │ Confirmation: ABC123                        │  │
    │   │ Pickup in about 20 minutes.                 │  │
    │   │                                             │  │
    │   │ Thanks for ordering with Settro!"           │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: IDLE]                                    │
    │   [ORDER COMPLETE]                                 │
    │                                                     │
    ├── Agent callback: error ───────────────────────────┐
    │                                                     │
    │   ┌── Error type: ─────────────────────────────┐   │
    │   │                                            │   │
    │   │ CHECKOUT_FAILED:                           │   │
    │   │ System: "Sorry, we had trouble completing  │   │
    │   │ your order. Please try again or order      │   │
    │   │ directly from {restaurant}."               │   │
    │   │                                            │   │
    │   │ PAYMENT_REJECTED:                          │   │
    │   │ System: "Your payment was declined.        │   │
    │   │ Please check your card details and         │   │
    │   │ try again."                                │   │
    │   └────────────────────────────────────────────┘   │
    │       │                                             │
    │       ▼                                             │
    │   [State: IDLE]                                    │
    │                                                     │
    └── [Timeout: 5 min] ────────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 14: Verification Code

```
[State: WAITING_VERIFICATION_CODE]
    │
    ├── Customer: (provides 4-6 digit code) ─────────────┐
    │                                                     │
    │   [Store verification code for agent]              │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Got it! Entering your verification │  │
    │   │ code now. Please wait..."                   │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: PLACING_ORDER]                           │
    │   [→ Back to FLOW 13 (agent continues)]            │
    │                                                     │
    ├── Customer: (invalid code format) ─────────────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Please reply with the verification │  │
    │   │ code that Toast sent you (usually 4-6       │  │
    │   │ digits)."                                   │  │
    │   └─────────────────────────────────────────────┘  │
    │   [State: WAITING_VERIFICATION_CODE] (retry)       │
    │                                                     │
    └── [Timeout: 5 min] ────────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 15: Link Click (Manual Ordering - AI Disabled)

```
[State: WAITING_LINK_CLICK]
    │
    ├── Customer clicks link ────────────────────────────┐
    │                                                     │
    │   [State: WAITING_NAME]                            │
    │   [Schedule name request after 2 minutes]          │
    │       │                                             │
    │       ▼ (after 2 min)                              │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Thanks! Did you place the order?   │  │
    │   │ If so, reply with your full name so we      │  │
    │   │ can match it."                              │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [→ Go to FLOW 16: Name Collection]               │
    │                                                     │
    ├── Customer says "done" / indicates ordered ────────┐
    │                                                     │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Thanks! Please reply with your     │  │
    │   │ full name so we can match your order."      │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: WAITING_NAME]                            │
    │   [→ Go to FLOW 16: Name Collection]               │
    │                                                     │
    └── [Timeout: 2 hours] ──────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 16: Name Collection (Manual Ordering)

```
[State: WAITING_NAME]
    │
    ├── Customer: (provides name) ───────────────────────┐
    │                                                     │
    │   [AI extracts name]                               │
    │       │                                             │
    │       ├── Name extracted successfully ─────────────┐
    │       │                                            │
    │       │   [Save name, notify staff]                │
    │       │   ┌─────────────────────────────────────┐  │
    │       │   │ System: "Your order was sent to     │  │
    │       │   │ the staff! They'll text you if they │  │
    │       │   │ have any questions. Thank you for   │  │
    │       │   │ choosing {restaurant}!"             │  │
    │       │   └─────────────────────────────────────┘  │
    │       │       │                                    │
    │       │       ▼                                    │
    │       │   [State: IDLE]                           │
    │       │   [ORDER COMPLETE - Manual]               │
    │       │                                            │
    │       └── Name extraction failed ──────────────────┐
    │                                                     │
    │           [Notify staff]                           │
    │           ┌─────────────────────────────────────┐  │
    │           │ System: "A staff member will help   │  │
    │           │ you shortly."                       │  │
    │           └─────────────────────────────────────┘  │
    │           [Escalated]                              │
    │                                                     │
    └── [Timeout: 25 min + 8 min follow-up] ─────────────┐
                                                          │
        (After 8 minutes of no reply to name request)    │
        ┌─────────────────────────────────────────────┐  │
        │ System: "Just checking in — did you finish  │  │
        │ ordering? Reply with your full name so we   │  │
        │ can match your order!"                      │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼ (if still no reply, timeout)               │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

### FLOW 17: Link Re-click (Welcome Back)

```
[Link clicked when conversation is IDLE or not WAITING_LINK_CLICK]
    │
    ▼
┌─────────────────────────────────────────────────────────┐
│ System: "Welcome back! Have you placed another order?  │
│ If so, text us 'done' so our staff can keep you        │
│ updated and hand you your order when you come in."     │
└─────────────────────────────────────────────────────────┘
    │
    ▼
[State: WAITING_DONE]
    │
    ├── Customer: "done" ────────────────────────────────┐
    │                                                     │
    │   [Notify staff]                                   │
    │   ┌─────────────────────────────────────────────┐  │
    │   │ System: "Got it — our staff has been        │  │
    │   │ notified. Thank you!"                       │  │
    │   └─────────────────────────────────────────────┘  │
    │       │                                             │
    │       ▼                                             │
    │   [State: IDLE]                                    │
    │                                                     │
    ├── Customer: (not "done") ──────────────────────────┐
    │                                                     │
    │   [Notify staff]                                   │
    │   [Escalated]                                      │
    │                                                     │
    └── [Timeout: 25 min] ───────────────────────────────┐
                                                          │
        ┌─────────────────────────────────────────────┐  │
        │ System: "No worries — if you'd like to      │  │
        │ order, just text us again!"                 │  │
        └─────────────────────────────────────────────┘  │
            │                                             │
            ▼                                             │
        [State: IDLE]                                    │
```

---

## Special Cases

### Business Hours Check
- All entry points check business hours first
- If closed, system sends: "Sorry, we're currently closed. Our hours are {hours}. Text us when we're open!"
- No state transition occurs

### Opt-Out Keywords
- Keywords: "stop", "unsubscribe", "cancel", "quit", "end", "bye"
- Contact is marked as opted out
- No response sent

### Duplicate Messages
- Idempotency key prevents duplicate processing
- Same message won't trigger multiple responses

---

## State Transition Summary Table

| From State | Trigger | To State |
|------------|---------|----------|
| (none/IDLE) | Missed call (new, pickup only) | WAITING_MISSEDCALL_YN |
| (none/IDLE) | Missed call (new, delivery enabled) | WAITING_FULFILLMENT_CHOICE |
| (none/IDLE) | Missed call (returning) | WAITING_REORDER_CONFIRM |
| (none/IDLE) | SMS GREETING intent (pickup only) | WAITING_GREETING_YN |
| (none/IDLE) | SMS GREETING intent (delivery enabled) | WAITING_FULFILLMENT_CHOICE |
| (none/IDLE) | SMS ORDER intent | WAITING_ORDER_DETAILS |
| WAITING_MISSEDCALL_YN | YES + AI ordering | WAITING_ORDER_DETAILS |
| WAITING_MISSEDCALL_YN | YES + no AI | WAITING_LINK_CLICK |
| WAITING_MISSEDCALL_YN | NO | IDLE |
| WAITING_GREETING_YN | YES + AI ordering | WAITING_ORDER_DETAILS |
| WAITING_GREETING_YN | YES + no AI | WAITING_LINK_CLICK |
| WAITING_GREETING_YN | NO | IDLE |
| WAITING_FULFILLMENT_CHOICE | PICKUP | WAITING_ORDER_DETAILS |
| WAITING_FULFILLMENT_CHOICE | DELIVERY | WAITING_DELIVERY_ADDRESS |
| WAITING_DELIVERY_ADDRESS | Address extracted | WAITING_ORDER_DETAILS |
| WAITING_REORDER_CONFIRM | REORDER PICKUP | PROCESSING_ORDER |
| WAITING_REORDER_CONFIRM | REORDER DELIVERY (has addr) | PROCESSING_ORDER |
| WAITING_REORDER_CONFIRM | REORDER DELIVERY (no addr) | WAITING_DELIVERY_ADDRESS |
| WAITING_REORDER_CONFIRM | NEW ORDER (delivery enabled) | WAITING_FULFILLMENT_CHOICE |
| WAITING_REORDER_CONFIRM | NEW ORDER (pickup only) | WAITING_ORDER_DETAILS |
| WAITING_REORDER_CONFIRM | NO (delivery enabled) | WAITING_FULFILLMENT_CHOICE |
| WAITING_REORDER_CONFIRM | NO (pickup only) | WAITING_GREETING_YN |
| WAITING_ORDER_DETAILS | Order text (match success) | WAITING_ORDER_CONFIRM |
| WAITING_ORDER_DETAILS | Order text (match fail) | PROCESSING_ORDER |
| WAITING_ORDER_CONFIRM | YES | PROCESSING_ORDER |
| WAITING_ORDER_CONFIRM | NO/CHANGE | WAITING_ORDER_DETAILS |
| PROCESSING_ORDER | Agent: cart_ready | WAITING_CART_CONFIRM |
| PROCESSING_ORDER | Agent: clarification_needed | WAITING_ORDER_DETAILS |
| PROCESSING_ORDER | Agent: error | IDLE |
| WAITING_CART_CONFIRM | OK | WAITING_PAYMENT |
| WAITING_CART_CONFIRM | CHANGE | WAITING_MODIFICATION |
| WAITING_MODIFICATION | Modification text | PROCESSING_ORDER |
| WAITING_PAYMENT | Payment submitted | PLACING_ORDER |
| WAITING_PAYMENT | CANCEL | IDLE |
| PLACING_ORDER | Agent: verification_code_needed | WAITING_VERIFICATION_CODE |
| PLACING_ORDER | Agent: order_complete | IDLE |
| PLACING_ORDER | Agent: error | IDLE |
| WAITING_VERIFICATION_CODE | Valid code | PLACING_ORDER |
| WAITING_LINK_CLICK | Link clicked | WAITING_NAME |
| WAITING_LINK_CLICK | "done" message | WAITING_NAME |
| WAITING_NAME | Name extracted | IDLE |
| WAITING_DONE | "done" | IDLE |
| Any state (not IDLE) | Timeout | IDLE |
| IDLE | Link re-clicked | WAITING_DONE |
