# PCI-DSS Compliance (Square + Clover)

This document describes Settro's approach to PCI-DSS compliance for payment handling when integrated with Square and Clover.

## Critical Design Constraint

The AI model never sees card data. Payment collection and tokenization are handled by provider-controlled client-side components (Square/Clover), and Settro servers receive only tokenized payment references.

## Scope

Settro's payment handling involves:

1. Hosted payment page - `/pay/[token]`
   - Square: tokenization via Square Web Payments SDK
   - Clover: tokenization via Clover hosted fields / ecommerce tokenization
2. Payment API - `web/src/app/api/pay/[token]/route.ts`
   - Validates the payment token
   - Forwards the tokenized payment reference to the backend provider endpoint
3. Stripe subscription billing (restaurant subscriptions)
   - Handled entirely by Stripe (Settro stores only Stripe IDs)

## Security Controls

### 1. Prohibition of Raw Card Data Storage

Settro does not store PAN/CVV/expiry. It stores only:
- Provider token(s) required to capture a payment (e.g., Square `sourceId`, Clover token source)
- Order metadata needed to complete the order lifecycle

### 2. Secure Logging

Card numbers, CVV, and expiration dates are never logged. Error handlers sanitize potential payment-related payloads.

Files:
- `web/src/lib/pci-compliance.ts`
- `src/lib/pci-compliance.js`

### 3. Token Expiry / Retention

Payment links are short-lived and should be treated as secrets. Any provider token references are retained only as long as needed to complete the order lifecycle and reconcile errors.

## Data Flows

### Square (In-Browser Tokenization)

```text
Customer Browser -> Square SDK tokenizes card -> sourceId
Customer Browser -> POST /api/pay/[token] { square_source: sourceId }
Settro Backend -> Square Payments API capture
```

### Clover (In-Browser Tokenization)

```text
Customer Browser -> Clover hosted fields tokenize card -> token
Customer Browser -> POST /api/pay/[token] { clover_source: token }
Settro Backend -> Clover payment capture + order finalization
```

