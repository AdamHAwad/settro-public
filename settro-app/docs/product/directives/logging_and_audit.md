# Directive: Logging and Audit

## Goal
Maintain a comprehensive, immutable audit trail of all system events for debugging, compliance, and analytics.

## Event Types

### Communication Events
| Type | Description |
|------|-------------|
| `inbound_sms` | Customer sent an SMS message |
| `outbound_sms` | System sent an SMS message |
| `inbound_call` | Customer called the Settro number |
| `dial_result` | Twilio reported the outcome of a forwarded call |
| `link_click` | Customer clicked a tracked ordering link |

### Processing Events
| Type | Description |
|------|-------------|
| `state_transition` | Conversation state changed |
| `ai_classification` | AI classification was performed |
| `timeout` | Conversation timed out |
| `staff_notified` | Staff was notified of an escalation |

## Events Table Schema

```sql
CREATE TABLE events (
  id UUID PRIMARY KEY,
  restaurant_id UUID NOT NULL,
  conversation_id UUID,
  contact_id UUID,
  type event_type NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  idempotency_key VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## Event Payloads

### inbound_sms
```json
{
  "message": "Yes, I'd like to order",
  "messageSid": "SM1234...",
  "from": "+15551234567",
  "to": "+15559876543"
}
```

### outbound_sms
```json
{
  "body": "Hi, this is Demo Restaurant...",
  "messageSid": "SM5678...",
  "to": "+15551234567",
  "from": "+15559876543",
  "status": "sent"
}
```

### inbound_call
```json
{
  "from": "+15551234567",
  "to": "+15559876543",
  "callSid": "CA1234..."
}
```

### dial_result
```json
{
  "dialCallStatus": "no-answer",
  "dialCallDuration": 0,
  "callSid": "CA1234...",
  "callerPhone": "+15551234567"
}
```

### link_click
```json
{
  "token": "abc123...",
  "tokenId": "uuid",
  "redirectUrl": "https://order.restaurant.com"
}
```

### state_transition
```json
{
  "from": "IDLE",
  "to": "WAITING_MISSEDCALL_YN",
  "trigger": "missed_call"
}
```

### ai_classification
```json
{
  "classificationType": "yes_no",
  "input": "Yeah sure",
  "output": {
    "classification": "YES",
    "confidence": 0.95
  }
}
```

### timeout
```json
{
  "state": "WAITING_MISSEDCALL_YN",
  "expired_at": "2024-01-15T14:30:00Z"
}
```

### staff_notified
```json
{
  "reason": "unclear_response",
  "state": "WAITING_PICKUP_INTENT",
  "lastMessage": "Do you deliver?",
  "notificationsSent": [
    { "type": "sms", "target": "+15551111111", "success": true }
  ]
}
```

## Idempotency

### Purpose
Prevent duplicate events when webhooks are retried.

### Implementation
1. Generate idempotency key before processing
2. Check if key exists in events table
3. If exists, return existing event ID
4. If not, process and insert with key

### Key Patterns
| Event Source | Key Pattern |
|--------------|-------------|
| Inbound call | `call_{CallSid}` |
| Dial result | `dial_result_{CallSid}` |
| Inbound SMS | `sms_{MessageSid}` |
| Simulated events | `sim_{type}_{uuid}` |

### Query
```sql
SELECT id FROM events WHERE idempotency_key = $1
```

## Logging Requirements

### Every Event Must Include
- `id`: Unique UUID
- `restaurant_id`: Which restaurant
- `type`: Event type enum
- `payload`: Event-specific data
- `created_at`: UTC timestamp

### Optional Fields
- `conversation_id`: If related to a conversation
- `contact_id`: If related to a contact
- `idempotency_key`: For webhook deduplication

## Structured Logging

### Console Output Format
```
2024-01-15T14:30:00.000Z [INFO] Inbound SMS: +15551234567 -> +15559876543: "Yes" (SM1234...)
2024-01-15T14:30:01.000Z [INFO] State transition: IDLE -> WAITING_MISSEDCALL_YN
2024-01-15T14:30:02.000Z [INFO] AI classification: yes_no -> YES (0.95)
```

### Log Levels
- **ERROR**: System failures, exceptions
- **WARN**: Recoverable issues, escalations
- **INFO**: Normal operations, events
- **DEBUG**: Detailed processing (dev only)

## Data Retention

### Default Policy
- Events: Retain indefinitely (audit requirement)
- Consider archiving after 1 year

### Compliance Considerations
- PII (phone numbers) stored in events
- May need data deletion capability for GDPR/CCPA
- Consider pseudonymization for archived data

## Querying Events

### Recent Events for Conversation
```sql
SELECT * FROM events
WHERE conversation_id = $1
ORDER BY created_at DESC
LIMIT 50
```

### Events by Type for Restaurant
```sql
SELECT * FROM events
WHERE restaurant_id = $1 AND type = $2
ORDER BY created_at DESC
LIMIT 100
```

### Event Counts for Analytics
```sql
SELECT type, COUNT(*) as count
FROM events
WHERE restaurant_id = $1
  AND created_at >= NOW() - INTERVAL '24 hours'
GROUP BY type
```

## Security Considerations

### Sensitive Data
- Customer phone numbers are PII
- Message contents may contain personal info
- Do NOT log authentication tokens or secrets

### Access Control
- Events table should have restricted access
- Only authorized services can write events
- Read access for analytics/support tools

### Audit of Audit
Consider logging who accessed the audit log (for compliance).

## Monitoring and Alerting

### Key Metrics
- Events per minute (by type)
- Error rate
- Duplicate event rate (idempotency hits)
- AI classification error rate

### Alerts
- Sudden drop in events (system down?)
- Spike in errors
- High escalation rate
- AI service failures

## Disaster Recovery

### Backup Strategy
- Regular database backups
- Point-in-time recovery capability

### Data Integrity
- Events are append-only (never updated)
- Use transactions for related events
- Verify referential integrity
