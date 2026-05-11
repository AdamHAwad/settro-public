# Social Reels Studio (AI Video + DM-to-Order Publishing)

## Summary
I’m applying scratchpad rule: trace runtime entrypoints before proposing shared logic changes.  
Build a new dashboard tab for “Reels Studio” that lets a restaurant upload one image, generate a cinematic short video, edit caption + editable overlay text, preview, and publish to Instagram Reels + Facebook Reels from one review screen.  
Launch defaults locked from your decisions: all plans with weekly caps, review-then-publish flow, 9:16 10s no music, strict safety checks, 90-day retention, both channels preselected.

## Implementation Plan

### 1. Data Model + Migrations
Create one migration at `<legacy-workspace>/supabase/migrations/<timestamp>_social_reels_studio.sql` with these tables and constraints:

1. `social_video_projects`
- `id uuid pk`
- `restaurant_id uuid not null`
- `created_by uuid not null`
- `input_image_path text not null`
- `prompt text not null`
- `caption text not null default 'DM to order'`
- `overlay_text text not null default 'DM to order'`
- `overlay_style jsonb not null` (position, font size, color, background opacity)
- `status text check in ('draft','generating','ready','failed','publishing','published')`
- `last_generation_id uuid null`
- `created_at`, `updated_at`

2. `social_video_generations`
- `id uuid pk`
- `project_id uuid not null`
- `restaurant_id uuid not null`
- `provider text not null`
- `model_alias text not null` (`seedance_latest` or `kling_latest`)
- `resolved_model_id text not null`
- `external_task_id text null`
- `status text check in ('queued','submitted','processing','succeeded','failed','timed_out')`
- `source_video_path text null`
- `failure_code text null`
- `failure_message text null`
- `started_at`, `completed_at`, `created_at`

3. `social_video_publications`
- `id uuid pk`
- `project_id uuid not null`
- `restaurant_id uuid not null`
- `channel text check in ('instagram','facebook')`
- `status text check in ('queued','processing','succeeded','failed')`
- `overlay_video_path text null`
- `platform_media_id text null`
- `platform_post_id text null`
- `failure_code text null`
- `failure_message text null`
- `created_at`, `completed_at`

4. Indexes + RLS
- Add restaurant/time indexes for quota checks.
- Mirror RLS style used by campaigns migrations so only members of `user_restaurants` can access their rows.
- Service role full access for backend workers.

5. Storage buckets
- `studio-inputs` private.
- `studio-outputs` private.
- Signed URLs generated on demand for provider ingestion and Meta publishing.

### 2. Entitlements + Quotas
Add plan-aware quota helper in `<legacy-workspace>/web/src/lib/plan-gate.ts`:

1. `checkStudioAccess(supabase, userId)` returns:
- `allowed: true` for `minimal`, `growth`, `scale`.
- Weekly cap: minimal=1, growth=2, scale=3 (your latest instruction).
- Used count in rolling 7 days from chargeable generations.

2. Chargeable rule
- Count generation when provider task is accepted (`status='submitted'`).
- Do not count validation failures before provider submit.

### 3. Provider Gateway (Hybrid Strategy)
Implement provider abstraction in backend under `<legacy-workspace>/src/services/video-providers/`:

1. Interface
- `createTask(input): { externalTaskId }`
- `getTask(externalTaskId): { state, resultUrl, error }`
- `normalizeError(error): { code, message, retryable }`

2. Initial concrete adapter
- `kie-provider.js` using:
  - `POST /api/v1/jobs/createTask`
  - `GET /api/v1/jobs/recordInfo`
- Model alias resolution:
  - `seedance_latest`: try configured `SEEDANCE_MODEL_ID` first; fallback to known working model ID.
  - `kling_latest`: try configured `KLING_MODEL_ID` first; fallback to known working model ID.
- This keeps Kling/Seedance-first behavior while not blocking launch if specific 3.0/2.0 IDs are unavailable in the connected provider account.

3. Config
- Add env vars in `<legacy-workspace>/.env.example` and `<legacy-workspace>/web/.env.example`:
  - `KIE_API_KEY`
  - `STUDIO_PRIMARY_MODEL_ALIAS=seedance_latest`
  - `STUDIO_FALLBACK_MODEL_ALIAS=kling_latest`
  - `SEEDANCE_MODEL_ID` (default configurable)
  - `KLING_MODEL_ID` (default configurable)
  - `STUDIO_ASSET_RETENTION_DAYS=90`
  - `STUDIO_WEEKLY_CAP_MINIMAL=1`
  - `STUDIO_WEEKLY_CAP_GROWTH=2`
  - `STUDIO_WEEKLY_CAP_SCALE=3`

