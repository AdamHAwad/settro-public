# Settro Web

Next.js dashboard, admin, payment, authentication, onboarding, and hosted restaurant surfaces for `settro-app`.

## Structure

- `src/app/` - Next.js App Router pages and API routes.
- `src/app/(dashboard)/` - authenticated dashboard surfaces.
- `src/app/admin/` - admin console pages.
- `src/app/api/` - web API route handlers.
- `src/app/pay/[token]/` - hosted payment page.
- `src/app/r/[slug]/` and `src/app/m/[slug]/` - hosted restaurant and menu pages.
- `src/components/` - dashboard, admin, acquisition, onboarding, provider, chart, and UI components.
- `src/lib/` - auth, POS, social, dashboard, campaign, studio, and Supabase helpers.
- `e2e/` - Playwright tests.

## Run

```bash
npm --prefix settro-app/web install
npm --prefix settro-app/web run dev
```

## Validate

```bash
npm --prefix settro-app/web run lint
npm --prefix settro-app/web run build
npm --prefix settro-app/web run test:e2e
```
