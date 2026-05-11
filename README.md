<div align="center">
  <img src="settro-landing/frontend/src/assets/final-logo.svg" alt="Settro logo" width="92" />
  <h1>Settro</h1>
  <p><strong>Restaurant growth software for direct ordering, onboarding, social presence, and campaign generation.</strong></p>
  <p>
    <a href="docs/README.md"><img alt="Docs" src="https://img.shields.io/badge/docs-current-111827?style=flat-square"></a>
    <a href="docs/operations/testing-and-builds.md"><img alt="Validation" src="https://img.shields.io/badge/validation-tested-0f766e?style=flat-square"></a>
    <img alt="Node" src="https://img.shields.io/badge/node-TypeScript-2563eb?style=flat-square">
    <img alt="iOS" src="https://img.shields.io/badge/iOS-SwiftUI-111827?style=flat-square">
    <img alt="MCP" src="https://img.shields.io/badge/MCP-read--only-7c3aed?style=flat-square">
  </p>
</div>

Settro is a multi-application workspace for restaurant direct-order recovery,
social ordering, campaign generation, and public acquisition surfaces. The repo
is organized as a product monorepo: each application keeps its runtime source,
tests, and local documentation close to the code it supports, while shared
architecture and operating notes live in `docs/`.

## What Is Inside

| Area | Path | Stack | Purpose |
| --- | --- | --- | --- |
| Core application | `settro-app/` | Node, Express, Next.js | Ordering workflows, POS integrations, webhook ingestion, background jobs, and the operator dashboard in `web/`. |
| Mobile studio | `settro-mobile/` | SwiftUI, XCTest | Native iOS onboarding, subscription-gated studio workflows, social connection, and campaign review/publishing. |
| Landing and acquisition | `settro-landing/` | TypeScript, Express, React, Vite | Public website, SEO/AEO content, calculator, and acquisition tooling. |
| Public MCP service | `settro-mcp/` | TypeScript, MCP SDK | Deterministic, read-only tools for prospect-facing Settro data. |

## Repository Shape

```text
.
|-- docs/                  # Current architecture, setup, operations, and security docs
|-- settro-app/            # API, jobs, integrations, dashboard, and app-level docs
|-- settro-landing/        # Landing backend, Vite frontend, acquisition docs, and archive
|-- settro-mobile/         # Native iOS app, XCTest target, and mobile notes
`-- settro-mcp/            # Public read-only MCP server
```

Historical plans, audits, reports, and one-off implementation notes are kept in
archive folders. They are useful for traceability, but they are not the source
of truth for current behavior.

## Getting Started

Install the Node workspaces you plan to run:

```bash
npm --prefix settro-app install
npm --prefix settro-app/web install
npm --prefix settro-app/agency install
npm --prefix settro-landing install
npm --prefix settro-landing/frontend install
npm --prefix settro-mcp install
```

Create local environment files from examples:

```bash
cp settro-app/.env.example settro-app/.env
cp settro-app/web/.env.local.example settro-app/web/.env.local
cp settro-landing/.env.example settro-landing/.env
cp settro-mcp/.env.example settro-mcp/.env
```

Real credentials are not committed. Some flows, especially auth, webhooks,
payments, POS integrations, and end-to-end tests, require test-safe provider
credentials before they can run beyond smoke checks.

## Run Locally

```bash
npm --prefix settro-app run dev
npm --prefix settro-app/web run dev
npm --prefix settro-landing run dev
npm --prefix settro-landing/frontend run dev
npm --prefix settro-mcp run dev
```

Open the iOS app with Xcode:

```bash
open settro-mobile/SettroStudioMobile.xcodeproj
```

## Validate Changes

The full validation matrix is documented in
[`docs/operations/testing-and-builds.md`](docs/operations/testing-and-builds.md).
The most common checks are:

```bash
npm --prefix settro-app test
npm --prefix settro-app/web run lint
npm --prefix settro-app/web run build
npm --prefix settro-landing test
npm --prefix settro-landing run lint
npm --prefix settro-landing run typecheck
npm --prefix settro-landing/frontend run lint
npm --prefix settro-landing/frontend run build
npm --prefix settro-mcp run build
npm --prefix settro-mcp test
node --test settro-mobile/tests/*.test.js
```

Native iOS tests run through Xcode or `xcodebuild`:

```bash
xcodebuild test \
  -project settro-mobile/SettroStudioMobile.xcodeproj \
  -scheme SettroStudioMobile \
  -destination 'platform=iOS Simulator,name=iPhone 17'
```

## Documentation

Start with the documentation map:

- [`docs/README.md`](docs/README.md) for the current docs index.
- [`docs/architecture/overview.md`](docs/architecture/overview.md) for how the four projects fit together.
- [`docs/setup/development.md`](docs/setup/development.md) for local setup.
- [`docs/security/secrets-and-private-data.md`](docs/security/secrets-and-private-data.md) for secret handling and repository hygiene.

Project-specific documentation lives beside each project:

- [`settro-app/docs/`](settro-app/docs/)
- [`settro-landing/docs/`](settro-landing/docs/)
- [`settro-mobile/docs/`](settro-mobile/docs/)
- [`settro-mcp/README.md`](settro-mcp/README.md)

## Security And Hygiene

This repository is meant to be safe to inspect publicly. Keep it that way:

- Do not commit real `.env` files, private keys, exports, credentials, or legal documents.
- Keep generated output, reports, local agent state, build products, and simulator `DerivedData` out of version control.
- Archive outdated planning material instead of mixing it into current docs.
- Update docs in the same change when behavior, setup, or verification changes.

Report sensitive findings privately to the maintainers rather than opening a
public issue with secrets or exploit details.

## Open Source Status

This public repository does not currently declare an open-source license. Until
a license is added, treat the code as source-available: readable for review and
reference, but not granted for reuse, redistribution, or contribution under a
standard OSS license.
