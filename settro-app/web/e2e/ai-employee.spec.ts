import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

const TEST_EMAIL =
  process.env.SETTRO_SHARED_EMAIL || "";
const TEST_PASSWORD =
  process.env.SETTRO_SHARED_PASSWORD || "";
const TEST_RESTAURANT_NAME =
  process.env.SETTRO_AI_EMPLOYEE_TEST_RESTAURANT_NAME || "";

function getSupabaseAdminClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Supabase service role credentials are required for AI Employee E2E setup"
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function getRestaurantIdsForEmail(email: string): Promise<string[]> {
  const supabase = getSupabaseAdminClient();
  const { data: user } = await supabase
    .from("app_users")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (!user?.id) {
    return [];
  }

  const { data: memberships } = await supabase
    .from("user_restaurants")
    .select("restaurant_id")
    .eq("user_id", user.id);

  return (memberships || [])
    .map((membership) => membership.restaurant_id)
    .filter((value): value is string => typeof value === "string");
}

async function getRestaurantIdByName(restaurantName: string) {
  const supabase = getSupabaseAdminClient();
  const { data: restaurant, error } = await supabase
    .from("restaurants")
    .select("id")
    .eq("name", restaurantName)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return restaurant?.id || null;
}

async function markRestaurantReadyById(restaurantId: string) {
  const supabase = getSupabaseAdminClient();
  await supabase
    .from("restaurants")
    .update({
      subscription_status: "active",
      subscription_plan: "growth",
      onboarding_completed: true,
    })
    .eq("id", restaurantId);
}

async function markRestaurantReady(restaurantName: string) {
  const restaurantId = await getRestaurantIdByName(restaurantName);

  if (!restaurantId) {
    return false;
  }

  await markRestaurantReadyById(restaurantId);
  return true;
}

async function markRestaurantsReadyForEmail(email: string) {
  const restaurantIds = await getRestaurantIdsForEmail(email);
  if (restaurantIds.length === 0) {
    return false;
  }

  const supabase = getSupabaseAdminClient();
  await supabase
    .from("restaurants")
    .update({
      subscription_status: "active",
      subscription_plan: "growth",
      onboarding_completed: true,
    })
    .in("id", restaurantIds);

  return true;
}

async function login(page: Page) {
  test.skip(!TEST_EMAIL || !TEST_PASSWORD, "SETTRO_SHARED_EMAIL and SETTRO_SHARED_PASSWORD are required for AI Employee e2e tests");

  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByRole("button", { name: /continue/i }).click({
    noWaitAfter: true,
  });

  await expect(page).toHaveURL(/\/password(?:\?|$)/, { timeout: 30000 });
  await page.locator('input[type="password"]').fill(TEST_PASSWORD);
  await page.getByRole("button", { name: /sign in|teken in/i }).click({
    noWaitAfter: true,
  });

  await markRestaurantsReadyForEmail(TEST_EMAIL).catch(() => false);
  await markRestaurantReady(TEST_RESTAURANT_NAME).catch(() => false);

  await expect(page).toHaveURL(
    /\/(organization-selection|register|subscribe|dashboard)(?:\?|$)/,
    { timeout: 30000 }
  );

  if (page.url().includes("/organization-selection")) {
    const restaurantButton = page.getByRole("button", {
      name: TEST_RESTAURANT_NAME,
    });
    if (await restaurantButton.count()) {
      await restaurantButton.click({ noWaitAfter: true });
    } else {
      await page.getByRole("button").filter({ hasText: /.+/ }).first().click({
        noWaitAfter: true,
      });
    }

    await markRestaurantsReadyForEmail(TEST_EMAIL).catch(() => false);
    await expect(page).toHaveURL(
      /\/(register|subscribe|dashboard)(?:\?|$)/,
      { timeout: 30000 }
    );

    if (page.url().includes("/subscribe")) {
      await markRestaurantsReadyForEmail(TEST_EMAIL);
      await page.goto("/dashboard");
      await expect(page).toHaveURL(/\/dashboard(?:\?|$)/, { timeout: 30000 });
      return;
    }
  }

  if (page.url().includes("/register")) {
    const restaurantName = `AI Employee E2E ${Date.now()}`;
    await page.locator("#restaurantName").fill(restaurantName);
    await page.getByRole("button", { name: /continue to setup/i }).click({
      noWaitAfter: true,
    });

    await expect(page).toHaveURL(/\/subscribe(?:\?|$)/, { timeout: 60000 });

    const supabase = getSupabaseAdminClient();
    await expect
      .poll(
        async () => {
          const { data, error } = await supabase
            .from("restaurants")
            .select("id")
            .eq("name", restaurantName)
            .maybeSingle();

          if (error) {
            throw error;
          }

          return data?.id || null;
        },
        { timeout: 30000 }
      )
      .not.toBeNull();

    const { data: restaurant } = await supabase
      .from("restaurants")
      .select("id")
      .eq("name", restaurantName)
      .single();

    if (!restaurant?.id) {
      throw new Error(`Failed to load restaurant record for ${restaurantName}`);
    }

    await supabase
      .from("restaurants")
      .update({
        subscription_status: "active",
        subscription_plan: "growth",
        onboarding_completed: true,
      })
      .eq("id", restaurant.id);
  } else {
    await markRestaurantReady(TEST_RESTAURANT_NAME);
  }

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard(?:\?|$)/, { timeout: 30000 });
}

