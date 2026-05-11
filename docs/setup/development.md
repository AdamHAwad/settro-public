# Development Setup

Settro is split into separate Node projects and one native iOS project. Install and run only the project you are working on.

## Requirements

- Node.js 20.18.1 or newer for `settro-app` and `settro-mcp`.
- Node.js 20.9.0 or newer for `settro-app/web`.
- Node.js 18 or newer for `settro-landing`.
- npm 9 or newer.
- Xcode for `settro-mobile`.
- PostgreSQL/Supabase and Redis where backend workflows require them.

## Environment Files

Use checked-in examples as templates:

```bash
cp settro-app/.env.example settro-app/.env
cp settro-app/web/.env.local.example settro-app/web/.env.local
cp settro-landing/.env.example settro-landing/.env
cp settro-mcp/.env.example settro-mcp/.env
```

Real environment files are ignored. Do not commit copied secrets or production values.

## Install

```bash
npm --prefix settro-app install
npm --prefix settro-app/web install
npm --prefix settro-app/agency install
npm --prefix settro-landing install
npm --prefix settro-landing/frontend install
npm --prefix settro-mcp install
```

## Run Locally

```bash
npm --prefix settro-app run dev
npm --prefix settro-app/web run dev
npm --prefix settro-app/agency run dev
npm --prefix settro-landing run dev
npm --prefix settro-landing/frontend run dev
npm --prefix settro-mcp run dev
```

Open the iOS app with:

```bash
open settro-mobile/SettroStudioMobile.xcodeproj
```

## Deployment Config

Railway/Nixpacks config is checked in per deployable project:

- `settro-app/railway.json`
- `settro-app/web/railway.json`
- `settro-landing/railway.json`
- `settro-landing/frontend/railway.json`
- `settro-mcp/railway.json`