### 4. Async Jobs + Worker Flow
Reuse BullMQ infrastructure in `<legacy-workspace>/src/lib/webhook-queue.js` + `<legacy-workspace>/src/lib/webhook-handlers.js` by adding job types:

1. `studio_generate`
- Validate project + quota + social account prerequisites.
- Submit model task.
- Poll provider status with bounded retries/backoff.
- Download generated source video to `studio-outputs`.
- Mark project `ready` or `failed`.

2. `studio_publish`
- Compose editable overlay into video (not model-generated overlay).
- Publish selected channels.
- Store platform IDs and per-channel results.

3. Retry policy
- Retry retryable provider/network errors.
- No retry for deterministic validation/content-policy failures.

### 5. Overlay Compositing (Editable, Not AI-Baked)
Implement in backend `<legacy-workspace>/src/services/video-overlay.js`:

1. Rendering approach
- UI preview: HTML/CSS overlay on top of video player for instant edit UX.
- Final publish: burn overlay via FFmpeg (`ffmpeg-static`) into `overlay_video_path`.

2. Default style
- TikTok-like pill text, safe margins, bottom center.
- Max chars + line wrapping rules for mobile readability.

3. Validation
- Reject empty overlay when required.
- Reject extreme font sizes/positions outside frame bounds.

### 6. Meta Publishing Adapters
Implement in `<legacy-workspace>/src/services/social-publishers/`:

1. Instagram Reels
- `POST /{ig-user-id}/media` with `media_type=REELS`, `video_url`, `caption`.
- Poll container status (`status_code`) until `FINISHED` or terminal failure.
- `POST /{ig-user-id}/media_publish` with `creation_id`.

2. Facebook Reels
- `POST /{page-id}/video_reels` with `upload_phase=start`.
- Upload via returned `upload_url` (rupload endpoint with `file_url`).
- `POST /{page-id}/video_reels` with `upload_phase=finish`, `video_state=PUBLISHED`, `description`.

3. Token + permission checks
- Fail fast with actionable reconnect instructions if required tokens/scopes are missing.
- Do not log token values.

### 7. Next.js API Routes (Authenticated)
Add routes under `<legacy-workspace>/web/src/app/api/studio/`:

1. `POST /api/studio/projects`
- Create draft project.

2. `POST /api/studio/projects/[id]/input-upload-url`
- Return signed upload URL for `studio-inputs`.

3. `POST /api/studio/projects/[id]/generate`
- Validate quota + enqueue backend generation job.

4. `PATCH /api/studio/projects/[id]`
- Update caption, overlay text/style, selected channels.

5. `POST /api/studio/projects/[id]/publish`
- Enqueue publish job with channel list.

6. `GET /api/studio/projects` and `GET /api/studio/projects/[id]`
- List/history + live statuses.

All routes must authenticate via `createClient()` and verify restaurant membership before mutation.

### 8. Dashboard Tab + UX
Add page `<legacy-workspace>/web/src/app/(dashboard)/studio/page.tsx` and include navigation entry in `<legacy-workspace>/web/src/components/Sidebar.tsx`.

1. Tab sections
- Upload image.
- Prompt + caption editor.
- Overlay editor (editable text + style controls).
- Generation status and preview.
- Publish panel with Instagram/Facebook toggles (both preselected by default).

2. Quota meter
- Show weekly usage and reset window.

3. Failure UX
- Provider/model failure messages.
- Reconnect prompts for IG/FB scopes/tokens.

### 9. Safety + Compliance Defaults
1. Strict pre-publish checks
- Block publish for explicit/sensitive content flags, failed quality checks, missing channel connection.
- Keep no-music default to reduce copyright risk.

2. Auditability
- Persist generation/publish failures with code/message.
- Add structured logs with request IDs.

3. Retention
- Nightly cleanup worker: delete expired assets and DB rows older than 90 days unless referenced by a successful publication.

