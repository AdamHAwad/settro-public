# Railway + GitHub Staging Setup (Layman Guide)

This guide sets up a safe workflow:

1. **Staging environment** for testing every change
2. **Production environment** for live customers
3. **GitHub checks** so bad changes do not merge/deploy accidentally

Use this once, then keep using the same flow for every release.

---

## 1) Target Architecture

You will have **two Railway projects**:

- `settro-staging` (deploys from `staging`)
- `settro-production` (deploys from `main`)

Each Railway project has the same 4 services:

1. `settro-api` (repo root `/`)
2. `settro-web` (repo subfolder `/web`)
3. PostgreSQL
4. Redis

This keeps staging fully isolated from production.

---

## 2) GitHub Branch Workflow

Create and keep these branches:

- `main` -> production releases only
- `staging` -> staging auto-deploy branch
- feature branches -> your day-to-day work

Recommended workflow:

1. Create feature branch from `staging`
2. Open PR into `staging`
3. Wait for CI checks to pass
4. Merge PR -> Railway staging auto-deploys
5. Test staging
6. Open PR from `staging` to `main`
7. Merge -> Railway production auto-deploys

For unattended Symphony promotion, use a frozen promotion branch created from
the current `staging` tip instead of a live `staging` head PR. That keeps the
production candidate stable while checks run.

---

## 3) Railway Project Setup

Repeat this section twice:

- once for `settro-staging`
- once for `settro-production`

### 3.1 Create services

In Railway project:

1. Add service from GitHub repo -> `settro-api`
2. Add service from GitHub repo -> `settro-web`
3. Add PostgreSQL
4. Add Redis

### 3.2 Set root directories

- `settro-api`: root directory `/`
- `settro-web`: root directory `/web`

This repo includes:

- `/railway.json` for API deploy config
- `/web/railway.json` for Web deploy config

### 3.3 Connect deployment branches

- Staging project: deploy branch `staging`
- Production project: deploy branch `main`

### 3.4 Generate public domains

Generate domains and note:

- Staging API domain, e.g. `api-staging...up.railway.app`
- Staging Web domain, e.g. `app-staging...up.railway.app`
- Production API domain
- Production Web domain

---

## 4) Variables (Most Important Step)

Use these templates:

- API template: `/.env.railway.api.example`
- Web template: `/web/.env.railway.web.example`

### 4.1 Required cross-service values

Set these correctly in each environment:

- API `BASE_URL` = API public domain
- API `WEB_BASE_URL` = Web public domain
- API `FRONTEND_URL` = Web public domain
- Web `NEXT_PUBLIC_APP_URL` = Web public domain
- Web `SETTRO_API_URL` = API public domain
- Web `NEXT_PUBLIC_BACKEND_URL` = API public domain

### 4.2 Shared secret value

Set this same exact value in **both** services:

- `INTERNAL_API_KEY`

Generate value:

```bash
openssl rand -hex 32
```

### 4.3 Staging-safe defaults (recommended at first)

Until your staging Twilio/Meta apps are fully connected:

- API `SIMULATION_MODE=true`
- API `SKIP_TWILIO_VERIFICATION=true`

This lets you validate app behavior without touching live messaging traffic.

### 4.4 Platform references

If using Railway variable references:

- API `DATABASE_URL` from PostgreSQL service
- API `REDIS_URL` from Redis service

---

## 5) GitHub CI Setup

This repo now includes GitHub Actions workflow:

- `/.github/workflows/ci.yml`

Checks on PR/push to `staging` and `main`:

1. Backend tests (`npm run test:unit`, `npm test`)
2. Web build (`cd web && npm run build`)

In GitHub branch protection rules:

1. Require pull request before merge
2. Require status checks to pass
3. Select both CI jobs as required checks

---

## 6) First-Time Validation Checklist

After staging deploy completes:

1. `GET https://<staging-api-domain>/health` returns 200
2. Open `https://<staging-web-domain>/login`
3. Log in and open dashboard
4. Open `/admin/health` in staging web app
5. Run one end-to-end non-production test flow

CLI smoke check:

```bash
curl -i https://<staging-api-domain>/health
curl -i https://<staging-web-domain>/login
```

---

## 7) Promotion Process (Every Release)

1. Merge feature -> `staging`
2. Test on staging
3. Merge the frozen promotion PR into `main`
4. Watch production deploy
5. Re-run smoke checks on production

---

## 8) Common Failures + Fixes

### Staging web cannot reach API

Check:

- Web `SETTRO_API_URL`
- Web `NEXT_PUBLIC_BACKEND_URL`
- API CORS: `FRONTEND_URL`

### Facebook/Instagram webhook forwarding fails

Check:

- `INTERNAL_API_KEY` matches exactly in both services
- API URL in web vars points to current API domain

### Payment flow errors

Check API service:

- `PAYMENT_PUBLIC_KEY`
- `PAYMENT_PRIVATE_KEY`

### Twilio signature failures in staging

If not fully integrated yet, keep:

- `SIMULATION_MODE=true`
- `SKIP_TWILIO_VERIFICATION=true`

---

## 9) What To Do Next (Recommended)

After basic staging is stable:

1. Create dedicated staging Twilio number
2. Create dedicated staging Meta app/page/webhooks
3. Move staging from simulation mode to real integrations
4. Add a nightly staging smoke test script
