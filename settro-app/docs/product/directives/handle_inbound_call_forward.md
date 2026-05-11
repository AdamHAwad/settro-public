# Directive: Handle Inbound Call Forward

## Goal
Forward inbound calls from the Settro tracking number to the restaurant's actual phone line while capturing information needed to detect missed calls.

## Inputs
- **from_phone**: Caller's phone number (E.164 format)
- **to_phone**: Settro tracking number that received the call
- **call_sid**: Twilio's unique call identifier

## Preconditions
- Twilio webhook is configured for the Settro number
- Restaurant exists with a valid `primary_forward_number`
- Webhook signature validation has passed

## Tools Required
- `src/routes/voice.js` → `/voice/incoming` endpoint
- `twilio.twiml.VoiceResponse` for generating TwiML

## Procedure

### 1. Validate Webhook Signature
Use the Twilio signature verification middleware to ensure the request is authentic.

### 2. Look Up Restaurant
Query the database to find the restaurant associated with the `to_phone` (Settro number).

### 3. Log Inbound Call Event
Create an event record with:
- type: `inbound_call`
- payload: { from, to, callSid }
- idempotency_key: `call_{CallSid}`

### 4. Generate TwiML Response
Create a `<Dial>` TwiML response that:
- Forwards to `restaurant.primary_forward_number`
- Sets a timeout of 25 seconds (ring duration before considering missed)
- Passes through the original caller ID
- Specifies the action URL for dial result callback

### 5. Return TwiML
Send the TwiML XML response to Twilio.

## TwiML Output Example
```xml
<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Dial action="https://settro.example.com/voice/dial-result?restaurantId=uuid&callerPhone=%2B15551234567"
        timeout="25"
        callerId="+15551234567">
    <Number>+15559876543</Number>
  </Dial>
</Response>
```

## Edge Cases

### Restaurant Not Found
If no restaurant matches the Settro number:
- Return a `<Say>` TwiML with an error message
- Log the error for investigation

### Invalid Caller ID
If the From number is invalid or blocked:
- Still attempt the forward (Twilio will handle anonymization)
- Log the event with available information

### Forward Number Not Configured
If `primary_forward_number` is missing:
- Return a `<Say>` TwiML with an error message
- Notify staff immediately

## Validation
- [ ] Twilio signature is valid
- [ ] Restaurant exists for the Settro number
- [ ] Forward number is in E.164 format
- [ ] TwiML is well-formed XML

## Error Handling
- **Database error**: Return error TwiML, log error
- **Invalid configuration**: Return error TwiML, notify staff
- **Twilio API error**: Return error TwiML, log error

## Security Considerations
- Always validate Twilio signature before processing
- Sanitize all user inputs in TwiML generation
- Use HTTPS for all callback URLs
