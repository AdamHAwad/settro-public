# Reels Studio v3: Text-Free, True 9:16, Multi-Shot Prompt System

## Summary
This plan upgrades Studio generation so outputs are consistently:
1. No AI-baked text/logo/watermark in generated frames.
2. True vertical `9:16` for preview and publish.
3. Purposeful multi-shot pacing per template (not overwhelming), using a deterministic 3-clip stitch pipeline.

Decisions locked from this planning session:
- Generation strategy: **Multi-clip Stitch**
- Budget policy: **3 clips max per project**
- Text policy: **One auto-retry if text is detected**

## Why This Is Needed (Grounded Current-State Findings)
- `web/src/app/(dashboard)/studio/StudioClient.tsx` and template runtime currently pass `caption`/`overlay_text` context into the generation prompt path, which can encourage in-frame typography.
- `src/services/video-providers/kie-provider.js` Kling image-to-video payload currently does not enforce aspect ratio for all Kling model variants.
- Current template prompt system uses one-shot generation with shot ideas, but no deterministic multi-clip assembly.
- Your observed output confirms:
  - unexpected in-frame text
  - occasional horizontal output behavior
  - insufficient multi-shot dynamism

## Source-Backed Constraints Used
- KIE Kling image/video endpoints and fields (`duration`, model-specific inputs):  
  [Kling 2.6 Image-to-Video](https://docs.kie.ai/market/kling/image-to-video.md#kling-2-6-image-to-video)  
  [Kling v2.1 Pro](https://docs.kie.ai/market/kling/v2-1-pro.md#kling-v2-1-pro)  
  [Kling v2.5 Turbo Image-to-Video Pro](https://docs.kie.ai/market/kling/v2-5-turbo-image-to-video-pro.md#kling-v2-5-turbo-image-to-video-pro)
- Meta reels publishing constraints/specs (`9:16`, resolution/duration bounds, status polling):  
  [Instagram Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing)  
  [Facebook Reels Publishing](https://developers.facebook.com/docs/video-api/guides/reels-publishing)
- Engagement measurement capability for optimization loop:  
  [Reels Metrics (Retention Graph, Avg Time Watched)](https://developers.facebook.com/docs/graph-api/reference/video/video_insights#reels-metrics)

Inference from best-practice (not explicitly prescribed by those docs): 3-shot micro-story pacing (hook -> action -> hero) with a faster first beat and longer payoff beats improves short-form watch-through without feeling chaotic.

---

## Implementation Plan

## 1) Prompt System Upgrade to `settro.studio.prompt.v3`
### Files
- `<legacy-workspace>/src/services/studio-template-engine.js`
- `<legacy-workspace>/web/src/lib/studio-templates.ts`

### Changes
1. Introduce prompt schema version `settro.studio.prompt.v3`.
2. Remove generation-time prompt fields that can trigger rendered text:
- Remove `brand_context.call_to_action_caption` from provider prompt.
- Remove `brand_context.overlay_text_reference` from provider prompt.
- Keep caption/overlay only for publish compositor, not model prompting.
3. Add strict anti-text directive fields:
- `hard_safety_rules` add:
  - “No readable letters, words, numbers, logos, brand marks, subtitles, UI text, or watermark.”
  - “If text-like shapes appear, render them abstract/blurred and unreadable.”
- `negative_prompt` expand with:
  - `text`, `letters`, `numbers`, `typography`, `logo`, `watermark`, `subtitle`, `caption`, `signature`, `brand mark`, `poster`, `menu board`.
4. Add deterministic storyboard block per template:
- `storyboard.shots[]` each shot has:
  - `shot_id`
  - `target_duration_seconds`
  - `intent`
  - `camera`
  - `motion`
  - `transition_to_next`
  - `textlessness_priority: "strict"`

## 2) Template-by-Template Multi-Shot Recipes (3-shot, 10s total)
### Goal
Each template gets a specific non-overwhelming pacing map. Total duration remains exactly 10.0 seconds.

### Shot recipes
1. `chef_hands_prep`
- Shot 1: `2.2s` hook (ingredient macro setup)
- Shot 2: `3.4s` action (hands-only chopping rhythm)
- Shot 3: `4.4s` payoff (toss/plating hero)
- Transition: hard cut, hard cut

2. `steam_sizzle_closeup`
- Shot 1: `1.8s` hook (seasoning/texture macro)
- Shot 2: `4.2s` action (sizzle + steam bloom)
- Shot 3: `4.0s` payoff (plated gloss hero push)
- Transition: hard cut, short dissolve `80ms`

3. `wok_toss_motion`
- Shot 1: `1.6s` hook (pan ignition/pre-motion tension)
- Shot 2: `4.2s` action (toss arc + suspended ingredients)
- Shot 3: `4.2s` payoff (landing + garnish finish)
- Transition: hard cut, hard cut

4. `sauce_drizzle_finish`
- Shot 1: `2.0s` hook (clean plated setup)
- Shot 2: `4.0s` action (drizzle viscosity close-up)
- Shot 3: `4.0s` payoff (final garnish + hero hold)
- Transition: short dissolve `100ms`, short dissolve `100ms`

5. `cheese_pull_stack`
- Shot 1: `2.0s` hook (stack reveal)
- Shot 2: `4.5s` action (extended cheese pull)
- Shot 3: `3.5s` payoff (set-down + appetizing hero)
- Transition: hard cut, short dissolve `80ms`

6. `crumble_sprinkle_drop`
- Shot 1: `2.2s` hook (base composition)
- Shot 2: `4.0s` action (particle sprinkle rain)
- Shot 3: `3.8s` payoff (texture sweep finish)
- Transition: hard cut, hard cut

## 3) Generation Pipeline: Multi-Clip Stitch Assembly
### Files
- `<legacy-workspace>/src/services/studio-service.js`
- `<legacy-workspace>/src/services/video-overlay.js`
- `<legacy-workspace>/src/services/video-providers/kie-provider.js`

### Flow
1. For a single Studio generation request:
- Build 3 shot prompts from template storyboard.
- Submit up to 3 provider tasks (`5s` each) with shot-specific prompts.
2. Poll and fetch each shot clip.
3. Normalize each shot clip to strict vertical master format:
- `1080x1920`, `H.264`, fixed FPS (30), no audio.
4. Trim shots to exact target durations from template recipe.
5. Concatenate into exactly `10.0s` final source video.
6. Save assembled source to `studio-outputs` and mark generation succeeded.

### Aspect-ratio enforcement (hard guarantee)
1. Add preflight image normalization before submission:
- Convert input image into `9:16` generation canvas using safe vertical framing (preserve subject, pad with blurred background when needed).
2. For model payloads that support aspect ratio, explicitly pass `9:16`.
3. Regardless of provider response, post-normalize every segment and final stitched output to `1080x1920`.
4. If final probe is not exactly `1080x1920`, fail with explicit code `aspect_ratio_enforcement_failed`.

## 4) AI-Text Elimination Strategy
### Layered controls
1. Prompt-level hard text ban (v3 prompt changes).
2. Visual QA after generation:
- Sample frames at 20%, 50%, 80% of each shot segment.
- Run text-presence classifier (frame-level) with strict threshold.
- If detectable readable text exists: one auto-retry with strengthened anti-text negatives.
3. On second failure:
- Mark generation failed with code `text_detected_after_retry`.
- Return actionable UI message: “Model output included in-frame text; regenerated once and stopped to control credits.”

## 5) Provider Capability Matrix (No Guesswork by Model)
### Files
- `<legacy-workspace>/src/services/video-providers/kie-provider.js`

### Changes
1. Add model capability map:
- `supportsAspectRatio`
- `supportsNegativePrompt`
- `inputImageField` (`image_url` vs `image_urls`)
- `maxDurationSeconds`
2. Use capability-aware payload shaping.
3. Keep existing fallback model behavior.
4. If selected model lacks required capabilities, route to closest fallback model that satisfies storyboard requirements.

## 6) API and Type Updates
## Public/internal interface updates
1. `Studio prompt payload` schema:
- `settro.studio.prompt.v2` -> `settro.studio.prompt.v3`
- Add `storyboard.shots[]` and stricter anti-text fields.
2. Generation metadata additions (additive migration):
- `social_video_generations.provider_task_ids jsonb null`
- `social_video_generations.storyboard_plan jsonb null`
- `social_video_generations.qc_report jsonb null`
3. Web types:
- `<legacy-workspace>/web/src/lib/studio-types.ts`
  - add optional `storyboard_plan`, `qc_report` on `StudioGeneration`.
4. No breaking changes to existing `/api/studio/projects/*` routes.

## 7) UI Adjustments (No Prompt Editing, Clear Storyboard Feedback)
### Files
- `<legacy-workspace>/web/src/app/(dashboard)/studio/StudioClient.tsx`

### Changes
1. Show read-only “Shot Timeline” per selected template:
- 3 shots with durations and intent labels.
2. Add generation status details:
- `Generating shot 1/3`, `2/3`, `3/3`, then `Assembling`.
3. On QC retry:
- “Auto-correcting text artifacts (retry 1/1).”

## 8) Testing and Acceptance Criteria
## Unit tests
1. Prompt payload does not include caption/overlay text fields in provider prompt.
2. Prompt payload includes strict anti-text negatives.
3. Template storyboard duration sums equal exactly `10.0s` for all templates.
4. Provider payload is capability-aware per model id.
5. Aspect ratio normalization outputs exact `1080x1920`.
6. Text QA retry policy:
- first text detection triggers one retry
- second detection fails with `text_detected_after_retry`.

## Integration tests
1. End-to-end generation produces:
- a `succeeded` generation row
- 3 provider task IDs stored
- final `source_video_path` that probes as `1080x1920` and `10.0s`.
2. Failure path:
- forced text detection twice ends in `failed` with explicit failure code.
3. Existing publish overlay still applies only in compositor stage (no regression).

## Regression tests
1. Studio publish flow unchanged for IG/FB endpoints.
2. Quota accounting unchanged at project level (one project generation consumes one weekly unit).

## 9) Rollout and Monitoring
1. Add flag: `STUDIO_PROMPT_V3_ENABLED`.
2. Canary rollout: one internal restaurant for 24-48h.
3. Monitor:
- generation success rate
- `text_detected_after_retry` frequency
- `% outputs normalized from non-9:16`
- median generation time (expect increase due 3-clip composition)
4. Post-canary rollout to all plans.

## 10) Verification Commands
1. `npm run test:unit`
2. `npm test`
3. `cd <legacy-workspace>/web && npm run build`
4. Targeted new tests:
- `node --test tests/unit/studio-template-engine.test.js`
- `node --test tests/unit/studio-provider-kie.test.js`
- new storyboard/composition/QC test files

## Explicit Assumptions and Defaults
1. Final reel duration remains fixed at `10s`.
2. Multi-shot generation is `3 clips` max per project.
3. One auto-retry is allowed for detected in-frame text.
4. Weekly quota is charged **per project generation request**, not per internal shot task.
5. Text overlay remains publish-time compositing only, never model-generated.
6. If model capability and requested constraints conflict, fallback model selection is automatic and logged.
