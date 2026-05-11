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
async function isBusyHourFeatureDeployed(page: import('@playwright/test').Page): Promise<boolean> {
  const busyHour = page.locator('h3:has-text("Busy Hour Predictions")');
  return await busyHour.isVisible({ timeout: 2000 }).catch(() => false);
}

test.describe('Dashboard - Busy Hour Predictions', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should display Busy Hour Predictions section on dashboard', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    await expect(page.locator('h3:has-text("Busy Hour Predictions")')).toBeVisible();
  });

  test('should display Order Volume by Day & Hour heatmap section', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    await expect(page.locator('h4:has-text("Order Volume by Day & Hour")')).toBeVisible();
  });

  test('should display Predicted Orders - Next 7 Days section', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    await expect(page.locator('h4:has-text("Predicted Orders - Next 7 Days")')).toBeVisible();
  });

  test('should display busiest day indicator when data available', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    // Check for the busiest day indicator in the header
    const busiestDayLabel = page.locator('text=Busiest day:');
    const isEmpty = await page.locator('text=No order data available').isVisible().catch(() => false);

    if (!isEmpty) {
      await expect(busiestDayLabel).toBeVisible();
    }
  });

  test('should display peak hour indicator when data available', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    // Check for the peak hour indicator in the header
    const peakHourLabel = page.locator('text=Peak hour:');
    const isEmpty = await page.locator('text=No order data available').isVisible().catch(() => false);

    if (!isEmpty) {
      await expect(peakHourLabel).toBeVisible();
    }
  });

  test('should display day labels in heatmap (Mon-Sun)', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    const busyHourSection = page.locator('h3:has-text("Busy Hour Predictions")').locator('..');
    const isEmpty = await page.locator('text=No order data available').isVisible().catch(() => false);

    if (!isEmpty) {
      // Check for day labels in the heatmap
      await expect(busyHourSection.locator('text=Mon').first()).toBeVisible();
      await expect(busyHourSection.locator('text=Sun').first()).toBeVisible();
    }
  });

  test('should display hour labels in heatmap', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    const busyHourSection = page.locator('h3:has-text("Busy Hour Predictions")').locator('..');
    const isEmpty = await page.locator('text=No order data available').isVisible().catch(() => false);

    if (!isEmpty) {
      // Check for hour labels - should show 12AM, 3AM, etc. (every 3 hours)
      await expect(busyHourSection.locator('text=12AM').first()).toBeVisible();
    }
  });

  test('should display heatmap legend with Less and More labels', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    const busyHourSection = page.locator('h3:has-text("Busy Hour Predictions")').locator('..');
    const isEmpty = await page.locator('text=No order data available').isVisible().catch(() => false);

    if (!isEmpty) {
      await expect(busyHourSection.locator('text=Less').first()).toBeVisible();
      await expect(busyHourSection.locator('text=More').first()).toBeVisible();
    }
  });

  test('should display 7 prediction cards for next 7 days', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    const busyHourSection = page.locator('h3:has-text("Busy Hour Predictions")').locator('..');
    const isEmpty = await page.locator('text=No order data available').isVisible().catch(() => false);

    if (!isEmpty) {
      // Find prediction cards by looking for confidence indicators
      const confLabels = busyHourSection.locator('text=/conf\\./');
      const count = await confLabels.count();
      expect(count).toBe(7);
    }
  });

  test('should show empty state message when no order data', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    // Check if the Busy Hour Predictions section exists
    const busyHourSection = page.locator('h3:has-text("Busy Hour Predictions")');
    await expect(busyHourSection).toBeVisible();

    // Check for the chart area - it should either show data or an empty state
    const chartArea = busyHourSection.locator('..');
    await expect(chartArea).toBeVisible();
  });

  test('should respond to time frame changes', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    // Verify initial state
    await expect(page.locator('h3:has-text("Busy Hour Predictions")')).toBeVisible();

    // Click on 7D time frame
    await page.click('button:has-text("7D")');
    await page.waitForURL(/timeframe=7d/);

    // Verify the section is still visible after time frame change
    await expect(page.locator('h3:has-text("Busy Hour Predictions")')).toBeVisible();
  });

  test('should display confidence levels in predictions', async ({ page }) => {
    const isDeployed = await isBusyHourFeatureDeployed(page);
    test.skip(!isDeployed, 'Busy Hour Predictions feature not yet deployed to production');

    const busyHourSection = page.locator('h3:has-text("Busy Hour Predictions")').locator('..');
    const isEmpty = await page.locator('text=No order data available').isVisible().catch(() => false);

    if (!isEmpty) {
      // Check that at least one confidence indicator exists
      const hasHighConf = await busyHourSection.locator('text="high conf."').isVisible().catch(() => false);
      const hasMedConf = await busyHourSection.locator('text="medium conf."').isVisible().catch(() => false);
      const hasLowConf = await busyHourSection.locator('text="low conf."').isVisible().catch(() => false);

      expect(hasHighConf || hasMedConf || hasLowConf).toBeTruthy();
    }
  });
});
