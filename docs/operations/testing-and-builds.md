# Testing And Builds

Run the relevant subset during local development. Run all available checks before release or open-source export.

## `settro-app`

```bash
npm --prefix settro-app run test:unit
npm --prefix settro-app run test:integration
npm --prefix settro-app test
```

## `settro-app/web`

```bash
npm --prefix settro-app/web run lint
npm --prefix settro-app/web run build
npm --prefix settro-app/web run test:e2e
```

`test:e2e` expects a reachable app URL through `PLAYWRIGHT_BASE_URL` or
`NEXT_PUBLIC_APP_URL`. Full e2e coverage also requires test-safe WorkOS,
Supabase, admin, webhook, and dashboard credentials. Authenticated user flows
skip when `PW_TEST_EMAIL` and `PW_TEST_PASSWORD` are not set; admin flows skip
when `TEST_ADMIN_USERNAME` and `TEST_ADMIN_PASSWORD` are not set. Placeholder
environment values are enough for build smoke checks, but they are not enough
for Supabase-backed audit-log, webhook, and dashboard e2e assertions.

## `settro-landing`

```bash
npm --prefix settro-landing run typecheck
npm --prefix settro-landing run build
npm --prefix settro-landing test
```

## `settro-landing/frontend`

```bash
npm --prefix settro-landing/frontend run lint
npm --prefix settro-landing/frontend run build
```

The frontend build includes sitemap generation, TypeScript build, Vite build, prerendering, SEO output verification, and HTTP verification.

## `settro-mcp`

```bash
npm --prefix settro-mcp run build
npm --prefix settro-mcp test
```

## `settro-mobile`

Use Xcode or `xcodebuild` against `settro-mobile/SettroStudioMobile.xcodeproj`.

```bash
xcodebuild test \
  -project settro-mobile/SettroStudioMobile.xcodeproj \
  -scheme SettroStudioMobile \
  -destination 'platform=iOS Simulator,name=iPhone 17'
```

The repository also has JavaScript contract tests under `settro-mobile/tests/`:

```bash
node --test settro-mobile/tests/*.test.js
```
