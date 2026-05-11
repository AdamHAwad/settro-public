# Reels Studio Prompt Upgrade Plan: Appetite-Optimized v4 (9:16, 9s, Native Multishot)

## Summary
This plan upgrades Studio generation prompts to apply the report’s highest-confidence appetite and buying-intent findings while preserving current hard constraints and architecture.

Locked decisions from this planning pass:
- Scope: **Prompt System + Guardrails only** (no new analytics ingestion pipeline in this delivery).
- Rollout: **Immediate default for all restaurants** (no staged flag rollout).
- Format remains: **Kling native multishot, 3 shots x 3s = 9s total, 9:16**.
- Safety remains: **no readable in-frame text/logos/watermarks, no faces/eyes/full heads, hands/forearms only**.

---

## Current-State Grounding (What Exists Now)
- Prompt generation is centralized in `<legacy-workspace>/src/services/studio-template-engine.js` with:
  - `settro.studio.prompt.v3`
  - `buildRuntimePromptPayload(...)`
  - `buildKlingMultiShotTaskInput(...)`
- Generation orchestration is in `<legacy-workspace>/src/services/studio-service.js` (Kling native multishot path already active).
- Web template metadata is in `<legacy-workspace>/web/src/lib/studio-templates.ts`.
- UI timeline rendering is in `<legacy-workspace>/web/src/app/(dashboard)/studio/StudioClient.tsx`.
- Existing guardrails already include anti-text and no-face policies, but prompts are not yet aligned to the report’s rewritten appetite-optimized storyline and sensory hierarchy.

---

## Implementation Plan

## 1) Introduce Prompt Recipe Version `settro.studio.prompt.v4`
### Files
- `<legacy-workspace>/src/services/studio-template-engine.js`
- `<legacy-workspace>/src/services/studio-service.js`
- `<legacy-workspace>/web/src/lib/studio-types.ts`

### Changes
1. Set prompt schema/version to `settro.studio.prompt.v4`.
2. Add additive metadata fields in payload/storyboard plan:
- `prompt_recipe_version: "appetite_v1"`
- `psychology_objective: "hunger_stimulation_and_dm_intent"`
- `evidence_priority: ["ready_to_eat", "consumption_simulation", "thermal_motion", "freshness_gloss", "vivid_realistic_color"]`
3. Persist these in `storyboard_plan` JSON (no migration required because `storyboard_plan` is JSONB).

## 2) Replace All Template Prompt Recipes with Report-Aligned v4 Content
### File
- `<legacy-workspace>/src/services/studio-template-engine.js`

### Rule Set Applied Across All Templates
1. Shot architecture must be:
- Shot 1: **Ready-to-eat sensory hook**
- Shot 2: **Skill/process proof (short, low cognitive load)**
- Shot 3: **Edible reward/consumption simulation hold before CTA overlay**
2. Maintain strict continuity:
- Same dish identity, same ingredients, same setting, consistent palette.
3. Keep per-shot differentiation:
- Unique action + unique camera + unique motion for every shot.
4. Keep durations fixed:
- `3`, `3`, `3` seconds exactly.

### Per-Template Content Update
Implement the report’s revised main prompt + shot prompts for:
1. `chef_hands_prep`
2. `steam_sizzle_closeup`
3. `wok_toss_motion`
4. `sauce_drizzle_finish`
5. `cheese_pull_stack`
6. `crumble_sprinkle_drop`

Use the exact rewritten prompt intent from the PDF, adapted only where needed for char limits and parser safety.

## 3) Add Template-Specific Risk Flags + Negative Terms
### File
- `<legacy-workspace>/src/services/studio-template-engine.js`

### Changes
1. Add `risk_flags` per template (from report JSON appendix), e.g.:
- `warped_hands`, `flicker`, `floating_utensils`, `plastic_cheese`, `text_artifacts`, `messy_background`, etc.
2. Add global negative-term baseline plus per-template additive negatives.
3. Ensure main prompt explicitly includes stability directives:
- `filmic realism`, `stable motion`, `no flicker`, `no warped hands`, `no floating utensils`.
4. Include `risk_flags` into `storyboard_plan` so runtime/UI can reference them.

## 4) Strengthen Prompt Length Strategy Without Losing High-Priority Semantics
### File
- `<legacy-workspace>/src/services/studio-template-engine.js`

### Changes
1. Keep current hard caps:
- Main prompt <= `900` chars
- Each shot prompt <= `500` chars
2. Implement deterministic truncation priority:
- Never truncate/remove: no-text/no-face hard rules, duration/shot identity.
- Trim lower-priority stylistic extras first.
3. Add explicit unit tests for semantic preservation under clamp.

