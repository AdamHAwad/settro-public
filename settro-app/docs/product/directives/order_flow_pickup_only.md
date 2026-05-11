# Directive: Order Flow (Pickup Only)

## Goal
Guide a customer through the pickup ordering process from initial intent to order completion.

## Entry Points
This flow can be entered from:
1. Missed call → YES response
2. Inbound SMS classified as ORDER
3. Greeting flow → YES response
4. Link click → WAITING_DONE → "done" confirmation

## Flow Overview

```
┌─────────────────────┐
│   ENTRY POINT       │
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐    YES    ┌─────────────────────┐
│ Has previous pickup?├──────────►│  Ask: Reorder for   │
│ (repeat order check)│           │  pickup? (Yes/No)   │
└─────────┬───────────┘           │  WAITING_REORDER_YN │
          │ NO                    └─────────┬───────────┘
          ▼                                 │
┌─────────────────────┐                     │ YES
│ "We only offer      │◄────────────────────┘
│ pickup at the       │      NO → End conversation
│ moment..."          │
│ WAITING_PICKUP_INTENT│
└─────────┬───────────┘
          │ Pickup intent detected
          ▼
┌─────────────────────┐
│ Send ordering link  │
│ "Great — please     │
│ place your order..."│
│ WAITING_LINK_CLICK  │
└─────────┬───────────┘
          │ Link clicked
          ▼
┌─────────────────────┐
│ "Thanks! Did you    │
│ place the order?    │
│ Reply with name."   │
│ WAITING_NAME        │
└─────────┬───────────┘
          │ Name extracted
          ▼
┌─────────────────────┐
│ Complete order:     │
│ - Update contact    │
│ - Increment counter │
│ - Notify staff      │
│ - Send confirmation │
│ → IDLE              │
└─────────────────────┘
```

## Step 1: Repeat Order Check

### Condition
Check if `contact.last_order_type === 'pickup'`

### If True (Returning Customer)
Send message:
> "Would you like to reorder for pickup? (Yes/No)"

Set state: `WAITING_REORDER_YN` (expires: 20 minutes)

Wait for response:
- **YES** → Go to Step 3 (Send Ordering Link)
- **NO** → Go to Step 2 (Normal Order Process)
- **UNCLEAR** → Notify staff, send "staff will help" message

### If False (New Customer)
Go to Step 2

## Step 2: Normal Order Process (Pickup-Only)

Send message:
> "We only offer pickup at the moment. Would you like to place an order for pickup?"

Set state: `WAITING_PICKUP_INTENT` (expires: 20 minutes)

Wait for response:
- **Pickup intent detected** → Update `contact.last_order_type = 'pickup'`, Go to Step 3
- **Not detected/unclear** → Notify staff, send "staff will help" message

## Step 3: Send Ordering Link

### 3.1 Create Tracked Link
Generate a unique token and create a tracked link:
```
https://settro.example.com/l/{token}
```

### 3.2 Send Link Message
> "Great — please place your pickup order here: {tracked_link}. After you order, reply with your full name so we can match it."

### 3.3 Set State
Set state: `WAITING_LINK_CLICK` (expires: 2 hours)

### 3.4 Wait for Link Click or Message
If link is clicked → Go to Step 4
If timeout (2 hours) → Send chat closure, end conversation

## Step 4: Post-Click Confirmation

When link is clicked, send message:
> "Welcome back! Have you placed another order? If so, text us 'done' so our staff can keep you updated and hand you your order when you come in."

Set state: `WAITING_DONE` (expires: 25 minutes)

Wait for response:
- **"done" detected** → Go to Step 5 (or alternate finalization)
- **Not detected** → Notify staff
- **Timeout** → End conversation (no closure message per spec)

## Step 5: Name Collection (Main Path)

If customer came through main link flow (not done path):

Send message:
> "Thanks! Please reply with your full name so we can match your order."

Set state: `WAITING_NAME` (expires: 25 minutes)

Wait for response:
- **Name extracted** → Go to Step 6
- **Not extracted** → Notify staff, send "staff will help" message
- **Timeout** → Send chat closure, end conversation

## Step 6: Order Completion

### 6.1 Update Contact
```sql
UPDATE contacts SET name = '{extracted_name}' WHERE id = '{contact_id}'
```

### 6.2 Increment Order Counter (Idempotent)
```sql
-- Check if this order was already completed
IF conversation.last_completed_order_id != order_id THEN
  UPDATE contacts SET order_counter = order_counter + 1
  UPDATE conversations SET last_completed_order_id = order_id
END
```

### 6.3 Notify Staff
Send staff notification:
> "[Restaurant Name] New pickup order placed
> Phone: {contact.phone}
> Name: {extracted_name}"

### 6.4 Send Confirmation
> "Your order was sent to the staff! They'll text you if they have any questions. Thank you for choosing {restaurant.name}!"

### 6.5 End Conversation
Set state: `IDLE`

## Alternate Path: "Done" Finalization

When customer texts "done" during `WAITING_DONE`:

### A.1 Notify Staff
> "[Restaurant Name] Customer indicated order is done
> Phone: {contact.phone}"

### A.2 Send Confirmation
> "Got it — our staff has been notified. Thank you!"

### A.3 Update Status
Set `conversation.last_order_status = 'done'`

### A.4 End Conversation
Set state: `IDLE`

## Timeouts

| State | Timeout | Message |
|-------|---------|---------|
| WAITING_REORDER_YN | 20 min | Universal chat closure |
| WAITING_PICKUP_INTENT | 20 min | Universal chat closure |
| WAITING_LINK_CLICK | 2 hours | Universal chat closure |
| WAITING_NAME | 25 min | Universal chat closure |
| WAITING_DONE | 25 min | No message, just end |

## Universal Chat Closure Message
> "Hi, I'll be closing this chat out for now — text us back if you'd like to order!"

## Idempotency Requirements
- Order counter must only increment once per unique order
- Use `conversation.last_completed_order_id` to track
- Duplicate requests with same order ID should not re-increment

## Staff Escalation Points
Notify staff when:
1. YES/NO response is unclear
2. Pickup intent not detected
3. Name not extracted
4. "Done" not confirmed

Staff notification must include:
- Restaurant name
- Contact phone
- Current state
- Last message received
