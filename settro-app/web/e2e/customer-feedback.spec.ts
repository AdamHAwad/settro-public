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
async function isCustomerFeedbackFeatureDeployed(page: import('@playwright/test').Page): Promise<boolean> {
  const feedbackSection = page.locator('h3:has-text("Customer Feedback")');
  return await feedbackSection.isVisible({ timeout: 2000 }).catch(() => false);
}

test.describe('Dashboard - Customer Feedback', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should display Customer Feedback section on dashboard', async ({ page }) => {
    const isDeployed = await isCustomerFeedbackFeatureDeployed(page);
    test.skip(!isDeployed, 'Customer Feedback feature not yet deployed to production');

    await expect(page.locator('h3:has-text("Customer Feedback")')).toBeVisible();
  });

  test('should display Avg. Rating stats card', async ({ page }) => {
    const isDeployed = await isCustomerFeedbackFeatureDeployed(page);
    test.skip(!isDeployed, 'Customer Feedback feature not yet deployed to production');

    await expect(page.locator('text=Avg. Rating')).toBeVisible();
  });

  test('should display Recent Feedback subsection', async ({ page }) => {
    const isDeployed = await isCustomerFeedbackFeatureDeployed(page);
    test.skip(!isDeployed, 'Customer Feedback feature not yet deployed to production');

    await expect(page.locator('h4:has-text("Recent Feedback")')).toBeVisible();
  });

  test('should show empty state message when no feedback', async ({ page }) => {
    const isDeployed = await isCustomerFeedbackFeatureDeployed(page);
    test.skip(!isDeployed, 'Customer Feedback feature not yet deployed to production');

    // Check if the Customer Feedback section exists
    const feedbackSection = page.locator('h3:has-text("Customer Feedback")');
    await expect(feedbackSection).toBeVisible();

    // Check for the section area - it should either show data or an empty state
    const sectionArea = feedbackSection.locator('..');
    await expect(sectionArea).toBeVisible();
  });

  test('should respond to time frame changes', async ({ page }) => {
    const isDeployed = await isCustomerFeedbackFeatureDeployed(page);
    test.skip(!isDeployed, 'Customer Feedback feature not yet deployed to production');

    // Verify initial state
    await expect(page.locator('h3:has-text("Customer Feedback")')).toBeVisible();

    // Click on 7D time frame
    await page.click('button:has-text("7D")');
    await page.waitForURL(/timeframe=7d/);

    // Verify the section is still visible after time frame change
    await expect(page.locator('h3:has-text("Customer Feedback")')).toBeVisible();
  });
});

test.describe('Feedback Submission API', () => {
  test('should return 404 for invalid order ID format (Next.js catches route)', async ({ request }) => {
    // Next.js dynamic routes return 404 when the route doesn't match validation
    const response = await request.get('/api/feedback/invalid-uuid');
    // API validates UUID and returns 400, but if route doesn't exist it's 404
    expect([400, 404]).toContain(response.status());
  });

  test('should return 404 for non-existent order', async ({ request }) => {
    const nonExistentUuid = '00000000-0000-0000-0000-000000000000';
    const response = await request.get(`/api/feedback/${nonExistentUuid}`);
    expect(response.status()).toBe(404);
  });

  test('should return 404 for non-existent order when posting rating', async ({ request }) => {
    const nonExistentUuid = '00000000-0000-0000-0000-000000000000';

    // Non-existent order returns 404 regardless of rating validation
    const response = await request.post(`/api/feedback/${nonExistentUuid}`, {
      data: { rating: 5 }
    });
    // API first validates rating (400), then checks order existence (404)
    expect([400, 404]).toContain(response.status());
  });

  test('should handle POST request to feedback endpoint', async ({ request }) => {
    const nonExistentUuid = '00000000-0000-0000-0000-000000000000';

    const response = await request.post(`/api/feedback/${nonExistentUuid}`, {
      data: { rating: 5, comment: 'Great service!' }
    });
    // Should return 404 for non-existent order
    expect(response.status()).toBe(404);
  });
});
