# Phase 01: Foundation And Console

Spec anchor: `settro-ai-employee-master-spec.md` -> `Phase Plan` -> `Phase 1: Foundation And Console`

## Phase Objective

Ship the AI Employee dashboard surface, run scaffolding, recommendations layer, pending approvals view, and action history without unattended execution.

## Exit Criteria

- AI Employee route and nav item exist
- Recommendations render from existing dashboard signals
- Run history and pending approvals are visible
- Every recommendation is tied to a run record
- Memory reads and writes are scoped to one restaurant namespace
- No unattended publish/send path exists

## Dependencies

- Existing dashboard signal queries
- New AI Employee feature flags
- Run, recommendation, approval, and action-log contracts
- Initial playbook catalog and knowledge-source allowlist

## Checklist

### Surface And Navigation

- [x] Add `AI Employee` nav item to the primary dashboard navigation
- [x] Add `/ai-employee` route shell
- [x] Add top status strip to the new surface
- [x] Add a primary recommendation workflow surface
- [x] Add a visible pending approvals surface or explicit empty state
- [x] Add supporting recommendation context without duplicating the Overview dashboard
- [x] Add recent activity / run history visibility
- [x] Add a secondary chat surface for follow-up questions

### Data And Contracts

- [x] Define `ai_employee_runs`
- [x] Define `ai_employee_recommendations`
- [x] Define `ai_employee_approval_requests`
- [x] Define `ai_employee_action_logs`
- [x] Define `ai_employee_playbook_templates`
- [x] Define `ai_employee_knowledge_sources`
- [x] Define `ai_employee_memory_namespaces`
- [x] Define `ai_employee_memories`
- [x] Define `ai_employee_memory_consolidations`
- [x] Define initial API response shapes for the console

### Signal Synthesis

- [x] Map existing Overview/dashboard signals into recommendation inputs
- [x] Seed initial recommendation-only playbooks
- [x] Write dashboard-signal recommendation evidence into restaurant-scoped memory
- [x] Convert dashboard signals into operator-facing recommendation cards
- [x] Attach evidence payloads to each recommendation

### Approval And History

- [x] Add pending approval list contract and UI
- [x] Add action history / run history contract and UI
- [x] Record approval request creation and approval decision events

### Safety And Rollout

- [x] Add `AI_EMPLOYEE_ENABLED`
- [x] Add separate model env vars for the employee agent and memory agent
- [x] Restrict phase 1 runs to allowlisted playbook types
- [x] Restrict phase 1 runs to allowlisted knowledge sources
- [x] Enforce restaurant-scoped memory access on every memory read/write path
- [x] Prevent any phase 1 action from publishing or sending
- [x] Add run IDs and request IDs to employee-visible history entries

## Validation / Evidence Checklist

- [x] Screenshot of new AI Employee surface
- [x] Evidence that recommendations are sourced from current dashboard signals
- [x] Evidence that phase 1 recommendations are tied to explicit playbooks and knowledge sources
- [x] Evidence that each recommendation maps to a run record
- [x] Evidence that one restaurant cannot read or mutate another restaurant's memory
- [x] Evidence that phase 1 cannot publish or send

## Verification Notes

Presentation note:

- As of `2026-03-27`, the accepted Phase 1 UI has been redesigned from the earlier multi-card console into a denser operator workflow layout.
- The functional Phase 1 boundaries in this tracker remain unchanged: recommendation-first workflow, visible approvals/history, restaurant-scoped memory, and no unattended execution.
- The verification evidence below remains the latest formal backend-and-safety proof, but its screenshot/video artifact list predates the final accepted UI presentation and should be refreshed before any formal review that depends on current visual evidence.

Last resolved verification completed on `2026-03-26` against `https://devapp.settro.net` after Railway staging web deployment `228ecd18-88c3-4d2e-b621-465b79fd5cfd` reached `SUCCESS`.

Resolved verification summary:

- Local localhost proof used the isolated issue-scoped account `codex-aiemployee-phase1-local-staging-1774498831@settro.test` because the shared local login currently routes to a non-ready `/subscribe` restaurant.
- Hosted staging proof used `codex-aiemployee-workos-1774481099-b8ed59@settro.test` for the primary restaurant and `codex-aiemployee-workos-tenant2@settro.test` for tenant-boundary denial checks.
- Local seeded approval request ID: `0fded16d-f581-49f5-b06d-99cbf776a83f`
- Hosted seeded approval request ID: `1edc7d69-7ea0-4adc-9f7c-34276618826e`

