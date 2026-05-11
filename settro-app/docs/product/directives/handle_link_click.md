# Directive: Handle Link Click

## Goal
Track when a customer clicks the ordering link and trigger the post-click confirmation flow.

## Inputs
- **token**: Unique link token from the URL path
- **http_request**: HTTP GET request to `/l/{token}`

## Preconditions
- Link token was created and sent to the customer
- Token has not expired

## Tools Required
- `src/routes/links.js` → `/l/:token` endpoint
- `src/services/state-machine.js` → `handleLinkClick()`

## Procedure

### 1. Extract Token from URL
Get the token from the URL path parameter.

### 2. Look Up Token Record
Query the `link_tokens` table for the token:
- Join with `restaurants` to get the ordering URL
- Get associated `restaurant_id`, `conversation_id`, `contact_id`

### 3. Validate Token
Check if:
- Token exists (if not → 404)
- Token has not expired (if expired → redirect anyway but don't process)

### 4. Check if Already Clicked
If `clicked = true`:
- Skip processing (don't double-send messages)
- Still redirect to ordering URL

### 5. Mark Token as Clicked
If not already clicked:
- Update `clicked = true`
- Update `clicked_at = NOW()`

### 6. Redirect User
Immediately redirect (302) to the restaurant's ordering URL.
This must happen quickly - don't block on processing.

### 7. Process Link Click (Async)
After redirecting, asynchronously:

a. Check business hours
   - If closed → Send closure message, exit

b. Log link click event
   - type: `link_click`
   - payload: { token }

c. Send follow-up SMS:
   > "Welcome back! Have you placed another order? If so, text us 'done' so our staff can keep you updated and hand you your order when you come in."

d. Transition state to `WAITING_DONE`
   - Expires in 25 minutes

## Link URL Format
```
https://settro.example.com/l/{base64url_token}
```

Token is a 24-byte random value encoded as base64url (32 characters).

## Edge Cases

### Invalid Token
If token doesn't exist in database:
- Return 404 error page
- Do not redirect

### Expired Token
If token's `expires_at` is in the past:
- Still redirect to ordering URL (better UX)
- Do NOT send follow-up SMS
- Do NOT change conversation state

### Already Clicked
If token was already clicked:
- Redirect to ordering URL
- Do NOT send duplicate SMS
- Do NOT change conversation state again

### Conversation No Longer Active
If the conversation is now IDLE:
- Redirect to ordering URL
- Consider creating a new conversation
- Or simply don't send follow-up

### Multiple Rapid Clicks
User might click the link multiple times quickly:
- Use transaction with FOR UPDATE to prevent race condition
- Only process once

## Validation
- [ ] Token is present in URL
- [ ] Token exists in database
- [ ] Token has not expired
- [ ] Associated restaurant, contact, conversation exist

## Error Handling
- **Token not found**: Return 404 error page
- **Database error**: Return 500 error page
- **Async processing error**: Log error, conversation may be in inconsistent state

## Security Considerations
- Tokens should be cryptographically random
- Tokens should expire (default: 2 hours)
- Do not expose internal IDs in the URL
- Use HTTPS for all link tracking

## Link Token Schema
```sql
link_tokens {
  id: UUID
  restaurant_id: UUID
  conversation_id: UUID
  contact_id: UUID
  token: VARCHAR(64) UNIQUE
  clicked: BOOLEAN DEFAULT false
  clicked_at: TIMESTAMP
  expires_at: TIMESTAMP
  created_at: TIMESTAMP
}
```
