import {
  classifyFacebookManagedPages,
  subscribeFacebookPageToWebhooks,
} from "@/lib/facebook-connection";
import {
  createSocialOauthPendingSession,
  deleteSocialOauthPendingSession,
  updateSocialOauthPendingSession,
} from "@/lib/social-oauth-pending-sessions";

type FacebookManagedPage = {
  id: string;
  name: string | null;
  accessToken: string;
};

type FacebookDatabaseClient = {
  from: (table: string) => {
    update: (payload: Record<string, string | null>) => {
      eq: (
        column: string,
        value: string
      ) => PromiseLike<{ error: unknown }> | { error: unknown };
    };
  };
};

function createFacebookConnectError(message: string, code: string) {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function toPendingCandidatePages(pages: FacebookManagedPage[]) {
  return pages.map((page) => ({
    id: page.id,
    name: page.name || null,
    accessToken: page.accessToken,
  }));
}

export function buildFacebookPagesUnavailableMessage(
  pageInventory: Array<{ id: string; name: string }>
) {
  const pageNames = pageInventory
    .slice(0, 3)
    .map((page) => page.name || page.id)
    .join(", ");

  return `Meta returned ${pageInventory.length} Facebook Page${
    pageInventory.length === 1 ? "" : "s"
  } (${pageNames}) but no usable Page access token. Reconnect and approve all requested permissions, and make sure your Facebook user can manage the Page.`;
}

export async function finalizeFacebookPageConnection(input: {
  databaseClient: FacebookDatabaseClient;
  restaurantId: string;
  page: FacebookManagedPage;
  facebookOauthUserId: string | null;
  pendingSessionId?: string | null;
}) {
  await subscribeFacebookPageToWebhooks({
    pageId: input.page.id,
    pageAccessToken: input.page.accessToken,
  });

  const updateData = {
    facebook_page_id: input.page.id,
    facebook_page_access_token: input.page.accessToken,
    facebook_page_name: input.page.name || null,
    facebook_oauth_user_id: input.facebookOauthUserId,
  };

  const updateResult = await input.databaseClient
    .from("restaurants")
    .update(updateData)
    .eq("id", input.restaurantId);

  if (updateResult?.error) {
    throw createFacebookConnectError(
      "Failed to connect the selected Facebook Page.",
      "facebook_page_update_failed"
    );
  }

  if (input.pendingSessionId) {
    await deleteSocialOauthPendingSession(input.pendingSessionId);
  }

  return updateData;
}

export async function resolveFacebookPageConnection(input: {
  databaseClient: FacebookDatabaseClient;
  restaurantId: string;
  createdBy: string | null;
  longLivedUserToken: string;
  facebookOauthUserId: string | null;
  callbackTarget: string;
  pages: FacebookManagedPage[];
  pendingSessionId?: string | null;
}) {
  const pagesState = classifyFacebookManagedPages(input.pages);

  if (pagesState === "multiple") {
    const candidatePages = toPendingCandidatePages(input.pages);
    const pendingSession = input.pendingSessionId
      ? await updateSocialOauthPendingSession({
          id: input.pendingSessionId,
          provider: "facebook",
          longLivedUserToken: input.longLivedUserToken,
          facebookOauthUserId: input.facebookOauthUserId,
          candidatePages,
        })
      : await createSocialOauthPendingSession({
          provider: "facebook",
          restaurantId: input.restaurantId,
          createdBy: input.createdBy,
          longLivedUserToken: input.longLivedUserToken,
          facebookOauthUserId: input.facebookOauthUserId,
          candidatePages,
          callbackTarget: input.callbackTarget,
        });

    return {
      status: "select_page" as const,
      pendingSessionId: pendingSession.id,
    };
  }

  await finalizeFacebookPageConnection({
    databaseClient: input.databaseClient,
    restaurantId: input.restaurantId,
    page: input.pages[0],
    facebookOauthUserId: input.facebookOauthUserId,
    pendingSessionId: input.pendingSessionId ?? null,
  });

  return {
    status: "connected" as const,
  };
}
