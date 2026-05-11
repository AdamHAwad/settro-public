# Privacy + Terms Redlines (Exact Amendment Language)

Date: 2026-02-26  
Purpose: implementation-grade legal text edits for counsel review prior to Meta submission.

## Privacy Policy Redlines

### Privacy Redline 1: Channel Scope
- Replace all occurrences of:
  - `SMS, Instagram DM, and WhatsApp`
  - `Instagram/WhatsApp`
  - `WhatsApp ID`
- With:
  - `SMS, Facebook Messenger, and Instagram Direct Messages`
  - `Facebook/Instagram`
  - `Facebook or Instagram user ID (where applicable)`
- Rationale: runtime channels are SMS + FB + IG; no active WhatsApp messaging implementation.

### Privacy Redline 2: Processor Table
- Replace current processor row:
  - `GoHighLevel / Lead Connector — SMS delivery, A2P 10DLC routing...`
- With:
  - `Twilio — SMS delivery, phone number provisioning, carrier routing`
- Keep Stripe + Meta rows, but update Meta row label to:
  - `Meta (Facebook & Instagram) — Messenger/Instagram messaging APIs`
- Rationale: align processor disclosures with actual runtime architecture.

### Privacy Redline 3: Opt-Out/Help Disclosure
- Replace footer disclosure text:
  - `Reply STOP to opt out, HELP for help...`
- With:
  - `Reply BYE to cancel. You can also reply STOP, UNSUBSCRIBE, CANCEL, END, or QUIT to opt out. Reply HELP for support.`
- Rationale: reflects outbound footer behavior and accepted inbound opt-out keywords.

### Privacy Redline 4: Consent Statement
- Replace:
  - `We require an explicit "YES" reply before proceeding by SMS...`
- With:
  - `We require explicit customer consent before promotional SMS and store consent evidence (including opt-in source and timestamp).`
- Rationale: avoids overfitting to a single literal keyword while preserving compliance intent.

### Privacy Redline 5: Add Meta Deletion Section
- Add section text:
  - `Meta Data Deletion Requests: If you submit a deletion request through Facebook or Instagram, we process it through our designated deletion callback workflow and provide a request confirmation code.`
- Rationale: aligns public policy with Meta callback requirement.

## Terms of Service Redlines

### Terms Redline 1: Service Description Scope
- Replace:
  - `SMS, Instagram DM, and WhatsApp (soon)`
- With:
  - `SMS, Facebook Messenger, and Instagram Direct Messages`
- Rationale: remove unsupported/undelivered WhatsApp promise.

### Terms Redline 2: SMS Provider Statement
- Replace:
  - `We use GoHighLevel ...`
- With:
  - `We use Twilio for SMS delivery and phone-number infrastructure, including A2P 10DLC registration workflows.`
- Rationale: processor and infrastructure accuracy.

### Terms Redline 3: Pricing Section
- Replace custom-quote base pricing language with:
  - `As of [effective date], standard monthly plans are: Settro Minimal ($29/month), Settro Growth ($59/month), and Settro Scale ($89/month). Enterprise/custom pricing may apply for multi-location or custom integration agreements.`
- Rationale: align legal text with live product billing model.

### Terms Redline 4: Included Features Scope
- Replace mentions of WhatsApp in included usage with:
  - `SMS, Facebook Messenger, and Instagram Direct Messages (subject to platform availability and approvals).`
- Rationale: legal truthfulness + platform caveat.

### Terms Redline 5: Performance/Guarantee Language
- If keeping the landing guarantee is not operationalized, add:
  - `Any promotional guarantees are subject to separate written offer terms and are not automatic unless explicitly stated in your order form or invoice.`
- Rationale: prevent unenforceable implied guarantees.

## Shared Global Redline

### Add implementation caveat to both pages
- Add near service-description sections:
  - `Certain features require third-party platform approval, account configuration, and ongoing compliance status.`
- Rationale: avoids strict-liability interpretation for external dependency delays.