What was verified locally on `http://localhost:3001`:

- `/ai-employee` renders the full Phase 1 console with status strip, plan card, signals card, pending approvals, history, and chat.
- `Refresh analysis` completes successfully and updates the latest request ID without surfacing `Service Unavailable`.
- `View evidence` renders the structured recommendation evidence state.
- `Not now` dismisses the recommendation and removes it from the plan card without surfacing `Service Unavailable`.
- Approving the seeded request removes it from `Pending approvals`, records `Approval accepted` in history, and leaves Phase 1 execution blocked.
- Chat `Why is channel readiness blocked?` returns a restaurant-scoped explanation.
- Backend log excerpt from the fixed local run:
  - `[AI Employee] run completed { restaurantId: 'b2e87483-8ac2-4455-83cf-789ad64c0876', runId: 'a8818f0c-830e-4ee1-b6bc-8828264c2e0d', requestId: '7f06d333-2f0e-4863-98bb-c07e7d01b1ad', recommendationCount: 1, triggerSource: 'manual_refresh' }`
  - `POST /api/ai-employee/recommendations/e72f1553-20bd-4525-b309-ee7952498e8c/dismiss 200`
  - `POST /api/ai-employee/approvals/9fa2cfd6-0fcc-4c6e-a48b-b007665f4119/decision 200`
  - `POST /api/ai-employee/chat 200`

What was re-verified on hosted staging:

- `AI Employee` nav item is visible and `/ai-employee` loads for an authenticated ready restaurant.
- Hosted Playwright verification passed after the approval-row fix and E2E selector hardening: `npm --prefix web run test:e2e -- ai-employee.spec.ts` -> `2 passed (25.8s)`.
- Hosted refresh, evidence view, dismiss, seeded approval decision, and chat “why” all completed without `Service Unavailable`.
- The hosted approval request `1edc7d69-7ea0-4adc-9f7c-34276618826e` ended in `status=approved` with `acted_at=2026-03-26T04:52:09.574+00:00` and `acted_by=e7f91677-5ba7-44ea-91fc-1c114ac776f6`.
- Hosted action logs include both `approval_requested` and `approval_decided` for the seeded approval, plus `run_completed`, `recommendation_dismissed`, and `chat_reply`.
- Hosted memory rows for restaurant `e55128f7-2ad4-4855-a87b-3d7eee50112d` include:
  - `dashboard_signal_snapshot: 6`
  - `recommendation: 6`
  - `recommendation_dismissal: 1`
  - `approval_decision: 2`
- A second tenant receives:
  - `404 {"error":"Run not found","code":"run_not_found"}` for the first tenant's run detail endpoint
  - `404 {"error":"Approval request not found","code":"approval_not_found"}` for the first tenant's approval decision endpoint
- Phase 1 execution remained blocked end to end:
  - approval decision responses include `execution_blocked: true`
  - no recent execution rows were created for the test restaurant in the last verification window:
    - `sms_campaigns: 0`
    - `social_video_projects: 0`
    - `social_video_generations: 0`
    - `social_video_publications: 0`

Evidence gathered:

- Local settled screenshot: `/tmp/ai-employee-local-settled-final.png`
- Local evidence-expanded screenshot: `/tmp/ai-employee-local-evidence-expanded-final.png`
- Local approval-visible screenshot: `/tmp/ai-employee-local-approval-visible-final.png`
- Local chat screenshot: `/tmp/ai-employee-local-post-fix-chat-final.png`
- Local interaction video: `/tmp/ai-employee-local-post-fix-video.webm`
- Hosted failure triage screenshot retained for test hardening reference: `<legacy-workspace>/web/test-results/ai-employee-AI-Employee-re-3af57-without-Service-Unavailable-chromium/test-failed-1.png`

## Blockers / Notes

- No Phase 1 blockers remain open on the intended scope.
- The local shared login still lands on a non-ready `/subscribe` restaurant, so AI Employee local proof currently uses an isolated issue-scoped restaurant account instead of the shared account.