## 5) Update Dashboard Template Metadata to Match v4 Narrative
### Files
- `<legacy-workspace>/web/src/lib/studio-templates.ts`
- `<legacy-workspace>/web/src/app/(dashboard)/studio/StudioClient.tsx`

### Changes
1. Replace template descriptions/hero actions/shot intent labels with v4 appetite framing language.
2. Keep UI simple/read-only; no prompt editing.
3. Ensure timeline labels clearly reflect:
- Hook -> Process -> Reward (or equivalent per template).
4. Keep button/status copy consistent with 9-second output.

## 6) Keep API Surface Stable; Additive Metadata Only
### Files
- `<legacy-workspace>/web/src/app/api/studio/projects/route.ts`
- `<legacy-workspace>/web/src/app/api/studio/projects/[id]/route.ts`
- `<legacy-workspace>/src/services/studio-service.js`
- `<legacy-workspace>/web/src/lib/studio-types.ts`

### Changes
1. No new endpoints.
2. No breaking response changes.
3. Add optional typed fields in `StudioStoryboardPlan` / `StudioGeneration` for:
- `prompt_recipe_version`
- `psychology_objective`
- `risk_flags`
4. Ensure generation metadata from backend includes these fields.

## 7) Rollout Strategy (Immediate Default for All)
### Files
- `<legacy-workspace>/src/services/studio-template-engine.js`
- `<legacy-workspace>/src/services/studio-config.js` (only if needed)

### Changes
1. Make v4 prompt recipe the default active behavior immediately.
2. Keep existing fallback logic for provider/model errors unchanged.
3. Do not add a new rollout gate for this release (per selected rollout decision).

---

## Important Public API / Interface / Type Changes
1. `StudioStoryboardPlan` (additive fields):
- `prompt_recipe_version?: string`
- `psychology_objective?: string`
- `risk_flags?: string[]`
2. `storyboard_plan` JSON persisted in `social_video_generations` includes above additive fields.
3. No route/path changes under `/api/studio/*`.
4. No DB migration required for these additions (JSONB payload extension only).

---

## Test Cases and Scenarios

## Unit Tests
1. `tests/unit/studio-template-engine.test.js`
- All templates still sum to exactly `9.0s`.
- Each template has exactly 3 shots x 3s.
- Main prompt includes hard rules for no text + no faces.
- Each shot prompt remains <=500 chars.
- Shot prompts within a template are distinct (intent/camera/motion signatures).
- v4 fields present in runtime payload (`prompt_recipe_version`, `psychology_objective`, `risk_flags`).
2. `tests/unit/studio-provider-kie.test.js`
- Multishot payload shape unchanged (`multi_shots=true`, `multi_prompt` preserved).
- Duration remains `9`.
3. `tests/unit/studio-template-engine.test.js` additional clamp test
- Under forced low max chars, hard safety rules still survive truncation.

## Integration / Worker
1. Studio generation flow still transitions successfully:
- `submitted -> processing -> succeeded`
2. `storyboard_plan` persisted with v4 metadata.
3. `qc_report` behavior unchanged (including OCR-skip graceful path).

## UI Regression
1. Template cards + shot timeline render updated copy correctly.
2. Existing create/save/generate/publish flows remain unchanged functionally.
3. No re-introduction of user prompt editing.

## Acceptance Scenarios (Manual)
1. Generate one reel per template and verify:
- 9:16 final output
- ~9 seconds duration
- No readable in-frame text
- No visible faces
- Clear shot differentiation with continuity
- Appetite cues visible (ready-to-eat hook, process proof, edible payoff)

---

## Verification Commands
1. `cd <legacy-workspace> && node --test tests/unit/studio-template-engine.test.js`
2. `cd <legacy-workspace> && node --test tests/unit/studio-provider-kie.test.js`
3. `cd <legacy-workspace> && npm run test:unit`
4. `cd <legacy-workspace> && npm test`
5. `cd <legacy-workspace>/web && npm run build`

---

## Explicit Assumptions and Defaults
1. This release implements **prompt/guardrail changes only**; no full analytics ingestion or automated experimentation framework is included.
2. Existing DM/order funnel attribution remains unchanged in this release.
3. Overlay text remains post-composited and never model-generated.
4. Model remains Kling 3.0 native multishot path.
5. Rollout is immediate default for all restaurants (no canary gate in this delivery).
6. Report-derived prompt rewrites are treated as best-current recipe and validated via follow-up production metrics/testing in a separate phase.
