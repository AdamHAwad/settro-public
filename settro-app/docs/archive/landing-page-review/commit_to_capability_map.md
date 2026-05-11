# Commit-to-Capability Map (Last 40 Commits)

Window: latest 40 commits as of 2026-02-26  
Primary source: `git log --oneline -n 40` + touched-file inspection  
Legend:
- Change class: `feature`, `reliability/internal`, `legal/compliance`, `docs/meta`
- Confidence: `high`, `medium`, `low`

## Commit-Guided Mapping

| Commit | Date | Title | Change Class | Capability/Behavior Signal | Confidence | Rollout Caveat |
|---|---|---|---|---|---|---|
| `99c37f1` | 2026-02-26 | feat: complete campaigns revamp with redemption hardening | feature + legal/compliance | Multichannel campaigns, offer flows, POS redemption hardening, new campaign schema, entitlement updates | high | Depends on new migrations + env flags (`CAMPAIGNS_*`) |
| `d46f8fb` | 2026-02-25 | Match reel overlay to preview | feature | Studio preview/publish visual parity improvements | high | UI/publish parity depends on latest web+api deploy |
| `2f1cf5e` | 2026-02-24 | Match preview overlay in publish | feature | Studio publish overlay fidelity | high | Requires updated Studio publish pipeline |
| `d95da3c` | 2026-02-24 | Match overlay preview position | feature | Overlay coordinate consistency | high | FFmpeg + client capture assumptions |
| `4ff8161` | 2026-02-24 | Studio: publish exact preview overlay asset | feature | Overlay image capture and publish asset transfer | high | Depends on web package update (`html-to-image`) |
| `a58b95c` | 2026-02-24 | Normalize Studio publish canvas before overlay compositing | reliability/internal | Deterministic publish canvas sizing | high | Runtime ffmpeg path and transcode behavior |
| `dcc60e7` | 2026-02-24 | Unify publish overlay renderer with Studio preview layout | feature | Shared overlay layout contract | high | Regressions possible on legacy projects |
| `978297a` | 2026-02-24 | Match published Studio overlay to preview bubble style | feature | Canonical TikTok-style bubble parity | high | Style lock may impact legacy styling assumptions |
| `a4cde70` | 2026-02-24 | Refine studio CTA placeholders and TikTok-style overlay defaults | feature | Placeholder/default CTA behavior; publish-time fallback semantics | high | Copy defaults may affect existing templates |
| `a1bd1b6` | 2026-02-24 | Fix stuck studio publish by self-healing webhook handler registration | reliability/internal | Queue self-healing for missing handlers | high | Requires queue worker lifecycle running correctly |
| `5a2f90e` | 2026-02-24 | fix instagram publish token parsing for IG-prefixed tokens | reliability/internal | IG token host routing fix for native token prefixes | high | Depends on token provenance and Meta API behavior |
| `45e07f3` | 2026-02-24 | Force separate social connections | feature | Social channel status separation + publish behavior clarity | high | Requires both frontend connected-state and backend token logic aligned |
| `94ebdef` | 2026-02-24 | Separate Facebook and Instagram auth | feature + legal/compliance | OAuth callback isolation by channel | high | App review scopes must stay aligned with requested permissions |
| `cfc8920` | 2026-02-24 | Fix Supabase publish blocker | reliability/internal | Studio publish preflight no longer blocked by stale project status | high | Requires succeeded generation row with source video |
| `4338e7e` | 2026-02-24 | fix studio publish button gating for retry flow | feature | UI publish enablement uses asset-based readiness | high | Frontend only; backend preflight still authoritative |
| `ae855fa` | 2026-02-24 | fix(studio): stabilize publish overlay ffmpeg filters and failure state | reliability/internal | FFmpeg filter stability + terminal failure state handling | high | Depends on ffmpeg availability in runtime image |
| `28c1504` | 2026-02-23 | feat(studio): upgrade reels prompts to appetite-optimized v4 | feature | Prompt v4 architecture + metadata changes | medium | Creative output quality still model/provider dependent |
| `4d462dd` | 2026-02-22 | studio: switch to kling native multishot 3x3s | feature | 9s native multishot generation path | high | Provider contract and model availability required |
| `8bc1822` | 2026-02-22 | fix(studio): skip OCR QA when ffmpeg ocr filter is unavailable | reliability/internal | QA fallback instead of hard failure | high | OCR unavailable environments now degrade gracefully |
| `8fd6e9e` | 2026-02-22 | fix(studio): cap provider prompt length for KIE | reliability/internal | Prompt length guardrails for provider limits | high | Strict caps can trim lower-priority prompt details |
| `88fb236` | 2026-02-22 | fix(studio): align KIE Kling 3.0 video contract | reliability/internal | Provider payload/model ID alignment | high | Env model IDs must match deployment configs |
| `25db188` | 2026-02-22 | Investigate missing Kie dashboard | docs/meta | Investigation artifact only | high | No runtime capability change implied |
| `89bd277` | 2026-02-22 | fix(studio): fallback safely when v3 metadata columns are missing | reliability/internal | Backward-compatible metadata handling | high | Divergent DB schemas still tolerated |
| `9cb8bb3` | 2026-02-22 | feat(studio): ship v3 text-free 9:16 multi-shot generation pipeline | feature | Initial Studio v3 pipeline release | high | Requires new migration + provider wiring |
| `7567dc6` | 2026-02-22 | Fix studio generation terminal state on final retry | reliability/internal | Avoids stuck generation states | high | Queue retry semantics still control failure timing |
| `5cfefc3` | 2026-02-22 | Fix studio generation fallback for unsupported KIE model IDs | reliability/internal | Model fallback hardening | high | May mask misconfigured env until logs reviewed |
| `81a5723` | 2026-02-22 | Studio: allow generation before social reconnect | feature | Decouples generation from social-connect prerequisite | high | Publish step still requires social channel readiness |
| `ff5940f` | 2026-02-22 | Studio: replace freeform prompts with cinematic templates | feature | Template-driven Studio UX | high | Template library quality controls user output consistency |
| `0f3e1af` | 2026-02-22 | Fix Railway API build: use system ffmpeg and Node 20 | reliability/internal | Build/runtime compatibility hardening | high | Deployment image/toolchain must stay consistent |
| `382b88e` | 2026-02-22 | feat: add social reels studio generation and publish workflows | feature | Core Studio feature launch (generation + IG/FB publish) | high | Requires storage buckets, provider creds, social tokens |
| `ad83a50` | 2026-02-22 | Fix modifier selection rules | feature | Menu/ordering modifier constraint fixes | medium | UX depends on menu data quality |
| `5f58ab2` | 2026-02-22 | Fix modifier exclusivity behavior | feature | Modifier exclusivity handling improvements | medium | Provider catalog edge cases can still exist |
| `b641a6f` | 2026-02-21 | Patch prod cron to production API | reliability/internal | Environment routing fix | high | Ops/environment specific |
| `f8aa2f4` | 2026-02-19 | fix(web): remove duplicate facebook webhook forward helper | reliability/internal | FB webhook forwarding cleanup | high | Forwarding behavior still env-variable dependent |
| `fc83ebd` | 2026-02-19 | docs: log staging-to-main promotion session | docs/meta | Documentation only | high | No product surface impact |
| `33161f1` | 2026-02-19 | Merge staging into main | docs/meta | Aggregation commit; no single feature inference | medium | Must inspect parents for behavior |
| `bd03808` | 2026-02-19 | docs: update scratchpad for production cutover env audit | docs/meta | Documentation only | high | No product surface impact |
| `d78ba3f` | 2026-02-18 | docs: update scratchpad for verify and push session | docs/meta | Documentation only | high | No product surface impact |
| `129f516` | 2026-02-18 | feat: add admin b2b metrics dashboard and ingestion pipeline | feature | Admin metrics surface and ingestion APIs | high | Admin-only visibility; data freshness depends on webhook ingest |
| `977519d` | 2026-02-18 | Remove manual Google Place ID fallback | reliability/internal | Onboarding UX simplification for Place ID selection | medium | Depends on stable Google API key/domain config |

## Exploratory Findings (Not Reliably Visible from Commit Titles)

These were intentionally validated outside commit-title inference:
- **Toast deprecation is already enforced** (migration-level constraint), making "Toast coming soon" copy high risk: `supabase/migrations/20260210213218_deprecate_toast_pos.sql:1-49`.
- **Campaign module access defaults to all plans** via runtime flags, even if older pricing mental models imply Scale-only campaigns: `web/src/lib/utils.ts:37-43`, `web/src/lib/utils.ts:147-179`.
- **No Meta User Data Deletion callback endpoint** discovered in runtime routes/API, despite Meta submission requirement.
- **No active WhatsApp runtime path** in current app-layer API/service code.

## Confidence Summary
- High confidence: Studio publish stack, campaign multichannel/redemption stack, social OAuth split, FB/IG webhook ingestion.
- Medium confidence: copy-level setup-time guarantees, capacity/ROI promises, operational SLA commitments (not encoded in runtime logic).