async function getConsolePayload(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch("/api/ai-employee/console", {
      credentials: "include",
    });
    return response.json();
  });
}

async function expectNoServiceUnavailable(page: Page) {
  await expect(page.locator("body")).not.toContainText(/Service Unavailable/i);
}

async function clickEnabledButtonByName(page: Page, name: RegExp) {
  const button = page
    .getByRole("button", { name })
    .locator(":scope:not([disabled])")
    .first();
  await expect(button).toBeVisible();
  await button.click();
}

test.describe("AI Employee", () => {
  test.skip(
    process.env.AI_EMPLOYEE_ENABLED !== "true",
    "requires AI_EMPLOYEE_ENABLED=true"
  );
  test.skip(
    !TEST_EMAIL || !TEST_PASSWORD || !TEST_RESTAURANT_NAME,
    "requires SETTRO_SHARED_EMAIL, SETTRO_SHARED_PASSWORD, and SETTRO_AI_EMPLOYEE_TEST_RESTAURANT_NAME"
  );

  test.describe.configure({ mode: "serial" });

  test("refreshes, opens evidence, dismisses a recommendation, and answers why without Service Unavailable", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/ai-employee");
    await expect(page.getByTestId("ai-employee-page")).toBeVisible();
    await expect(page.getByTestId("ai-employee-recommendations-card")).toBeVisible();
    await expect(page.getByTestId("ai-employee-history-card")).toBeVisible();
    await expect(page.getByTestId("ai-employee-chat-panel")).toBeVisible();
    await expectNoServiceUnavailable(page);

    const refreshResponsePromise = page.waitForResponse((response) => {
      return (
        response.url().includes("/api/ai-employee/runs") &&
        response.request().method() === "POST"
      );
    });

    await clickEnabledButtonByName(page, /refresh analysis/i);

    const refreshResponse = await refreshResponsePromise;
    expect(refreshResponse.ok()).toBe(true);

    await expect.poll(async () => {
      const payload = await getConsolePayload(page);
      return payload.recommendations.length;
    }).toBeGreaterThan(0);

    const consolePayload = await getConsolePayload(page);
    const firstRecommendation = consolePayload.recommendations[0];
    expect(firstRecommendation).toBeTruthy();
    expect(firstRecommendation.evidence.length).toBeGreaterThan(0);

    await expect(
      page.getByRole("heading", { name: firstRecommendation.title })
    ).toBeVisible();
    await page.getByRole("button", { name: /view evidence/i }).first().click();
    await expect(
      page.getByText(firstRecommendation.evidence[0].metric, { exact: false })
    ).toBeVisible();
    await expect(
      page.getByText(firstRecommendation.evidence[0].value, { exact: false })
    ).toBeVisible();
    await expectNoServiceUnavailable(page);

    await page.getByRole("button", { name: /ask why/i }).first().click();
    await expect(
      page
        .getByTestId("ai-employee-recommendations-card")
        .getByText(firstRecommendation.why_prompt, { exact: false })
    ).toBeVisible();
    await expectNoServiceUnavailable(page);

    const dismissResponsePromise = page.waitForResponse((response) => {
      return (
        response.url().includes(
          `/api/ai-employee/recommendations/${firstRecommendation.id}/dismiss`
        ) && response.request().method() === "POST"
      );
    });

    await page.getByRole("button", { name: /not now/i }).first().click();

    const dismissResponse = await dismissResponsePromise;
    expect(dismissResponse.ok()).toBe(true);
    await expectNoServiceUnavailable(page);
  });

  test("decides a seeded approval request when one is present", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/ai-employee");
    await expect(page.getByTestId("ai-employee-page")).toBeVisible();

    const consolePayload = await getConsolePayload(page);
    const approval = consolePayload.pending_approvals?.[0];
    if (!approval) {
      test.skip(true, "requires an externally seeded approval row");
      return;
    }

    await expect(
      page.getByText(approval.title, { exact: false })
    ).toBeVisible();

    const decisionResponsePromise = page.waitForResponse((response) => {
      return (
        response.url().includes(
          `/api/ai-employee/approvals/${approval.id}/decision`
        ) && response.request().method() === "POST"
      );
    });

    await clickEnabledButtonByName(page, /approve/i);

    const decisionResponse = await decisionResponsePromise;
    expect(decisionResponse.ok()).toBe(true);
    await expect.poll(async () => {
      const payload = await getConsolePayload(page);
      return payload.pending_approvals.some(
        (item: { id: string }) => item.id === approval.id
      );
    }).toBe(false);
    await expectNoServiceUnavailable(page);
  });
});
