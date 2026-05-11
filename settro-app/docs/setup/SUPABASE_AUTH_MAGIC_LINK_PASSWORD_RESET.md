# Supabase Auth Setup (Magic Link + Password Reset)

This runbook configures Supabase Auth for Settro magic-link login and password reset flows.

## Project

- Supabase project: `settro-staging`
- App base URL env used by web app: `NEXT_PUBLIC_APP_URL`

## 1. URL Configuration

In Supabase Dashboard:

1. Open `Authentication -> URL Configuration`.
2. Set `Site URL` to your canonical staging web URL, for example:
   - `https://devapp.settro.net`
3. Add allowed redirect URLs:
   - `https://devapp.settro.net/auth/callback`
   - `http://localhost:3001/**`
   - `https://devapp.settro.net/**`
   - `https://settro.com/**`

For production, use exact production URLs and only keep wildcard entries needed for preview/local.

## 2. Email Templates

In Supabase Dashboard:

1. Open `Authentication -> Email Templates`.
2. Update **Magic Link** template link:

```html
<a href="{{ .RedirectTo }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Log In</a>
```

3. Update **Reset Password** template link:

```html
<a href="{{ .RedirectTo }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Reset Password</a>
```

Notes:

- Use `{{ .RedirectTo }}` so the app controls environment-specific domain.
- Do not include user-controlled redirect params in these links.

## 3. Environment Variables

Set on staging web service:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_APP_URL` (must match staging web URL used in redirects)

## 4. Verification Checklist (Staging)

1. Open `/login`, request a magic link with a known user.
2. Click email link and verify routing lands in app flow (`/subscribe`, `/onboarding`, or `/dashboard`).
3. Open `/forgot-password`, request reset email.
4. Click reset link and verify it lands on `/update-password`.
5. Set a new password and confirm redirect to `/login?notice=password_updated`.
6. Try the old password (must fail) and new password (must succeed).
7. Reuse the same reset link and verify redirect to `/login?error=invalid_or_expired_link`.

## 5. Security Notes

- API responses for magic-link and reset requests are generic to reduce account enumeration risk.
- Auth endpoints are rate-limited with `rateLimitConfigs.auth`.
- `/auth/confirm` only accepts `type=email` and `type=recovery`.
