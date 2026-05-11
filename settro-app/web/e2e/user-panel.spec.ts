import { test, expect } from '@playwright/test';

const TEST_EMAIL = process.env.PW_TEST_EMAIL || '';
const TEST_PASSWORD = process.env.PW_TEST_PASSWORD || '';
const TEST_RESTAURANT_NAME = process.env.PW_TEST_RESTAURANT_NAME || 'Demo Restaurant';

// Helper function to login
async function login(page: import('@playwright/test').Page) {
  test.skip(!TEST_EMAIL || !TEST_PASSWORD, 'PW_TEST_EMAIL and PW_TEST_PASSWORD are required for authenticated e2e tests');

  await page.goto('/login');
  await page.fill('input[placeholder="you@restaurant.com"]', TEST_EMAIL);
  await page.fill('input[placeholder="Enter your password"]', TEST_PASSWORD);
  await page.click('button:has-text("Sign in")');
  await page.waitForURL('/dashboard', { timeout: 10000 });
}

test.describe('User Panel', () => {
  test.describe('Login', () => {
    test('should display hosted sign-in entrypoint', async ({ page }) => {
      await page.goto('/login?error=auth_callback_error');
      await expect(page.locator('h1:has-text("Welcome back")')).toBeVisible();
      await expect(page.locator('text=Sign in with WorkOS AuthKit')).toBeVisible();
      await expect(page.locator('a:has-text("Continue to sign in")')).toHaveAttribute('href', '/auth/start?mode=signin');
    });

    test('should redirect plain login visits to hosted auth', async ({ page }) => {
      await page.goto('/login');
      await expect(page).toHaveURL(/\/auth\/start\?mode=signin/);
    });

    test('should show password reset link when login renders locally', async ({ page }) => {
      await page.goto('/login?error=auth_callback_error');
      await expect(page.locator('a:has-text("Start here")')).toHaveAttribute('href', '/forgot-password');
    });
  });

  test.describe('Dashboard (Overview)', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
    });

    test('should display dashboard header', async ({ page }) => {
      await expect(page.locator('h1:has-text("Overview")')).toBeVisible();
      await expect(page.locator('text=Your restaurant\'s performance')).toBeVisible();
    });

    test('should display key metrics cards', async ({ page }) => {
      await expect(page.locator('text=Missed Calls')).toBeVisible();
      await expect(page.locator('text=Orders Saved')).toBeVisible();
      await expect(page.locator('text=Revenue Saved')).toBeVisible();
      await expect(page.locator('text=Response Rate')).toBeVisible();
    });

    test('should display time filter buttons', async ({ page }) => {
      await expect(page.locator('button:has-text("1D")')).toBeVisible();
      await expect(page.locator('button:has-text("7D")')).toBeVisible();
      await expect(page.locator('button:has-text("1M")')).toBeVisible();
      await expect(page.locator('button:has-text("1Y")')).toBeVisible();
      await expect(page.locator('button:has-text("All")')).toBeVisible();
    });

    test('should update time period when filter clicked', async ({ page }) => {
      // Click 1D filter
      await page.click('button:has-text("1D")');
      await expect(page.locator('text=Last 24 Hours')).toBeVisible();

      // Click 7D filter
      await page.click('button:has-text("7D")');
      await expect(page.locator('text=Last 7 Days')).toBeVisible();

      // Click All filter
      await page.click('button:has-text("All")');
      await expect(page.locator('text=All Time')).toBeVisible();
    });

    test('should display analytics charts', async ({ page }) => {
      await expect(page.locator('h3:has-text("Orders Over Time")')).toBeVisible();
      await expect(page.locator('h3:has-text("Revenue Over Time")')).toBeVisible();
      await expect(page.locator('h3:has-text("Conversion Funnel")')).toBeVisible();
      await expect(page.locator('h3:has-text("Orders by Day of Week")')).toBeVisible();
      await expect(page.locator('h3:has-text("Orders by Hour")')).toBeVisible();
      await expect(page.locator('h3:has-text("Recent Activity")')).toBeVisible();
    });
  });

  test.describe('Navigation', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
    });

    test('should display sidebar navigation', async ({ page }) => {
      await expect(page.locator('nav a:has-text("Overview")')).toBeVisible();
      await expect(page.locator('nav a:has-text("Conversations")')).toBeVisible();
      await expect(page.locator('nav a:has-text("Settings")')).toBeVisible();
    });

    test('should display restaurant name in sidebar', async ({ page }) => {
      await expect(page.locator(`text=${TEST_RESTAURANT_NAME}`)).toBeVisible();
    });

    test('should navigate to Conversations', async ({ page }) => {
      await page.click('nav a:has-text("Conversations")');
      await page.waitForURL('/conversations');
      await expect(page.locator('h1:has-text("Conversations")')).toBeVisible();
    });

    test('should navigate to Settings', async ({ page }) => {
      await page.click('nav a:has-text("Settings")');
      await page.waitForURL('/settings');
      await expect(page.locator('h1:has-text("Settings")')).toBeVisible();
    });

    test('should display sign out button', async ({ page }) => {
      await expect(page.locator('button:has-text("Sign out")')).toBeVisible();
    });
  });

  test.describe('Conversations Page', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
      await page.click('nav a:has-text("Conversations")');
      await page.waitForURL('/conversations');
    });

    test('should display conversations header', async ({ page }) => {
      await expect(page.locator('h1:has-text("Conversations")')).toBeVisible();
      await expect(page.locator('text=View and manage customer conversations')).toBeVisible();
    });

    test('should display search box', async ({ page }) => {
      await expect(page.locator('input[placeholder*="Search by phone or name"]')).toBeVisible();
    });

    test('should display status filter', async ({ page }) => {
      const statusFilter = page.locator('select').first();
      await expect(statusFilter).toBeVisible();

      // Check filter has correct options by checking the select value can be changed
      await expect(statusFilter).toHaveValue('all');
      await statusFilter.selectOption('active');
      await expect(statusFilter).toHaveValue('active');
      await statusFilter.selectOption('completed');
      await expect(statusFilter).toHaveValue('completed');
    });

    test('should display channel filter dropdown', async ({ page }) => {
      const channelFilter = page.locator('select[aria-label="Filter by channel"]');
      await expect(channelFilter).toBeVisible();

      // Check filter has correct options
      await expect(channelFilter).toHaveValue('all');
      await channelFilter.selectOption('sms');
      await expect(channelFilter).toHaveValue('sms');
      await channelFilter.selectOption('facebook');
      await expect(channelFilter).toHaveValue('facebook');
      await channelFilter.selectOption('instagram');
      await expect(channelFilter).toHaveValue('instagram');
      await channelFilter.selectOption('all');
      await expect(channelFilter).toHaveValue('all');
    });

    test('should show empty state when no conversations', async ({ page }) => {
      await expect(page.locator('text=No conversations found')).toBeVisible();
    });
  });

  test.describe('Settings - Profile Tab', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
      await page.click('nav a:has-text("Settings")');
      await page.waitForURL('/settings');
    });

    test('should display settings header', async ({ page }) => {
      await expect(page.locator('h1:has-text("Settings")')).toBeVisible();
      await expect(page.locator('text=Manage your restaurant\'s configuration')).toBeVisible();
    });

    test('should display settings tabs', async ({ page }) => {
      await expect(page.locator('button:has-text("Profile")')).toBeVisible();
      await expect(page.locator('button:has-text("Phone")')).toBeVisible();
      await expect(page.locator('button:has-text("Ordering")')).toBeVisible();
      await expect(page.locator('button:has-text("Notifications")')).toBeVisible();
      await expect(page.locator('button:has-text("Billing")')).toBeVisible();
    });

    test('should display profile form fields', async ({ page }) => {
      await expect(page.locator('h2:has-text("Restaurant Profile")')).toBeVisible();
      await expect(page.locator('text=Restaurant Name')).toBeVisible();
      await expect(page.locator('text=Timezone')).toBeVisible();
      await expect(page.locator('text=Business Hours')).toBeVisible();
    });

    test('should display business hours for all days', async ({ page }) => {
      const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
      for (const day of days) {
        await expect(page.locator(`text=${day}`)).toBeVisible();
      }
    });

    test('should have save changes button', async ({ page }) => {
      await expect(page.locator('button:has-text("Save Changes")')).toBeVisible();
    });
  });

  test.describe('Settings - Phone Tab', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
      await page.click('nav a:has-text("Settings")');
      await page.waitForURL('/settings');
      await page.click('button:has-text("Phone")');
    });

    test('should display phone configuration', async ({ page }) => {
      await expect(page.locator('h2:has-text("Phone Configuration")')).toBeVisible();
    });

    test('should display Settro number as read-only', async ({ page }) => {
      await expect(page.getByText('Your Settro Number', { exact: true })).toBeVisible();
      const settroNumberInput = page.locator('input[disabled]').first();
      await expect(settroNumberInput).toBeVisible();
    });

    test('should show active status badge', async ({ page }) => {
      await expect(page.locator('text=Active')).toBeVisible();
    });

    test('should display forward number field', async ({ page }) => {
      await expect(page.locator('text=Forward Number')).toBeVisible();
      const forwardInput = page.locator('input[placeholder*="555"]');
      await expect(forwardInput).toBeVisible();
    });
  });

  test.describe('Settings - Ordering Tab', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
      await page.click('nav a:has-text("Settings")');
      await page.waitForURL('/settings');
      await page.click('button:has-text("Ordering")');
    });

    test('should display ordering configuration', async ({ page }) => {
      await expect(page.locator('h2:has-text("Ordering Configuration")')).toBeVisible();
    });

    test('should show Square/Clover connect actions (no legacy POS UI)', async ({ page }) => {
      // The removed legacy ordering-url flow must not exist anymore.
      await expect(page.locator('text=Online Ordering URL')).toHaveCount(0);

      const squareConnected = await page.locator('text=Square Connected').isVisible();
      const cloverConnected = await page.locator('text=Clover Connected').isVisible();

      if (squareConnected) {
        await expect(page.locator('a:has-text("Reconnect Square")')).toBeVisible();
      } else if (cloverConnected) {
        await expect(page.locator('a:has-text("Reconnect Clover")')).toBeVisible();
      } else {
        await expect(page.locator('a:has-text("Connect Square")')).toBeVisible();
        await expect(page.locator('a:has-text("Connect Clover")')).toBeVisible();
      }
    });
  });

  test.describe('Settings - Notifications Tab', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
      await page.click('nav a:has-text("Settings")');
      await page.waitForURL('/settings');
      await page.click('button:has-text("Notifications")');
    });

    test('should display notifications placeholder', async ({ page }) => {
      await expect(page.locator('h2:has-text("Notification Preferences")')).toBeVisible();
      await expect(page.locator('h3:has-text("Coming Soon")')).toBeVisible();
    });

    test('should explain upcoming features', async ({ page }) => {
      await expect(page.locator('text=Staff notification settings will be available')).toBeVisible();
    });
  });

  test.describe('Settings - Billing Tab', () => {
    test.beforeEach(async ({ page }) => {
      await login(page);
      await page.click('nav a:has-text("Settings")');
      await page.waitForURL('/settings');
      await page.click('button:has-text("Billing")');
    });

    test('should display billing header', async ({ page }) => {
      await expect(page.locator('h2:has-text("Billing & Subscription")')).toBeVisible();
    });

    test('should display current plan', async ({ page }) => {
      await expect(page.locator('h3:has-text("Settro Pro")')).toBeVisible();
      await expect(page.locator('text=$99/month')).toBeVisible();
    });

    test('should show active status', async ({ page }) => {
      await expect(page.locator('text=Active')).toBeVisible();
    });

    test('should display manage billing button', async ({ page }) => {
      await expect(page.locator('button:has-text("Manage Billing")')).toBeVisible();
    });

    test('should list included features', async ({ page }) => {
      await expect(page.locator('text=What\'s included:')).toBeVisible();
      await expect(page.locator('text=Unlimited missed call recovery')).toBeVisible();
      await expect(page.locator('text=Automated SMS conversations')).toBeVisible();
      await expect(page.locator('text=Real-time dashboard analytics')).toBeVisible();
      await expect(page.locator('text=Customer contact management')).toBeVisible();
      await expect(page.locator('text=Priority support')).toBeVisible();
    });
  });
});
