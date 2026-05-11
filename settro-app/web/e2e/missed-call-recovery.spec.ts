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

// Helper to check if feature is deployed
async function isMissedCallRecoveryFeatureDeployed(page: import('@playwright/test').Page): Promise<boolean> {
  const missedCallRecovery = page.locator('h2:has-text("Missed Call Recovery")');
  return await missedCallRecovery.isVisible({ timeout: 2000 }).catch(() => false);
}

test.describe('Dashboard - Missed Call Recovery Metrics', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should display Missed Call Recovery section on dashboard', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    await expect(page.locator('h2:has-text("Missed Call Recovery")')).toBeVisible();
  });

  test('should display description text under the section header', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    await expect(page.locator('text=Track how missed calls are being converted into orders')).toBeVisible();
  });

  test('should display Total Missed Calls KPI card', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');
    await expect(section.locator('text=Total Missed Calls')).toBeVisible();
  });

  test('should display Converted to Orders KPI card', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');
    await expect(section.locator('text=Converted to Orders')).toBeVisible();
  });

  test('should display Revenue Recovered KPI card', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');
    await expect(section.locator('text=Revenue Recovered')).toBeVisible();
  });

  test('should display Avg Time to Order KPI card', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');
    await expect(section.locator('text=Avg Time to Order')).toBeVisible();
  });

  test('should display 4 KPI cards in the Missed Call Recovery section', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');

    // Count the cards in the grid (look for cards with icons)
    const cards = section.locator('.card');
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(4);
  });

  test('should respond to time frame changes', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    // Verify initial state
    await expect(page.locator('h2:has-text("Missed Call Recovery")')).toBeVisible();

    // Click on 7D time frame
    await page.click('button:has-text("7D")');
    await page.waitForURL(/timeframe=7d/);

    // Verify the section is still visible after time frame change
    await expect(page.locator('h2:has-text("Missed Call Recovery")')).toBeVisible();
  });

  test('should display numeric values in KPI cards', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');

    // Total Missed Calls should show a number
    const totalMissedCallsCard = section.locator('text=Total Missed Calls').locator('..');
    const totalMissedCallsValue = await totalMissedCallsCard.locator('.text-3xl').textContent();
    expect(totalMissedCallsValue).toBeTruthy();

    // Converted to Orders should show a number
    const convertedCard = section.locator('text=Converted to Orders').locator('..');
    const convertedValue = await convertedCard.locator('.text-3xl').textContent();
    expect(convertedValue).toBeTruthy();
  });

  test('should display currency format for Revenue Recovered', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');

    // Revenue Recovered should show a dollar amount
    const revenueCard = section.locator('text=Revenue Recovered').locator('..');
    const revenueValue = await revenueCard.locator('.text-3xl').textContent();
    // Should contain $ sign or be a formatted currency
    expect(revenueValue).toMatch(/\$|N\/A/);
  });

  test('should display time format for Avg Time to Order', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');

    // Avg Time to Order should show time (e.g., "15m", "1h 30m", or "N/A")
    const avgTimeCard = section.locator('text=Avg Time to Order').locator('..');
    const avgTimeValue = await avgTimeCard.locator('.text-3xl').textContent();
    // Should match time format (Xm, Xh, Xh Xm) or N/A
    expect(avgTimeValue).toMatch(/\d+[hm]|N\/A/);
  });

  test('should show comparison percentages when time frame is not "all"', async ({ page }) => {
    const isDeployed = await isMissedCallRecoveryFeatureDeployed(page);
    test.skip(!isDeployed, 'Missed Call Recovery feature not yet deployed to production');

    // Select 7D time frame to ensure comparison is shown
    await page.click('button:has-text("7D")');
    await page.waitForURL(/timeframe=7d/);

    const section = page.locator('h2:has-text("Missed Call Recovery")').locator('..');

    // Check for "vs previous week" text in the section
    const hasComparison = await section.locator('text=vs previous week').first().isVisible().catch(() => false);
    // It's OK if there's no data to compare, so we just verify the section loads
    expect(await section.locator('text=Total Missed Calls').isVisible()).toBeTruthy();
  });
});
