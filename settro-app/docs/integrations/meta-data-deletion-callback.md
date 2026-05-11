# Meta Data Deletion Callback

## Endpoint to Register in Meta App Dashboard
- Data Deletion Request URL: `https://app.settro.net/api/meta/data-deletion`

## Runtime Endpoints
- Callback: `POST /api/meta/data-deletion`
- Machine status: `GET /api/meta/data-deletion/status/:requestId?code=<confirmation_code>`
- Human status page: `GET /deletion-status/:requestId?code=<confirmation_code>`

## Required Environment Variables
- Web runtime (`web/.env`):
  - `NEXT_PUBLIC_APP_URL` (for status URL generation)
  - `SETTRO_API_URL` (backend base URL)
  - `INTERNAL_API_KEY` (shared secret for backend internal enqueue route)
  - `META_APP_SECRET` (preferred) or fallback to `FACEBOOK_APP_SECRET` / `INSTAGRAM_APP_SECRET`
- Backend runtime (`.env`):
  - `INTERNAL_API_KEY`
  - `DATABASE_URL`
  - `REDIS_URL`

## Callback Contract
For a valid `signed_request`, response is always HTTP 200 with:

```json
{
  "url": "https://app.settro.net/deletion-status/<request-id>?code=<confirmation_code>",
  "confirmation_code": "<opaque-code>"
}
```

## Local Test Procedure
1. Start backend API:
```bash
npm run dev
```
2. Start web app:
```bash
cd web && npm run dev
```
3. Send a test request to callback endpoint with URL-encoded `signed_request`:
```bash
curl -i -X POST "http://localhost:3001/api/meta/data-deletion" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data "signed_request=<SIGNED_REQUEST>"
```
4. Capture `url` + `confirmation_code` from response.
5. Poll machine status endpoint until terminal status:
```bash
curl -s "http://localhost:3001/api/meta/data-deletion/status/<request-id>?code=<confirmation_code>"
```
6. Open human-readable page:
```text
http://localhost:3001/deletion-status/<request-id>?code=<confirmation_code>
```

## Troubleshooting
- `400 signed_request is required`:
  - Request body missing `signed_request`.
- `403 Invalid signed_request signature`:
  - `META_APP_SECRET` does not match app secret used to sign request.
- `500 META_APP_SECRET is not configured`:
  - Missing required secret in web runtime.
- Callback returns 200 but status becomes `failed`:
  - Backend enqueue failed (`SETTRO_API_URL`, `INTERNAL_API_KEY`, Redis, or queue worker issue).
- Status remains `queued` too long:
  - Verify backend worker is running and `meta_data_deletion` handler is registered.
