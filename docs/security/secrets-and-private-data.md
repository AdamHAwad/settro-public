# Secrets And Private Data

The repository should be safe to clone, review, and eventually export without private credentials or personal business records in the tracked tree.

## Rules

- Commit only `.env.example` or `.env.*.example` files.
- Never commit real `.env`, `.env.local`, production env dumps, API keys, private keys, service role keys, tokens, or database URLs.
- Keep corporate legal records, tax documents, private agreements, and internal business documents outside the repository.
- Keep agent/tool state, local screenshots, generated reports, and backup folders out of Git.
- Add new sensitive patterns to `.gitignore` before introducing local tooling that writes files.

## Current Ignore Coverage

The root `.gitignore` covers:

- `.env` and `.env.*` files, except checked-in examples.
- private key material such as `.pem`, `.p12`, and provisioning profiles.
- agent/tool folders such as `.agents`, `.claude`, `.codex`, `.stitch`, `.playwright-mcp`, and `.gemini-clipboard`.
- generated output such as `dist`, `build`, `.next`, `coverage`, Playwright reports, test results, and `frontend_backup`.
- private business folders and env dumps such as `settrotechnologiesinc_` and `railway-env-vars.txt`.

## Rotation Guidance

If a real secret was committed before this cleanup, rotate it in the provider dashboard. Removing a file from the current tree does not remove it from old Git history.

For a clean open-source release, create a new repository from the cleaned working tree instead of preserving this repository's full history.
