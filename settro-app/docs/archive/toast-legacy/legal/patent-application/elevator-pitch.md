# Settro Elevator Pitch
## Patent Lawyer Meeting Preparation

---

## 10-Second Pitch (One-Liner)

> "Settro is the only AI ordering platform that places orders on restaurant POS systems without API integration, using browser automation while keeping payment data cryptographically isolated from the AI model."

**Key claim in one sentence:** API-less + AI-payment isolation

---

## 30-Second Pitch

> "Restaurants lose 30-40% of calls during busy hours. Settro recovers those missed calls by letting customers order via text message and social media.
>
> Here's what makes us patentable: Our AI parses natural language orders, but we don't use POS APIs like our competitors. Instead, browser automation with hardcoded selectors places orders directly on Toast's web interface—works with any restaurant, no integration needed.
>
> And critically: our AI never sees payment data. RSA-2048 encryption ensures card numbers go from the customer's browser directly to our checkout agent, completely bypassing the language model."

**Structure:** Problem → Solution → Technical differentiator #1 (browser automation) → Technical differentiator #2 (payment isolation)

---

## 60-Second Pitch (For Detailed Discussion)

> "Settro helps restaurants accept orders through SMS, Facebook Messenger, and Instagram DMs using AI—but our architecture has four patentable innovations that differentiate us from competitors like ConverseNow.
>
> **First, API-less POS integration.** While ConverseNow and similar platforms require merchant API partnerships, we use Playwright browser automation with hardcoded DOM selectors. This means any restaurant with a Toast online ordering page works immediately—no integration, no partnership required.
>
> **Second, the AI-deterministic hybrid.** Our large language model interprets customer orders into structured data, but it never touches the UI. Deterministic code with hardcoded CSS selectors executes all browser interactions. This separation makes the system reliable and auditable—the AI interprets, it doesn't act.
>
> **Third, zero-knowledge payment architecture.** We generate an RSA-2048 keypair for each order. The public key goes to the customer's payment form, they encrypt their card in-browser, and only our checkout agent—running in an isolated Modal.com environment—can decrypt it. The AI model processes the entire conversation but never receives payment credentials in any form.
>
> **Fourth, stale callback detection.** When customers modify orders, we spawn new browser agents. Our timestamp-based system prevents race conditions by rejecting callbacks from superseded agents—something we haven't seen patented in this context.
>
> We're seeking patent protection for the AI-deterministic hybrid and the payment isolation architecture specifically."

---

## Technical Talking Points for Lawyer

### Primary Novel Claim: AI-Deterministic Hybrid
- **What it is:** LLM parses natural language → structured order items; hardcoded DOM selectors execute UI interactions
- **Why it's novel:** No existing patent combines LLM interpretation with deterministic selector-based execution for POS automation
- **Competitor gap:** ConverseNow (US 11862157) uses direct POS API integration; their AI drives cart modifications via API calls

### Secondary Novel Claim: Zero-Knowledge AI Payment
- **What it is:** RSA-2048 encryption isolates payment data from AI processing context
- **Why it's novel:** Existing zero-knowledge patents (Dashlane US 10904004) focus on password management; TD Bank (US 11605070) focuses on mobile payments—neither addresses AI ordering context
- **Key distinction:** Payment encryption is not new; payment isolation FROM AN AI MODEL in an ordering system is new

### Supporting Claims
- **Stale callback detection:** Timestamp-based race condition prevention for superseded browser agents
- **19-state conversation orchestrator:** Deterministic state machine controlling browser automation lifecycle across SMS/Facebook/Instagram

---

## Framework Used: Strategic Narrative (Andy Raskin)

| Element | Application |
|---------|-------------|
| **Name the Change** | AI is transforming restaurant ordering, but creates payment security risks |
| **Show Stakes** | Exposing card data to AI models = compliance nightmare |
| **Tease Promised Land** | AI convenience WITHOUT AI seeing sensitive data |
| **Magic Gifts** | RSA encryption + deterministic execution + browser automation |
| **Present Proof** | Working system on Toast POS; prior art search shows gap |

---

## Onlyness Statement (Marty Neumeier)

> "Settro is the **only** AI ordering platform that uses browser automation instead of POS APIs while cryptographically preventing AI from accessing payment credentials."

**First blank (category):** AI ordering platform
**Second blank (difference):** Browser automation + AI-payment cryptographic isolation

---

## Anticipated Questions from Lawyer

| Question | Answer |
|----------|--------|
| "How is this different from ConverseNow?" | They require POS API integration; we use browser automation on any web-based POS. They have no payment isolation claims. |
| "Is browser automation patentable?" | Browser automation alone is not (UiPath US 12101373 covers general RPA). The combination with AI interpretation for restaurant ordering on third-party POS is novel. |
| "Will adding API support later hurt the patent?" | No—claims should cover both execution methods (browser automation OR API integration) as dependent claims under the broader AI-deterministic pattern. |
| "What's the strongest claim?" | AI-deterministic hybrid—no prior art combines LLM order parsing with deterministic selector-based POS execution. |

---

## Delivery Notes

- **Tone:** Technical and precise (not salesy—this is patent prep)
- **Emphasis points:** "API-less," "deterministic selectors," "AI never sees," "isolated environment"
- **Pause after:** Each numbered innovation to let it register
- **Goal:** Lawyer says "Let's draft claims around the AI-deterministic hybrid and payment isolation"
