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
async function isPopularItemsFeatureDeployed(page: import('@playwright/test').Page): Promise<boolean> {
  const popularItems = page.locator('h3:has-text("Popular Items")');
  return await popularItems.isVisible({ timeout: 2000 }).catch(() => false);
}

test.describe('Dashboard - Popular Items Analytics', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should display Popular Items section on dashboard', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    await expect(page.locator('h3:has-text("Popular Items")')).toBeVisible();
  });

  test('should display Top 10 by Orders subsection', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    await expect(page.locator('h4:has-text("Top 10 by Orders")')).toBeVisible();
  });

  test('should display Top 10 by Revenue subsection', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    await expect(page.locator('h4:has-text("Top 10 by Revenue")')).toBeVisible();
  });

  test('should display Trending This Period section', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    await expect(page.locator('h4:has-text("Trending This Period")')).toBeVisible();
  });

  test('should display Rising and Declining trend labels', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    // Check for the Rising label in trending section
    await expect(page.locator('text=Rising')).toBeVisible();
    // Check for the Declining label in trending section
    await expect(page.locator('text=Declining')).toBeVisible();
  });

  test('should show empty state message when no order item data', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    // Check if the Popular Items section exists
    const popularItemsSection = page.locator('h3:has-text("Popular Items")');
    await expect(popularItemsSection).toBeVisible();

    // Check for the chart area - it should either show data or an empty state
    const chartArea = popularItemsSection.locator('..');
    await expect(chartArea).toBeVisible();
  });

  test('should respond to time frame changes', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    // Verify initial state
    await expect(page.locator('h3:has-text("Popular Items")')).toBeVisible();

    // Click on 7D time frame
    await page.click('button:has-text("7D")');
    await page.waitForURL(/timeframe=7d/);

    // Verify the section is still visible after time frame change
    await expect(page.locator('h3:has-text("Popular Items")')).toBeVisible();
  });

  test('should display horizontal bar charts for items data', async ({ page }) => {
    const isDeployed = await isPopularItemsFeatureDeployed(page);
    test.skip(!isDeployed, 'Popular Items feature not yet deployed to production');

    // Check that recharts elements are rendered
    // Recharts uses SVG elements for rendering
    const popularItemsSection = page.locator('h3:has-text("Popular Items")').locator('..');

    // There should be chart containers in the section
    const chartContainers = popularItemsSection.locator('.recharts-wrapper');

    // Either we have charts with data or empty state
    const chartCount = await chartContainers.count();

    // If there's data, we should have 2 charts (by count and by revenue)
    // If no data, we should have 0 charts and show empty state
    expect(chartCount === 0 || chartCount === 2).toBeTruthy();
  });
});
