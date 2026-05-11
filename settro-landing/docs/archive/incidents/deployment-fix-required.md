# Deployment Fix Required

## Issue

The backend build is failing because `package-lock.json` is out of sync with `package.json`.

The `resend` package was added to `package.json` but `package-lock.json` needs to be regenerated.

## Fix

Run this command in the root directory to update the lock file:

```bash
npm install
```

This will:
1. Install the `resend` package
2. Update `package-lock.json` with the correct dependency tree
3. Ensure future deploys work correctly

## After Running npm install

1. Verify the lock file is updated:
   ```bash
   git status
   # Should show: modified: package-lock.json
   ```

2. Commit the updated lock file:
   ```bash
   git add package-lock.json
   git commit -m "Update package-lock.json with resend dependency"
   git push
   ```

3. Trigger a new deployment on Railway

## Alternative: Force Package Lock Update on Railway

If you can't run npm locally, you can add this to your Railway build settings:

```bash
npm install --package-lock-only && npm ci && npm run build
```

But the recommended approach is to update the lock file locally and commit it.
