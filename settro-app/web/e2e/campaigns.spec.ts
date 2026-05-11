import { test, expect } from '@playwright/test';

test.setTimeout(120000);

const TEST_EMAIL = process.env.PW_TEST_EMAIL || '';
const TEST_PASSWORD = process.env.PW_TEST_PASSWORD || '';

// Helper function to login
async function login(page: import('@playwright/test').Page) {
  test.skip(!TEST_EMAIL || !TEST_PASSWORD, 'PW_TEST_EMAIL and PW_TEST_PASSWORD are required for authenticated e2e tests');

  await page.goto('/login');
  await page.fill('input[placeholder="you@restaurant.com"]', TEST_EMAIL);
  await page.fill('input[placeholder="Enter your password"]', TEST_PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page).toHaveURL(/\/dashboard(?:\?|$)/, { timeout: 15000 });
}

test.describe('Campaigns Page', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/campaigns');
    await expect(page).toHaveURL(/\/campaigns(?:\?|$)/, { timeout: 15000 });
  });

  test('should display campaigns page header', async ({ page }) => {
    await expect(page.locator('h1:has-text("Campaigns")')).toBeVisible();
    await expect(page.locator('text=Build social and SMS campaigns, then track delivery outcomes.')).toBeVisible();
  });

  test('should display new campaign button', async ({ page }) => {
    const newCampaignButton = page.locator('a:has-text("New Campaign")');
    await expect(newCampaignButton).toBeVisible();
  });

  test('should display stats grid', async ({ page }) => {
    await expect(page.locator('text=Total Campaigns')).toBeVisible();
    await expect(page.locator('text=Draft + Scheduled')).toBeVisible();
    await expect(page.locator('text=Sending')).toBeVisible();
    await expect(page.locator('text=Delivered')).toBeVisible();
  });

  test('should display campaigns table section', async ({ page }) => {
    await expect(page.locator('h2:has-text("All Campaigns")')).toBeVisible();
  });

  test('should navigate to create campaign page', async ({ page }) => {
    await page.click('a:has-text("New Campaign")');
    await expect(page).toHaveURL(/\/campaigns\/create(?:\?|$)/, { timeout: 15000 });
  });
});