### 10. Rollout Strategy
1. Feature flag `STUDIO_ENABLED` in web + backend.
2. Staging rollout with one internal restaurant.
3. Production rollout to all plans after successful smoke tests.
4. Monitor:
- Generation success rate.
- Median generation latency.
- Publish success by channel.
- Quota overage attempts.

## Public APIs / Interfaces / Types to Add
1. New DB tables: `social_video_projects`, `social_video_generations`, `social_video_publications`.
2. New Next APIs: `/api/studio/*` endpoints listed above.
3. New internal backend enqueue endpoints:
- `POST /studio/generate`
- `POST /studio/publish`
4. New TypeScript types in web:
- `StudioProject`
- `StudioGeneration`
- `StudioPublication`
- `OverlayStyle`
- `StudioQuotaState`

## Test Cases and Scenarios
1. Unit: quota function returns correct cap/usage for minimal/growth/scale.
2. Unit: provider alias resolver falls back when preferred model unavailable.
3. Unit: overlay validator rejects invalid layout and overlong text.
4. Unit: Instagram publisher handles `IN_PROGRESS`, `FINISHED`, `ERROR`, `EXPIRED`.
5. Unit: Facebook publisher handles start/upload/finish failures with actionable errors.
6. API tests: unauthorized user cannot create/generate/publish studio projects.
7. API tests: restaurant A user cannot access restaurant B projects.
8. Worker integration: generation transitions `queued -> submitted -> succeeded` and stores source URL.
9. Worker integration: publish composes overlay and records per-channel success/failure independently.
10. Playwright: full user flow in new tab (upload -> generate -> edit overlay -> publish both).
11. Playwright: quota exceeded state blocks generation and shows reset info.
12. Regression: existing `/settings` social connect/disconnect and DM webhook flows still pass.

## Verification Steps
1. `npm run test:unit`
2. `npm test`
3. `cd <legacy-workspace>/web && npm run build`
4. `cd <legacy-workspace>/web && npm run lint`
5. Run targeted new tests for studio routes/workers/playwright specs.

## Assumptions and Defaults
1. As of February 22, 2026, official publicly indexed docs confirm Meta Reels publishing flows and Seedance 2.0 model existence (although it is not released yet, meaning we will have to use Kling 3.0 for the time being while still leaving room in the code to safely, easily incorporate Seedance 2.0 once it releases via API), but do not provide a clearly indexed public direct API spec for Seedance 2.0/Kling 3.0 in the sources reviewed.
2. Hybrid gateway is therefore required so launch is not blocked by a single model-ID availability issue.
3. Weekly caps are your latest instruction: minimal=1, growth=2, scale=3.
4. Overlay is editable and composited at publish time (not generated inside the model output).
5. Output default is 9:16, 10s, no music.
6. Review step is mandatory before publish.
7. Assets retained for 90 days.

## Source-Backed Constraints Used
1. Instagram content publishing docs (Reels via `media_type=REELS`, container status polling, 100 posts/24h limit): [Meta Instagram Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing)
2. Facebook Reels publishing 3-step flow, required permissions, 30 posts/24h limit, video specs: [Meta Facebook Reels Publishing API](https://developers.facebook.com/docs/video-api/guides/reels-publishing)
3. Facebook video publishing requirements: [Meta Video API Publishing](https://developers.facebook.com/docs/video-api/guides/publishing)
4. Seedance 2.0 official product page: [ByteDance Seedance 2.0](https://seed.bytedance.com/en/seedance2_0)
5. Seedance launch + availability context on Volcano Engine: [Volcano Engine Announcement](https://www.volcengine.com/docs/82379/1833272)
6. Currently documented third-party API task model used for practical launch wiring/fallback: [Kie Seedance 1.5 Pro API](https://docs.kie.ai/market/bytedance/seedance-1.5-pro.md#bytedance-seedance-1-5-pro), [Kie Kling Image-to-Video API](https://docs.kie.ai/market/kling/image-to-video.md#kling-2-6-image-to-video), [Kie Task Status API](https://docs.kie.ai/market/common/get-task-detail), [Kie Webhook Verification](https://docs.kie.ai/common-api/webhook-verification)

## Scratchpad Updates Made
1. Session takeaways were read and applied before planning.
2. No file mutation was performed because this turn stayed in Plan Mode.
3. On implementation start, append this session to `<legacy-workspace>/codex_scratchpad.md` including the zsh path-quoting slips and the new “overlay must be composited, not AI-baked” preference.
