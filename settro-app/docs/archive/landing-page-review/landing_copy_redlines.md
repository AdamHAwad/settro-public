# Landing Copy Redlines (Implementation-Ready)

Audience: marketing + product + legal  
Source page: `https://settro.net/` (captured 2026-02-26)

## P0/P1 Redlines

### 1) POS Integrations Module
- Current:
  - `Square (Live)`
  - `Clover (Live)`
  - `ToastTab (Coming Soon)`
  - `TouchBistro (Coming Soon)`
- Proposed replacement:
  - `Square (Live)`
  - `Clover (Live)`
  - `More integrations in development`
- Reason: Toast is explicitly deprecated in runtime migration, and TouchBistro has no active app-layer implementation.

### 2) FAQ — "Does it integrate with my POS?"
- Current:
  - `Yes. Square and Clover are live today, and Toast is coming soon...`
- Proposed replacement:
  - `Yes. Square and Clover are live today. Orders are built directly in your POS and appear like your normal online orders.`
- Reason: Removes deprecated/unsupported Toast promise.

### 3) Step 1 Missed-Call Prompt Quote
- Current:
  - `Reply YES to order by text.`
- Proposed replacement:
  - `Reply to continue your order by text.`
- Reason: Runtime prompt varies by fulfillment context (`pickup/delivery` or `Yes/No`) and is not always a strict `Reply YES` script.

### 4) Setup Time FAQ
- Current:
  - `Instagram DM and Facebook Messenger ordering goes live instantly... SMS ordering takes 3-5 days...`
- Proposed replacement:
  - `Instagram and Facebook messaging can be connected immediately. SMS ordering goes live after number provisioning and compliance steps are complete.`
- Reason: Technical connect is fast, but live readiness depends on provisioning/compliance approvals.

### 5) Performance Promise
- Current:
  - `From missed call to paid order in under 5 minutes`
- Proposed replacement:
  - `From missed call to paid order in minutes, without interrupting your team`
- Reason: Current statement is a hard timing guarantee not enforced in code.

### 6) Guarantee Language
- Current:
  - `If month one doesn't pay for itself, month two is free`
- Proposed replacement (if no billing implementation yet):
  - `Talk to us about onboarding performance expectations for your location`
- Reason: No runtime billing rule currently implements the month-two-free guarantee.

## P2 Accuracy/Expansion Redlines

### 7) Capacity Claim
- Current:
  - `100+ Order Capacity`
- Proposed replacement:
  - `Built for rush-hour volume`
- Reason: No explicit throughput benchmark is codified in runtime.

### 8) Response-Time Claim
- Current:
  - `<1 min Response Time`
- Proposed replacement:
  - `Fast automated response`
- Reason: Avoid strict SLA-style timing without a formal guarantee.

### 9) Revenue Proof Claim
- Current:
  - `Join restaurants already recovering $1,000+/month`
- Proposed replacement (if no evidence packet published):
  - `Join restaurants using Settro to recover missed-order revenue`
- Reason: Hard ROI figure should be evidence-backed or softened.

## Recommended New Copy (Commit-Guided Additions)

### 10) Campaign Capability (recently expanded)
- Add in Features/Pricing context:
  - `Run targeted re-engagement campaigns across SMS, Facebook, and Instagram with delivery tracking and redemption visibility.`
- Reason: Recent commits materially expanded campaign capabilities and offer redemption infrastructure.

### 11) Studio Capability (already live in app layer)
- Add in Features/FAQ:
  - `Create and publish short-form promo reels to Instagram and Facebook directly from your dashboard.`
- Reason: Studio generation/publishing is now a meaningful differentiator and not currently represented on landing.
