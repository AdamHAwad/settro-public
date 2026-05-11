# Agent Two-Tier & Upstream Menu Matcher Plan

## Goals
- Reduce LLM calls and runtime by using a deterministic fast path with provider-aware selectors.
- Only invoke LLM when deterministic paths fail or are ambiguous (minimal evidence bundle).
- Upstream normalize the user order against the restaurant’s ordering URL and confirm via SMS before spawning the agent.
- Keep the existing callback contracts intact; keep changes backwards compatible.

## Work Items & Status
1. **Upstream menu matcher (ordering URL) and user confirmation**  
   - Reuse existing scraper pattern to extract menu JSON from `ordering_url`.  
   - AI matcher to map user order text → canonical items (qty/modifiers) from the scraped menu.  
   - SMS confirmation flow (OK/CHANGE) before agent spawn.  
   - Store `normalized_items` JSON on the order; pass to agent payload.  
   - **Status:** Not started.

2. **Agent payload support for `normalized_items`**  
   - Accept optional `normalized_items` when spawning the agent.  
   - If present, derive `requested_items_list` from normalized items; otherwise, fallback to existing parsing.  
   - **Status:** Not started.

3. **Two-tier agent loop (deterministic fast path + LLM fallback)**  
   - Provider router (toast/square/stripe/unknown) with selector maps for add-to-cart, required modifiers, cart access.  
   - Deterministic attempts first; on failure/ambiguity, send minimal evidence (clipped JPEG or small text) to LLM.  
   - Maintain checkout redaction and `secure_type` for payment fields.  
   - **Status:** In progress (basic provider hints exist; needs full fast-path + fallback flow).

4. **Performance/cost tightening**  
   - Resource blocking (images/media/fonts/trackers) with allowlist by host.  
   - Clip screenshots; limit text to key regions; keep checkout screenshots/text suppressed.  
   - Short default timeouts and early exit after `cart_ready`.  
   - **Status:** Partially done (checkout redaction); resource blocking and clipping not started.

5. **Idempotency & safety for payment signal**  
   - Mark `payment_processed` in DB to avoid double checkout on retries; clear payment signal after consumption.  
   - **Status:** Not started.

## Compatibility Notes
- Callbacks remain unchanged (`cart_ready`, `order_complete`, `error`, `clarification_needed`).
- `normalized_items` is optional to avoid breaking existing flows.
- Checkout continues to avoid screenshots/text and uses `secure_type` for sensitive fields.

## Next Steps (execution order)
1) Implement agent payload support for `normalized_items` and derive requested items from it when present.  
2) Add resource blocking and screenshot/text clipping logic.  
3) Build deterministic fast-path functions per provider and wrap LLM fallback with minimal evidence bundles.  
4) Add upstream menu matcher + SMS confirmation hook before spawning agent.  
5) Add payment idempotency flag to avoid double checkout on retries.
