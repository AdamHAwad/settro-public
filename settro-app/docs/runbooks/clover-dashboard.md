# Clover Dashboard Runbook

Use this runbook when auditing or updating Clover App Market settings for the Settro reviewer flow.

## Access

- Open: `https://fdc-fedsso.firstdata.com/as/authorization.oauth2?client_id=Clover-GlobalDeveloper&response_type=code`
- Username: use the reviewer/admin account recorded in the approved credential manager.
- Password: retrieve at runtime from the approved credential manager; do not copy it into this repo.
- TOTP: retrieve at runtime from the approved credential manager.

Do not store credentials, TOTP codes, cookies, or authenticated screenshots in the repository.

## Required post-deploy settings

- Site URL: `https://app.settro.net/clover/launch`
- Alternate Launch Path: `/clover/launch`
- Default OAuth Response: `CODE`
- Ecommerce integration: `Hosted iFrame`
- Webhook URL: `https://api.settro.net/api/clover/webhooks`

## Permissions and modules

Expected permissions:

- Orders Read
- Orders Write
- Inventory Read
- Merchant Read
- Payments Read
- Ecommerce

Expected modules:

- Payments
- Orders
- Items
- Tax Rates
- Order Types
- Item Modifiers
- Item Variants

`Customers` should remain disabled unless a manual dashboard audit proves Clover requires it for the current implementation.

## Validation checklist

- Confirm sandbox and production app settings match where required.
- Reinstall the app after any permission or module change.
- Verify launch opens `https://app.settro.net/clover/launch`.
- Verify `/clover/launch` remains the App Market / Merchant Dashboard launch
  entrypoint and `/api/clover/callback` remains the OAuth callback target.
- Verify the Clover OAuth callback still lands in Settro and triggers menu sync.
- Verify the dashboard `Demo` tab is visible for Clover marketplace installs.
- Verify reviewer notes do not require Instagram or Facebook setup.
