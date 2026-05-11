import { test, expect } from '@playwright/test';

const TEST_EMAIL = process.env.PW_TEST_EMAIL || '';
const TEST_PASSWORD = process.env.PW_TEST_PASSWORD || '';

// Helper function to login
async function login(page: import('@playwright/test').Page) {
  test.skip(!TEST_EMAIL || !TEST_PASSWORD, 'PW_TEST_EMAIL and PW_TEST_PASSWORD are required for authenticated e2e tests');

  await page.goto('/login');
  await page.fill('input[placeholder="you@restaurant.com"]', TEST_EMAIL);
  await page.fill('input[placeholder="Enter your password"]', TEST_PASSWORD);
  await page.click('button:has-text("Sign in")');
  await page.waitForURL('/dashboard', { timeout: 10000 });
}

test.describe('Referrals Page', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.click('nav a:has-text("Referrals")');
    await page.waitForURL('/referrals');
  });

  test('should display referrals page header', async ({ page }) => {
    await expect(page.locator('h1:has-text("Referral Program")')).toBeVisible();
    await expect(page.locator('text=Refer other restaurants and earn Stripe credits')).toBeVisible();
  });

  test('should display referral code card', async ({ page }) => {
    await expect(page.locator('h2:has-text("Your Referral Code")')).toBeVisible();
    await expect(page.locator('text=Share this code with other restaurants')).toBeVisible();
  });

  test('should display a referral code', async ({ page }) => {
    // The referral code should be an 8-character alphanumeric string
    const codeElement = page.locator('.font-mono.text-3xl');
    await expect(codeElement).toBeVisible();
    const code = await codeElement.textContent();
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
  });

  test('should have copy code button', async ({ page }) => {
    const copyButton = page.locator('button:has-text("Copy Code")');
    await expect(copyButton).toBeVisible();
  });

  test('should have copy referral link button', async ({ page }) => {
    const copyLinkButton = page.locator('button:has-text("Copy Referral Link")');
    await expect(copyLinkButton).toBeVisible();
  });

  test('should display stats grid', async ({ page }) => {
    await expect(page.locator('text=Total Referrals')).toBeVisible();
    await expect(page.locator('text=Awaiting Payment')).toBeVisible();
    await expect(page.locator('text=Credits Pending')).toBeVisible();
    await expect(page.locator('text=Credits Applied')).toBeVisible();
  });

  test('should display credit summary section', async ({ page }) => {
    await expect(page.locator('h3:has-text("Credit Summary")')).toBeVisible();
    await expect(page.locator('text=Total Earned')).toBeVisible();
    await expect(page.locator('text=Applied to Stripe')).toBeVisible();
    await expect(page.locator('text=Pending Application')).toBeVisible();
  });

  test('should display referral history section', async ({ page }) => {
    await expect(page.locator('h3:has-text("Referral History")')).toBeVisible();
  });

  test('should display how it works section', async ({ page }) => {
    await expect(page.locator('h3:has-text("How It Works")')).toBeVisible();
    await expect(page.locator('text=Share Your Code')).toBeVisible();
    await expect(page.locator('text=They Subscribe')).toBeVisible();
    await expect(page.locator('text=Stripe Credit Applies')).toBeVisible();
  });

  test('should show no referrals message when empty', async ({ page }) => {
    // If there are no referrals, should show empty state
    const emptyState = page.locator('text=No referrals yet');
    const referralTable = page.locator('table');

    // Either empty state or table should be visible
    const emptyVisible = await emptyState.isVisible().catch(() => false);
    const tableVisible = await referralTable.isVisible().catch(() => false);

    expect(emptyVisible || tableVisible).toBe(true);
  });

  test('should not show manual apply credit button', async ({ page }) => {
    await expect(page.locator('button:has-text("Apply Free Month")')).toHaveCount(0);
  });

  test('should copy referral code to clipboard', async ({ page, context }) => {
    // Grant clipboard permissions
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    // Click copy button
    await page.click('button:has-text("Copy Code")');

    // Button should change to "Copied!"
    await expect(page.locator('button:has-text("Copied!")')).toBeVisible();

    // After 2 seconds, it should change back
    await page.waitForTimeout(2500);
    await expect(page.locator('button:has-text("Copy Code")')).toBeVisible();
  });
});

test.describe('Referrals API', () => {
  test('should validate referral codes', async ({ request }) => {
    // Test with an invalid referral code
    const response = await request.post('/api/referrals/validate', {
      data: { code: 'INVALID123' }
    });

    // Should return 404 for invalid code
    expect(response.status()).toBe(404);
    const data = await response.json();
    expect(data.valid).toBe(false);
  });

  test('should require referral code for validation', async ({ request }) => {
    const response = await request.post('/api/referrals/validate', {
      data: {}
    });

    expect(response.status()).toBe(400);
  });

  test('should require authentication for referrals endpoint', async ({ request }) => {
    const response = await request.get('/api/referrals');

    // Should return 401 for unauthenticated request
    expect(response.status()).toBe(401);
  });
});

test.describe('Referrals Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should show referrals link in sidebar', async ({ page }) => {
    await expect(page.locator('nav a:has-text("Referrals")')).toBeVisible();
  });

  test('should navigate to referrals page', async ({ page }) => {
    await page.click('nav a:has-text("Referrals")');
    await expect(page).toHaveURL('/referrals');
  });

  test('should highlight referrals link when active', async ({ page }) => {
    await page.click('nav a:has-text("Referrals")');
    await page.waitForURL('/referrals');

    const referralsLink = page.locator('nav a:has-text("Referrals")');
    await expect(referralsLink).toHaveClass(/text-primary/);
  });
});
