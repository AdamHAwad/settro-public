# Directive: Handle Dial Result (Missed Call Detection)

## Goal
Process the dial result callback from Twilio to detect missed calls and trigger the appropriate SMS flow.

## Inputs
- **dial_call_status**: Twilio dial result status (completed, busy, no-answer, failed, canceled)
- **dial_call_duration**: Duration of the call in seconds (if answered)
- **call_sid**: Twilio's unique call identifier
- **restaurant_id**: UUID of the restaurant (from action URL query params)
- **caller_phone**: Original caller's phone number (from action URL query params)

## Preconditions
- Original inbound call was processed and forwarded
- Action URL was set correctly in the TwiML
- Restaurant and caller information are available

## Tools Required
- `src/routes/voice.js` → `/voice/dial-result` endpoint
- `src/services/state-machine.js` → `handleMissedCall()`
- `src/services/state-machine.js` → `getOrCreateContact()`

## Procedure

### 1. Validate Webhook Signature
Ensure the callback is authentically from Twilio.

### 2. Check Idempotency
Using the idempotency key `dial_result_{CallSid}`:
- If already processed, return empty TwiML and exit
- Otherwise, proceed with processing

### 3. Log Dial Result Event
Create an event record with:
- type: `dial_result`
- payload: { dialCallStatus, dialCallDuration, callSid, callerPhone }
- idempotency_key: `dial_result_{CallSid}`

### 4. Determine if Call Was Missed
Map Twilio statuses to missed/answered:
- **completed** → NOT MISSED (call was answered)
- **busy** → MISSED (line was busy)
- **no-answer** → MISSED (no answer within timeout)
- **failed** → MISSED (call failed to connect)
- **canceled** → MISSED (call was canceled)

### 5. If Call Was Answered
- No further action required
- Return empty TwiML

### 6. If Call Was Missed
a. Get or create contact record for the caller
b. Check if contact has opted out
   - If opted out, log and skip
c. Check business hours
   - If closed, send closure message and exit
d. Trigger missed call flow via state machine

### 7. Return Empty TwiML
The call has ended; no further TwiML is needed.

## Missed Call Flow Trigger
When a call is missed and the restaurant is open:
1. Send SMS: "Hi, this is {restaurant.name}, sorry we missed your call. Can we take your order over text? (Yes/No)"
2. Set conversation state: `WAITING_MISSEDCALL_YN`
3. Set state expiration: 20 minutes from now

## Edge Cases

### Voicemail as "Answered"
If the restaurant's phone has voicemail:
- The call may appear as "completed" even if no human answered
- Configuration: Set timeout to less than voicemail pickup time
- Alternative: Rely on restaurant staff configuration

### Duplicate Webhooks
Twilio may retry webhook delivery. Handle with idempotency:
- Check idempotency_key before processing
- If key exists in events table, skip processing

### Contact Opted Out
If the contact has previously sent STOP:
- Do NOT send any SMS
- Log the event for compliance

### Restaurant Closed
If the restaurant is currently closed:
- Send the closure message
- Do NOT start the missed call flow

## Validation
- [ ] Dial status is one of the expected values
- [ ] Restaurant ID and caller phone are present
- [ ] Idempotency check passes
- [ ] Contact opt-out status is verified

## Error Handling
- **Database error**: Log error, return empty TwiML
- **State machine error**: Log error, attempt recovery or notify staff
- **Missing data**: Log error, skip processing

## Status Mapping Reference
| Twilio Status | Is Missed | Reason |
|--------------|-----------|--------|
| completed | No | Call was answered |
| busy | Yes | Line was busy |
| no-answer | Yes | No answer within timeout |
| failed | Yes | Call failed to connect |
| canceled | Yes | Call was canceled |
