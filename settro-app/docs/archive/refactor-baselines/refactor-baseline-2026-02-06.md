# Refactor Baseline - 2026-02-06

## Context
Baseline checkpoint for the Settro safe-refactor program.

## Environment
- Repo: `<legacy-workspace>`
- Branch at checkpoint: `main`
- Date: 2026-02-06

## Validation Gates

### 1) Backend Unit Tests
Command:
```bash
cd '<legacy-workspace>' && npm run test:unit
```
Result: PASS
- tests: 742
- suites: 234
- pass: 742
- fail: 0

### 2) Backend Full Test Suite
Command:
```bash
cd '<legacy-workspace>' && npm test
```
Result: PASS
- tests: 780
- suites: 257
- pass: 780
- fail: 0

### 3) Frontend Build
Command:
```bash
cd '<legacy-workspace>/web' && npm run build
```
Result: PASS
- Next.js build completed with route manifest output.
- Known non-blocking runtime/static warning surfaced for `/admin/health` dynamic server usage.
- Existing middleware deprecation warning remains (to be addressed in Wave 6 via `proxy.ts`).

## Notes
- Lint is currently non-gating for this program because `npm run lint` (Next 16 + `next lint`) fails with:
  - `Invalid project directory provided, no such directory: .../web/lint`
