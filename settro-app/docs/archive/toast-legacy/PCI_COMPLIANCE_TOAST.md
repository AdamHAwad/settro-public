# PCI-DSS Compliance Documentation

This document describes Settro's approach to PCI-DSS (Payment Card Industry Data Security Standard) compliance for handling payment card data.

## Overview

Settro processes payment card data to enable AI-powered ordering for restaurant customers. This document outlines the security controls implemented to protect cardholder data.

## Scope

Settro's payment handling involves:

1. **Customer Payment Form** - `/pay/[token]` supports two provider-specific flows:
   - Toast: Settro card form fields (RSA-encrypted before storage)
   - Square: Square Web Payments SDK embedded card form (tokenization in-browser)
2. **Payment API** - Provider-specific handling:
   - Toast: encrypts and stores card data for agent processing
   - Square: forwards Square tokenized `sourceId` (nonce) to the backend payment endpoint
3. **Ordering Agent (Toast only)** - Decrypts card data and fills Toast checkout form (deterministic, no AI involved)
4. **Stripe Subscription Billing** - Restaurant subscription payments (handled entirely by Stripe)

**Critical Security Design:** The AI model (Claude) **never sees card data**. The checkout form filling is performed by deterministic code using hardcoded CSS selectors, not AI-driven navigation. This is essential because the AI models are not locally hosted.

## Security Controls

### 1. Card Data Encryption

**Requirement**: PCI-DSS 3.4 - Render PAN unreadable anywhere it is stored

**Implementation**:
- **Toast flow**:
  - Card data is encrypted using RSA-2048 with OAEP padding and SHA-256 hashing
  - Each order session generates a unique public/private keypair
  - Card data is encrypted immediately upon receipt at the API layer
  - The private key is only accessible to the ordering agent processing the order
- **Square flow**:
  - Settro does not accept PAN/CVV fields for Square orders
  - The browser renders Square's embedded card form (Square Web Payments SDK) and tokenizes the card data
  - Settro servers receive only the tokenized `sourceId` (nonce) for use with Square Payments API

**Files**:
- Toast:
  - `web/src/app/api/pay/[token]/route.ts` - Encryption function
  - `src/services/modal-client.js` - Keypair generation
- Square:
  - `web/src/app/pay/[token]/page.tsx` - Square Web Payments SDK initialization + tokenization
  - `src/routes/square.js` - Backend payment endpoint (`/api/square/process-payment`)
  - `src/services/square-payment-client.js` - Square Payments API calls

### 2. Prohibition of Sensitive Authentication Data Storage

**Requirement**: PCI-DSS 3.2 - Do not store sensitive authentication data after authorization

**Implementation**:
- Toast:
  - CVV/CVC is encrypted with the card number and passed to the agent for immediate use
  - After the order is completed or fails, CVV data is no longer accessible
  - Encrypted card data is automatically deleted after 24 hours via scheduled job
- Square:
  - PAN/CVV are never collected by Settro for Square orders (Square tokenizes in-browser)
  - Settro stores and transmits only the Square `sourceId` nonce and order metadata

**Files**:
- `supabase/migrations/20260122_pci_compliance.sql` - Cleanup function

### 3. Data Retention Policy

**Requirement**: PCI-DSS 3.1 - Limit storage amount and retention time

**Implementation**:
- Encrypted card data (Toast): **24 hours maximum** (auto-deleted hourly)
- Verification codes: Cleared after order completion + 24 hours
- Payment tokens: Expire after **15 minutes**

**Cleanup Schedule** (via pg_cron):
- `cleanup_expired_card_data()` - Runs hourly at minute 0
- `cleanup_verification_codes()` - Runs hourly at minute 30

### 4. Secure Logging

**Requirement**: PCI-DSS 10.3 - Protect audit trail files from unauthorized modifications

**Implementation**:
- Card numbers, CVV, and expiration dates are **never logged**
- All error handlers use `createSafeErrorLog()` to sanitize potential card data
- PCI audit events are logged with prefix `[PCI-AUDIT]` for easy filtering
- When card numbers must be referenced, only the masked last 4 digits are logged

**Files**:
- `web/src/lib/pci-compliance.ts` - Next.js sanitization utilities
- `src/lib/pci-compliance.js` - Node.js sanitization utilities

**Sanitized Fields**:
- `number`, `card_number`, `cardNumber`, `pan`
- `cvc`, `cvv`, `cvv2`, `cvc2`, `security_code`, `securityCode`
- `exp_month`, `expMonth`, `exp_year`, `expYear`, `expiration`, `expiry`
- `encrypted_card`, `encryptedCard`
- `api_key`, `apiKey`

### 5. Sensitive Data Encryption at Rest

**Requirement**: PCI-DSS 3.5 - Protect keys used to secure cardholder data

**Implementation**:
- Settro includes AES-256-GCM helpers for encrypting sensitive values stored in the database.
- Encryption key is derived from the Supabase service role key using PBKDF2.
- Data is decrypted only when needed (just before use).

**Important implementation detail**:
- Not all tokens in the system are currently stored encrypted. For example, Square OAuth tokens are stored under `restaurants.ordering_site_config` as returned by the Square OAuth exchange/refresh flows.

