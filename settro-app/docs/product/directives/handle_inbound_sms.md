# Directive: Handle Inbound SMS

## Goal
Process inbound SMS messages from customers, classify their intent, and route them into the appropriate conversation flow.

## Inputs
- **from_phone**: Customer's phone number (E.164 format)
- **to_phone**: Settro tracking number that received the SMS
- **message_body**: Content of the SMS message
- **message_sid**: Twilio's unique message identifier

## Preconditions
- Twilio webhook is configured for SMS
- Restaurant exists for the Settro number
- Webhook signature validation has passed

## Tools Required
- `src/routes/sms.js` → `/sms/incoming` endpoint
- `src/services/state-machine.js` → `handleInboundSms()`
- `src/services/ai.js` → `classifyMessageIntent()`
- `src/services/ai.js` → `classifyYesNo()`

## Procedure

### 1. Validate Webhook Signature
Ensure the SMS webhook is authentically from Twilio.

### 2. Look Up Restaurant
Find the restaurant associated with the Settro number.

### 3. Get or Create Contact
Find or create a contact record for the sender.

### 4. Check Opt-Out Status
If the contact has opted out (sent STOP):
- Do NOT process the message
- Return empty TwiML

### 5. Check for Opt-Out Keywords
If the message is STOP, UNSUBSCRIBE, CANCEL, QUIT, or END:
- Mark contact as opted out
- Return empty TwiML

### 6. Check Business Hours
If the restaurant is closed:
- Send closure message
- Log the event
- Return empty TwiML

### 7. Check for Active Conversation
Query for an existing non-IDLE conversation for this contact.

### 8A. If Active Conversation Exists
Route to the appropriate state handler based on current state:

| Current State | Handler |
|--------------|---------|
| WAITING_MISSEDCALL_YN | `handleYesNoResponse()` |
| WAITING_GREETING_YN | `handleYesNoResponse()` |
| WAITING_REORDER_YN | `handleYesNoResponse()` |
| WAITING_PICKUP_INTENT | `handlePickupIntentResponse()` |
| WAITING_LINK_CLICK | `handleWaitingLinkMessage()` |
| WAITING_NAME | `handleNameResponse()` |
| WAITING_DONE | `handleDoneResponse()` |

### 8B. If No Active Conversation
Classify the message intent using AI:
- **ORDER** → Start order flow
- **GREETING** → Start greeting flow
- **NONE** → No action (per spec)

### 9. Log Inbound SMS Event
Create an event record with:
- type: `inbound_sms`
- payload: { message }
- idempotency_key: `sms_{MessageSid}`

### 10. Return Empty TwiML
Responses are sent via the API, not inline TwiML.

## State Handlers

### handleYesNoResponse (for WAITING_*_YN states)
1. Classify response as YES/NO/UNCLEAR
2. If YES → Proceed to next step in flow
3. If NO → End conversation
4. If UNCLEAR → Notify staff, send "staff will help" message

### handlePickupIntentResponse
1. Detect pickup intent using AI
2. If detected → Update contact, send ordering link
3. If not detected → Notify staff

### handleWaitingLinkMessage
1. Check if message indicates "done"
2. If done → Ask for name
3. Otherwise → Wait for link click

### handleNameResponse
1. Extract full name using AI
2. If extracted → Complete order, notify staff
3. If not extracted → Notify staff

### handleDoneResponse
1. Detect if message indicates completion
2. If done → Notify staff, send confirmation
3. If not → Notify staff for follow-up

## Edge Cases

### Duplicate Webhooks
Use idempotency_key `sms_{MessageSid}` to prevent duplicate processing.

### Very Long Messages
Messages over 160 characters are sent as multiple segments. Twilio concatenates them. Handle normally.

### Emojis and Special Characters
Pass through to AI classification. AI should handle gracefully.

### Non-English Messages
AI may struggle with non-English. Classify as UNCLEAR and notify staff.

### Empty Messages
If message_body is empty or whitespace only:
- Treat as UNCLEAR
- Notify staff

## Validation
- [ ] Message SID is unique (idempotency)
- [ ] From phone is valid E.164
- [ ] Message body is not empty
- [ ] Restaurant exists for To phone

## Error Handling
- **AI error**: Treat as UNCLEAR, notify staff
- **Database error**: Log error, return empty TwiML
- **State machine error**: Log error, attempt recovery

## Security Considerations
- Validate Twilio signature
- Sanitize message content before storing
- Do not log sensitive information in plaintext