test.describe('Create Campaign Page', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/campaigns/create');
    await page.waitForLoadState('networkidle');
  });

  test('should display create campaign page header', async ({ page }) => {
    await expect(page.locator('h1:has-text("Create Campaign")')).toBeVisible();
    await expect(page.locator('text=Configure channels, audience, content, and offer behavior.')).toBeVisible();
  });

  test('should display campaign details form', async ({ page }) => {
    await expect(page.locator('h2:has-text("Campaign Details")')).toBeVisible();
    await expect(page.locator('label:has-text("Campaign Name")')).toBeVisible();
    await expect(page.locator('label:has-text("Description")')).toBeVisible();
  });

  test('should display channel targets', async ({ page }) => {
    await expect(page.locator('h2:has-text("Channel Targets")')).toBeVisible();
    await expect(page.getByText('SMS', { exact: true })).toBeVisible();
    await expect(page.getByText('Facebook DM', { exact: true })).toBeVisible();
    await expect(page.getByText('Instagram DM', { exact: true })).toBeVisible();
  });

  test('should display message section', async ({ page }) => {
    await expect(page.locator('h2:has-text("Message")')).toBeVisible();
    await expect(page.locator('textarea[placeholder*="Hi {name}! Great news from {restaurant}"]')).toBeVisible();
  });

  test('should display audience selection', async ({ page }) => {
    await expect(page.locator('h2:has-text("Target Audience")')).toBeVisible();
    await expect(page.getByText('All Customers', { exact: true })).toBeVisible();
    await expect(page.getByText('Repeat Customers', { exact: true })).toBeVisible();
    await expect(page.getByText('Inactive Customers', { exact: true })).toBeVisible();
    await expect(page.getByText('High Value', { exact: true })).toBeVisible();
    await expect(page.getByText('New Customers', { exact: true })).toBeVisible();
  });

  test('should display scheduling options', async ({ page }) => {
    await expect(page.locator('h2:has-text("Scheduling")')).toBeVisible();
    await expect(page.locator('text=Save as Draft')).toBeVisible();
    await expect(page.locator('text=Schedule for Later')).toBeVisible();
  });

  test('should display audience preview panel', async ({ page }) => {
    await expect(page.locator('h3:has-text("Audience Preview")')).toBeVisible();
    await expect(page.getByText('Recipients', { exact: true })).toBeVisible();
  });

  test('should display campaign summary panel', async ({ page }) => {
    await expect(page.locator('h3:has-text("Campaign Summary")')).toBeVisible();
  });

  test('should show character count for message', async ({ page }) => {
    const messageInput = page.locator('textarea[placeholder*="Hi {name}"]');
    await messageInput.fill('Test message for campaign');

    await expect(page.locator('text=/\\d+\\/1600/')).toBeVisible();
  });

  test('should show placeholder helper text for templating', async ({ page }) => {
    const messageInput = page.locator('textarea[placeholder*="Hi {name}"]');
    await messageInput.fill('Hello {name}, welcome to {restaurant}!');

    await expect(page.locator('text=Use {name} and {restaurant} placeholders.')).toBeVisible();
  });

  test('should update audience count when segment changes', async ({ page }) => {
    await Promise.all([
      page.waitForResponse(response =>
        response.url().includes('/api/campaigns/audience') && response.status() === 200
      ),
      page.click('label:has-text("Repeat Customers")'),
    ]);

    // The count should be displayed
    await expect(page.locator('.text-primary.text-3xl')).toBeVisible();
  });

  test('should show date/time inputs when scheduling', async ({ page }) => {
    await page.click('label:has-text("Schedule for Later")');

    await expect(page.locator('input[type="date"]')).toBeVisible();
    await expect(page.locator('input[type="time"]')).toBeVisible();
  });

  test('should have back button to campaigns list', async ({ page }) => {
    const backButton = page.locator('a[href="/campaigns"]').last();
    await expect(backButton).toBeVisible();

    await backButton.click();
    await expect(page).toHaveURL(/\/campaigns(?:\?|$)/, { timeout: 15000 });
  });

  test('should validate required fields', async ({ page }) => {
    // Try to submit without filling required fields
    const submitButton = page.locator('button:has-text("Create Campaign")');
    await expect(submitButton).toBeDisabled();

    // Fill only name
    await page.fill('input[placeholder*="Weekend Promo"]', 'Test Campaign');
    await expect(submitButton).toBeDisabled();

    // Fill message as well
    await page.locator('textarea[placeholder*="Hi {name}"]').fill('Test message');
    await expect(submitButton).toBeEnabled();
  });
});

test.describe('Campaigns API', () => {
  test('should require authentication for campaigns endpoint', async ({ request }) => {
    const response = await request.get('/api/campaigns');
    expect(response.status()).toBe(401);
  });

  test('should require authentication for audience endpoint', async ({ request }) => {
    const response = await request.post('/api/campaigns/audience', {
      data: { audience_segment: 'all_customers' }
    });
    expect(response.status()).toBe(401);
  });

  test('should require authentication for campaign creation', async ({ request }) => {
    const response = await request.post('/api/campaigns', {
      data: {
        name: 'Test Campaign',
        message_template: 'Test message',
        audience_segment: 'all_customers'
      }
    });
    expect(response.status()).toBe(401);
  });
});

test.describe('Campaigns Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('should show campaigns link in sidebar', async ({ page }) => {
    await expect(page.locator('nav a:has-text("Campaigns")')).toBeVisible();
  });

  test('should navigate to campaigns page', async ({ page }) => {
    await page.click('nav a:has-text("Campaigns")');
    await expect(page).toHaveURL(/\/campaigns(?:\?|$)/, { timeout: 15000 });
  });

  test('should highlight campaigns link when active', async ({ page }) => {
    await page.click('nav a:has-text("Campaigns")');
    await expect(page).toHaveURL(/\/campaigns(?:\?|$)/, { timeout: 15000 });

    const campaignsLink = page.locator('nav a:has-text("Campaigns")');
    await expect(campaignsLink).toHaveClass(/text-primary/);
  });
});