**Functions**:
- `encryptSensitiveData(plaintext)` - Encrypts data for storage
- `decryptSensitiveData(encrypted)` - Decrypts data for use
- Both functions support transparent migration from plaintext

### 6. Secure Transmission

**Requirement**: PCI-DSS 4.1 - Use strong cryptography and security protocols

**Implementation**:
- All API endpoints require HTTPS (enforced by Vercel/Supabase)
- Payment form only accepts connections over TLS
- Webhook endpoints validate signatures before processing

### 7. Access Control

**Requirement**: PCI-DSS 7 - Restrict access to cardholder data by business need-to-know

**Implementation**:
- Payment API uses token-based authentication (payment tokens)
- Admin clients use Supabase service role (server-side only)
- Row-Level Security (RLS) policies restrict database access
- Agent sessions are isolated per order

## Data Flow

### Toast Flow (RSA to Modal Agent)

```
Customer Browser          Payment API              Agent Session
      |                        |                        |
      |  1. Enter card data    |                        |
      |----------------------->|                        |
      |                        |                        |
      |                  2. Encrypt with RSA            |
      |                  3. Store encrypted             |
      |                        |----------------------->|
      |                        |                        |
      |                        |  4. Poll for payment   |
      |                        |<-----------------------|
      |                        |                        |
      |                        |  5. Return encrypted   |
      |                        |----------------------->|
      |                        |                        |
      |                        |  6. Decrypt & use      |
      |                        |  7. Complete checkout  |
      |                        |                        |
      |                  8. Delete after 24h            |
      |                        |                        |
```

### Square Flow (In-Browser Tokenization)

```
Customer Browser                Settro APIs                  Square
      |                            |                          |
      |  1. Embedded card form     |                          |
      |     (Square.js)            |                          |
      |--------------------------->|                          |
      |  2. Tokenize -> sourceId   |                          |
      |--------------------------->|                          |
      |  3. POST sourceId          |                          |
      |     /api/pay/[token]       |                          |
      |--------------------------->|                          |
      |                            |  4. POST /api/square/    |
      |                            |     process-payment      |
      |                            |------------------------->|
      |                            |  5. payments.create      |
      |                            |     (sourceId)           |
      |                            |<-------------------------|
      |                            |  6. order marked         |
      |                            |     completed            |
      |                            |                          |
```

## Stripe Integration

Restaurant subscription billing uses Stripe Checkout and Billing Portal. This follows PCI-DSS best practice of delegating card storage to a PCI Level 1 compliant service provider.

**Stripe handles**:
- Card tokenization
- Recurring billing
- Card-on-file storage
- PCI compliance for subscription payments

**Settro stores only**:
- `stripe_customer_id` - Stripe's customer reference (not sensitive)
- `stripe_subscription_id` - Stripe's subscription reference (not sensitive)

## Audit Trail

PCI audit events are logged in a structured format:

```
[PCI-AUDIT] PAYMENT_SUBMITTED: {"timestamp":"2024-01-21T10:00:00Z","event":"PAYMENT_SUBMITTED","orderId":"abc-123","maskedCard":"****-****-****-1234"}
[PCI-AUDIT] PAYMENT_ENCRYPTED: {"timestamp":"2024-01-21T10:00:00Z","event":"PAYMENT_ENCRYPTED","orderId":"abc-123","encryptionMethod":"RSA-OAEP-SHA256"}
[PCI-AUDIT] CARD_DATA_DELETED: {"timestamp":"2024-01-22T10:00:00Z","event":"CARD_DATA_DELETED","sessionCount":15}
```

## Compliance Validation

### Pre-Deployment Checklist

- [ ] All card data fields are encrypted before storage
- [ ] No card data appears in application logs
- [ ] Payment tokens expire after 15 minutes
- [ ] Encrypted card data cleanup job is scheduled
- [ ] API keys are encrypted at rest
- [ ] HTTPS is enforced on all endpoints

### Regular Reviews

1. **Monthly**: Review audit logs for `[PCI-AUDIT]` events
2. **Quarterly**: Verify cleanup jobs are running successfully
3. **Annually**: Full PCI-DSS compliance assessment

## Incident Response

If a potential card data breach is suspected:

1. Immediately disable affected payment endpoints
2. Review audit logs for unauthorized access
3. Notify the security team and legal counsel
4. Follow Settro's incident response procedure
5. Report to card brands as required by PCI-DSS 12.10

## Related Files

- `web/src/lib/pci-compliance.ts` - Next.js PCI utilities
- `src/lib/pci-compliance.js` - Node.js PCI utilities
- `web/src/app/api/pay/[token]/route.ts` - Payment API
- `web/src/app/api/pay/[token]/verify/route.ts` - Verification API
- `src/services/order-orchestrator.js` - Agent spawning with decrypted keys
- `web/src/app/pay/[token]/page.tsx` - Square Web Payments SDK UI (Square orders)
- `src/routes/square.js` - Square backend endpoints
- `src/services/square-payment-client.js` - Square Payments API wrapper
- `supabase/migrations/20260122_pci_compliance.sql` - Database cleanup functions

## Version History

| Date | Version | Changes |
|------|---------|---------|
| 2026-01-21 | 1.0 | Initial PCI compliance implementation |
