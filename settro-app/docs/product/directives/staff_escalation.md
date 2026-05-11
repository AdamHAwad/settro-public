# Directive: Staff Escalation

## Goal
Notify restaurant staff when automated handling cannot proceed and human intervention is required.

## Escalation Triggers
Staff should be notified in the following scenarios:

### 1. Unclear YES/NO Response
- **When**: Customer responds to a Yes/No question with something unclear
- **States**: `WAITING_MISSEDCALL_YN`, `WAITING_GREETING_YN`, `WAITING_REORDER_YN`
- **Example**: "Maybe later" or "What's on the menu?"

### 2. Pickup Intent Not Detected
- **When**: Customer response doesn't indicate they want pickup
- **State**: `WAITING_PICKUP_INTENT`
- **Example**: "Do you deliver?" or "How long does pickup take?"

### 3. Name Not Extracted
- **When**: AI cannot extract a name from customer's response
- **State**: `WAITING_NAME`
- **Example**: "Thanks!" or "When will it be ready?"

### 4. "Done" Not Confirmed
- **When**: Customer response doesn't indicate order completion
- **State**: `WAITING_DONE`
- **Example**: "Still ordering" or a question

### 5. AI Classification Error
- **When**: AI service returns an error or invalid response
- **States**: Any state using AI classification
- **Action**: Treat as unclear, notify staff

### 6. System Error
- **When**: Critical system error during conversation flow
- **Action**: Notify staff with error details

## Notification Content

### Required Fields
Every staff notification must include:
- **Restaurant name**: Which restaurant this is for
- **Contact phone**: Customer's phone number (for callback)
- **Current state**: What state the conversation was in
- **Last message**: The customer's most recent message

### Optional Fields
- **Suggested action**: What staff might do next
- **Error details**: If a system error occurred
- **Conversation history**: Last few messages for context

## Notification Format

### SMS Format
```
[Restaurant Name] {notification_type}
Phone: +15551234567
State: WAITING_PICKUP_INTENT
Last msg: "Do you offer delivery?"
Action: Clarify if customer wants pickup or has other questions
```

### Email Format (if implemented)
```
Subject: [Settro] Staff action needed for {restaurant_name}

Type: {notification_type}
Phone: {contact_phone}
State: {current_state}
Time: {timestamp}

Last Customer Message:
"{last_message}"

Suggested Action:
{suggested_action}

---
Conversation ID: {conversation_id}
```

## Notification Channels

### Supported Channels
- **SMS**: Send to configured staff phone numbers
- **Email**: Send to configured staff email addresses (v1: stubbed)
- **Slack**: Post to configured Slack channel (v1: stubbed)

### Channel Configuration
Configured per restaurant in `staff_notification_targets`:
```json
[
  { "type": "sms", "target": "+15551234567" },
  { "type": "email", "target": "staff@restaurant.com" },
  { "type": "slack", "target": "#orders" }
]
```

### Fallback Behavior
If no notification targets are configured:
- Log a warning
- Event is still recorded in the database
- Staff may not be notified in real-time

## Customer Response During Escalation

### Standard Message
When escalating, send to customer:
> "A staff member will help you shortly."

### When NOT to Send
- If the escalation is due to a system error (avoid confusion)
- If the customer has opted out

## Procedure

### 1. Identify Escalation Trigger
Determine which scenario triggered the escalation.

### 2. Gather Context
Collect:
- Restaurant record
- Contact record
- Conversation record (state, last messages)
- The triggering message

### 3. Format Notification
Build the notification message with all required fields.

### 4. Send to All Targets
Iterate through `staff_notification_targets`:
- Send to each configured channel
- Record success/failure for each

### 5. Log Event
Create an event record:
- type: `staff_notified`
- payload: { message, details, notificationsSent }

### 6. Send Customer Response
If appropriate, send "staff will help" message.

## Logging Requirements

### Event Payload
```json
{
  "type": "staff_notified",
  "payload": {
    "reason": "unclear_yes_no",
    "state": "WAITING_MISSEDCALL_YN",
    "lastMessage": "Maybe later",
    "notificationsSent": [
      { "type": "sms", "target": "+15551234567", "success": true }
    ]
  }
}
```

### Monitoring
Track escalation rate per restaurant:
- High escalation rate may indicate:
  - Poor AI classification
  - Confusing message templates
  - Menu/hours questions (need FAQ bot)

## Error Handling

### Notification Failure
If a notification channel fails:
- Log the error
- Continue with remaining channels
- Return partial success

### All Channels Fail
If no notifications can be sent:
- Log critical error
- Alert system administrators
- Consider retry logic

## Security Considerations
- Do not include full message history in SMS (privacy)
- Sanitize customer messages before including in notifications
- Ensure staff notification targets are validated

## Rate Limiting
- Prevent notification spam if system is malfunctioning
- Consider max notifications per restaurant per hour
- Implement circuit breaker for repeated failures
