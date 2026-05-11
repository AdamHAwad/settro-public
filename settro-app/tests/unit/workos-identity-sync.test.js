import test from "node:test";
import assert from "node:assert/strict";

import {
  handleWorkOSIdentitySyncCronRequest,
  mapWorkOSMembershipRole,
  reconcileWorkOSIdentity,
  runWorkOSIdentitySync,
} from "../../web/src/lib/workos-identity-sync.mjs";
import {
  deleteLegacySupabaseAuthUser,
  resolveCanonicalAppUserId,
  syncWorkOSAppUserProjection,
} from "../../web/src/lib/auth/workos-app-user-sync.mjs";

function createFakeSupabaseForAppUsers({
  appUsers = [],
  authUsers = new Map(),
  deleteUserError = null,
} = {}) {
  const store = {
    appUsers: appUsers.map((row) => ({ ...row })),
    authUsers: new Map(authUsers),
  };

  function buildAppUsersSelect(filters = []) {
    return {
      eq(column, value) {
        return buildAppUsersSelect([...filters, { column, value }]);
      },
      async maybeSingle() {
        const match = store.appUsers.find((row) =>
          filters.every(({ column, value }) => row[column] === value)
        );

        return {
          data: match ? { ...match } : null,
          error: null,
        };
      },
    };
  }

  function buildAppUsersDelete(filters = []) {
    return {
      eq(column, value) {
        return buildAppUsersDelete([...filters, { column, value }]);
      },
      async then(resolve) {
        const before = store.appUsers.length;
        store.appUsers = store.appUsers.filter(
          (row) => !filters.every(({ column, value }) => row[column] === value)
        );
        return resolve({
          data: before === store.appUsers.length ? [] : [{}],
          error: null,
        });
      },
    };
  }

  return {
    auth: {
      admin: {
        async getUserById(userId) {
          if (!store.authUsers.has(userId)) {
            return {
              data: { user: null },
              error: {
                status: 404,
                code: "user_not_found",
                message: "User not found",
              },
            };
          }

          return {
            data: {
              user: {
                id: userId,
              },
            },
            error: null,
          };
        },
        async deleteUser(userId) {
          if (deleteUserError) {
            return { error: deleteUserError };
          }

          if (!store.authUsers.has(userId)) {
            return {
              data: { user: null },
              error: {
                status: 404,
                code: "user_not_found",
                message: "User not found",
              },
            };
          }

          store.authUsers.delete(userId);
          return { error: null };
        },
      },
    },
    from(table) {
      assert.equal(table, "app_users");
      return {
        select() {
          return buildAppUsersSelect();
        },
        async upsert(record) {
          const index = store.appUsers.findIndex((row) => row.id === record.id);
          if (index >= 0) {
            store.appUsers[index] = {
              ...store.appUsers[index],
              ...record,
            };
          } else {
            store.appUsers.push({ ...record });
          }

          return { error: null };
        },
        delete() {
          return buildAppUsersDelete();
        },
      };
    },
    __store: store,
  };
}

function createMemoryIdentityRepository({
  syncState = null,
  restaurants = [],
  appUsers = [],
  userRestaurants = [],
} = {}) {
  const state = {
    syncState: syncState
      ? { ...syncState }
      : {
          syncKey: "primary",
          afterCursor: null,
          rangeStart: "2026-04-07T00:00:00.000Z",
          leaseToken: null,
          leaseExpiresAt: null,
          lastSuccessAt: null,
          lastErrorAt: null,
          lastErrorEventId: null,
          lastErrorMessage: null,
        },
    restaurants: restaurants.map((row) => ({ ...row })),
    appUsers: appUsers.map((row) => ({ ...row })),
    userRestaurants: userRestaurants.map((row) => ({ ...row })),
    seededAt: null,
  };

  const repository = {
    async acquireSyncLease({ syncKey, leaseToken, now, leaseDurationMs, rangeStart }) {
      if (state.syncState.syncKey !== syncKey) {
        throw new Error("Unexpected sync key");
      }

      if (!state.syncState.rangeStart) {
        state.syncState.rangeStart = rangeStart;
      }

      const locked =
        state.syncState.leaseToken &&
        state.syncState.leaseExpiresAt &&
        new Date(state.syncState.leaseExpiresAt) > new Date(now);

      if (locked && state.syncState.leaseToken !== leaseToken) {
        return null;
      }

      state.syncState.leaseToken = leaseToken;
      state.syncState.leaseExpiresAt = new Date(
        new Date(now).getTime() + leaseDurationMs
      ).toISOString();
      return { ...state.syncState };
    },

    async markEventSuccess({ syncKey, leaseToken, afterCursor, now, leaseDurationMs }) {
      assert.equal(syncKey, state.syncState.syncKey);
      if (state.syncState.leaseToken !== leaseToken) {
        throw new Error("Lost sync lease");
      }

      state.syncState.afterCursor = afterCursor;
      state.syncState.lastSuccessAt = now;
      state.syncState.lastErrorAt = null;
      state.syncState.lastErrorEventId = null;
      state.syncState.lastErrorMessage = null;
      state.syncState.leaseExpiresAt = new Date(
        new Date(now).getTime() + leaseDurationMs
      ).toISOString();
      return { ...state.syncState };
    },

    async releaseSyncLease({ syncKey, leaseToken, now }) {
      assert.equal(syncKey, state.syncState.syncKey);
      if (state.syncState.leaseToken !== leaseToken) {
        throw new Error("Lost sync lease");
      }

      state.syncState.leaseToken = null;
      state.syncState.leaseExpiresAt = null;
      state.syncState.lastSuccessAt = now;
      return { ...state.syncState };
    },

    async recordSyncFailure({ syncKey, leaseToken, now, eventId, message }) {
      assert.equal(syncKey, state.syncState.syncKey);
      if (state.syncState.leaseToken !== leaseToken) {
        return null;
      }

      state.syncState.lastErrorAt = now;
      state.syncState.lastErrorEventId = eventId;
      state.syncState.lastErrorMessage = message;
      state.syncState.leaseToken = null;
      state.syncState.leaseExpiresAt = null;
      return { ...state.syncState };
    },

    async findRestaurantByOrganizationId(organizationId) {
      return (
        state.restaurants.find(
          (restaurant) => restaurant.workosOrganizationId === organizationId
        ) || null
      );
    },

    async findAppUserByWorkOSUserId(workosUserId) {
      return (
        state.appUsers.find((user) => user.workosUserId === workosUserId) || null
      );
    },

    async upsertUserRestaurant({ userId, restaurantId, role }) {
      const existing = state.userRestaurants.find(
        (row) => row.userId === userId && row.restaurantId === restaurantId
      );

      if (existing) {
        existing.role = role;
        return;
      }

      state.userRestaurants.push({ userId, restaurantId, role });
    },

    async deleteUserRestaurant({ userId, restaurantId }) {
      state.userRestaurants = state.userRestaurants.filter(
        (row) => !(row.userId === userId && row.restaurantId === restaurantId)
      );
    },

    async countRestaurantOwners(restaurantId) {
      return state.userRestaurants.filter(
        (row) => row.restaurantId === restaurantId && row.role === "owner"
      ).length;
    },

    async deleteAppUserById(appUserId) {
      state.appUsers = state.appUsers.filter((row) => row.id !== appUserId);
      state.userRestaurants = state.userRestaurants.filter(
        (row) => row.userId !== appUserId
      );
    },

    async listRestaurantsWithOrganizations() {
      return state.restaurants.filter((restaurant) => restaurant.workosOrganizationId);
    },

    async listRestaurantMemberships(restaurantId) {
      return state.userRestaurants
        .filter((row) => row.restaurantId === restaurantId)
        .map((row) => {
          const user = state.appUsers.find((entry) => entry.id === row.userId) || null;
          return {
            userId: row.userId,
            role: row.role,
            email: user?.email ?? null,
            workosUserId: user?.workosUserId ?? null,
          };
        });
    },

    async listWorkOSAppUsers() {
      return state.appUsers
        .filter((row) => row.workosUserId)
        .map((row) => ({ ...row }));
    },

    async seedSyncState({ syncKey, rangeStart }) {
      assert.equal(syncKey, state.syncState.syncKey);
      state.syncState.afterCursor = null;
      state.syncState.rangeStart = rangeStart;
      state.syncState.leaseToken = null;
      state.syncState.leaseExpiresAt = null;
      state.syncState.lastErrorAt = null;
      state.syncState.lastErrorEventId = null;
      state.syncState.lastErrorMessage = null;
      state.seededAt = rangeStart;
      return { ...state.syncState };
    },

    __state: state,
  };

  return repository;
}

function createFakeWorkOS({ users = [], membershipsByOrganization = {}, events = [] } = {}) {
  const userMap = new Map(users.map((user) => [user.id, { ...user }]));
  const updateCalls = [];

  return {
    userManagement: {
      async getUser(userId) {
        const user = userMap.get(userId);
        if (!user) {
          throw new Error(`Unknown WorkOS user ${userId}`);
        }
        return { ...user };
      },
      async listUsers() {
        const rows = Array.from(userMap.values()).map((user) => ({ ...user }));
        return {
          async autoPagination() {
            return rows;
          },
        };
      },
      async updateUser(payload) {
        updateCalls.push({ ...payload });
        const existing = userMap.get(payload.userId);
        if (!existing) {
          throw new Error(`Unknown WorkOS user ${payload.userId}`);
        }
        existing.externalId = payload.externalId ?? existing.externalId;
        return { ...existing };
      },
      listOrganizationMemberships({ organizationId }) {
        const rows = (membershipsByOrganization[organizationId] || []).map((membership) => ({
          ...membership,
        }));
        return {
          async autoPagination() {
            return rows;
          },
        };
      },
    },
    events: {
      async listEvents({ after, rangeStart, limit }) {
        const filtered = events.filter((event) => {
          if (after) {
            return event.sequence > Number(after);
          }
          return event.createdAt >= rangeStart;
        });

        const page = filtered
          .sort((left, right) => left.sequence - right.sequence)
          .slice(0, limit);

        return {
          data: page.map(({ sequence, ...event }) => ({ ...event })),
        };
      },
    },
    __userMap: userMap,
    __updateCalls: updateCalls,
  };
}

test("resolveCanonicalAppUserId prefers existing app users and repairs invalid external IDs", () => {
  const existing = resolveCanonicalAppUserId({
    existingAppUserId: "6db674a0-c5eb-4df7-9eb1-f35e47215147",
    externalId: "not-a-uuid",
    generateId: () => "generated-id-should-not-win",
  });

  assert.deepEqual(existing, {
    appUserId: "6db674a0-c5eb-4df7-9eb1-f35e47215147",
    repairedExternalId: true,
  });

  const generated = resolveCanonicalAppUserId({
    existingAppUserId: null,
    externalId: "still-not-a-uuid",
    generateId: () => "f50cb32d-a85a-475a-aa2e-b7ca28a90cdc",
  });

  assert.deepEqual(generated, {
    appUserId: "f50cb32d-a85a-475a-aa2e-b7ca28a90cdc",
    repairedExternalId: true,
  });
});

test("syncWorkOSAppUserProjection repairs invalid WorkOS external IDs and upserts app_users", async () => {
  const supabase = createFakeSupabaseForAppUsers();
  const workos = createFakeWorkOS({
    users: [
      {
        id: "user_123",
        externalId: "not-a-uuid",
        email: "owner@example.com",
        emailVerified: true,
        firstName: "Ada",
        lastName: "Lovelace",
        profilePictureUrl: null,
      },
    ],
  });

  const projection = await syncWorkOSAppUserProjection({
    supabase,
    workos,
    user: {
      id: "user_123",
      externalId: "not-a-uuid",
      email: "owner@example.com",
      emailVerified: true,
      firstName: "Ada",
      lastName: "Lovelace",
      profilePictureUrl: null,
    },
  });

  assert.equal(projection.appUserId.length, 36);
  assert.equal(workos.__updateCalls.length, 1);
  assert.equal(workos.__updateCalls[0].userId, "user_123");
  assert.equal(workos.__updateCalls[0].externalId, projection.appUserId);
  assert.equal(supabase.__store.appUsers.length, 1);
  assert.equal(supabase.__store.appUsers[0].workos_user_id, "user_123");
  assert.equal(supabase.__store.appUsers[0].id, projection.appUserId);
});

test("syncWorkOSAppUserProjection is idempotent for existing users", async () => {
  const supabase = createFakeSupabaseForAppUsers({
    appUsers: [
      {
        id: "e173ed70-27e4-44d3-8632-9415a1f4f18c",
        workos_user_id: "user_abc",
        legacy_supabase_user_id: null,
        email: "owner@example.com",
      },
    ],
  });
  const workos = createFakeWorkOS({
    users: [
      {
        id: "user_abc",
        externalId: null,
        email: "owner@example.com",
        emailVerified: true,
        firstName: "Example",
        lastName: "Owner",
        profilePictureUrl: null,
      },
    ],
  });

  const first = await syncWorkOSAppUserProjection({
    supabase,
    workos,
    user: {
      id: "user_abc",
      externalId: null,
      email: "owner@example.com",
      emailVerified: true,
      firstName: "Example",
      lastName: "Owner",
      profilePictureUrl: null,
    },
  });

  const second = await syncWorkOSAppUserProjection({
    supabase,
    workos,
    user: {
      id: "user_abc",
      externalId: first.appUserId,
      email: "owner@example.com",
      emailVerified: true,
      firstName: "Example",
      lastName: "Owner",
      profilePictureUrl: null,
    },
  });

  assert.equal(first.appUserId, "e173ed70-27e4-44d3-8632-9415a1f4f18c");
  assert.equal(second.appUserId, first.appUserId);
  assert.equal(workos.__updateCalls.length, 1);
  assert.equal(supabase.__store.appUsers.length, 1);
});

test("deleteLegacySupabaseAuthUser deletes linked legacy auth users and treats missing users as success", async () => {
  const linkedSupabase = createFakeSupabaseForAppUsers({
    authUsers: new Map([["legacy_1", { id: "legacy_1" }]]),
  });

  const deleted = await deleteLegacySupabaseAuthUser({
    supabase: linkedSupabase,
    appUser: {
      id: "app_user_1",
      legacySupabaseUserId: "legacy_1",
    },
  });

  assert.deepEqual(deleted, {
    deleted: true,
    missing: false,
  });
  assert.equal(linkedSupabase.__store.authUsers.has("legacy_1"), false);

  const missingSupabase = createFakeSupabaseForAppUsers();
  const missing = await deleteLegacySupabaseAuthUser({
    supabase: missingSupabase,
    appUser: {
      id: "app_user_2",
      legacySupabaseUserId: "legacy_missing",
    },
  });

  assert.deepEqual(missing, {
    deleted: false,
    missing: true,
  });
});

test("deleteLegacySupabaseAuthUser fails loudly on non-missing Supabase auth errors", async () => {
  const supabase = createFakeSupabaseForAppUsers({
    deleteUserError: {
      status: 500,
      code: "unexpected_error",
      message: "delete exploded",
    },
  });

  await assert.rejects(
    () =>
      deleteLegacySupabaseAuthUser({
        supabase,
        appUser: {
          id: "app_user_3",
          legacySupabaseUserId: "legacy_3",
        },
      }),
    /delete exploded/
  );
});

test("handleWorkOSIdentitySyncCronRequest enforces CRON_SECRET and returns 204 for lease contention", async () => {
  const unauthorized = await handleWorkOSIdentitySyncCronRequest({
    authorizationHeader: null,
    cronSecret: "settro-cron-secret",
    runSync: async () => {
      throw new Error("should not run");
    },
  });

  assert.deepEqual(unauthorized, {
    status: 401,
    body: {
      error: "Unauthorized",
    },
  });

  const contention = await handleWorkOSIdentitySyncCronRequest({
    authorizationHeader: "Bearer settro-cron-secret",
    cronSecret: "settro-cron-secret",
    runSync: async () => ({
      acquired: false,
    }),
  });

  assert.deepEqual(contention, {
    status: 204,
    body: null,
  });
});

test("runWorkOSIdentitySync advances the cursor only after successful event processing and resumes after failure", async () => {
  const repository = createMemoryIdentityRepository({
    appUsers: [
      {
        id: "e173ed70-27e4-44d3-8632-9415a1f4f18c",
        email: "owner@example.com",
        workosUserId: "user_1",
        legacySupabaseUserId: "legacy_1",
      },
    ],
    userRestaurants: [
      {
        userId: "e173ed70-27e4-44d3-8632-9415a1f4f18c",
        restaurantId: "restaurant_1",
        role: "owner",
      },
    ],
  });
  const workos = createFakeWorkOS({
    users: [
      {
        id: "user_1",
        externalId: "e173ed70-27e4-44d3-8632-9415a1f4f18c",
        email: "owner@example.com",
        emailVerified: true,
        firstName: "Example",
        lastName: "Owner",
        profilePictureUrl: null,
      },
    ],
    events: [
      {
        sequence: 1,
        id: "1",
        event: "user.updated",
        createdAt: "2026-04-07T01:00:00.000Z",
        data: {
          id: "user_1",
          email: "owner@example.com",
        },
      },
      {
        sequence: 2,
        id: "2",
        event: "user.deleted",
        createdAt: "2026-04-07T01:01:00.000Z",
        data: {
          id: "user_1",
        },
      },
    ],
  });

  let shouldFailDelete = true;
  const deletedLegacyIds = [];

  await assert.rejects(
    () =>
      runWorkOSIdentitySync({
        repository,
        supabase: {},
        workos,
        now: () => "2026-04-07T02:00:00.000Z",
        syncWorkOSUserProjection: async ({ user }) => {
          const existing = await repository.findAppUserByWorkOSUserId(user.id);
          if (!existing) {
            repository.__state.appUsers.push({
              id: "generated-app-user",
              email: user.email ?? null,
              workosUserId: user.id,
              legacySupabaseUserId: null,
            });
          }
          return {
            appUserId: existing?.id ?? "generated-app-user",
          };
        },
        deleteLegacyAuthUser: async ({ appUser }) => {
          if (shouldFailDelete) {
            throw new Error(`delete failed for ${appUser.id}`);
          }
          deletedLegacyIds.push(appUser.legacySupabaseUserId);
          return { deleted: true, missing: false };
        },
      }),
    /delete failed/
  );

  assert.equal(repository.__state.syncState.afterCursor, "1");
  assert.equal(repository.__state.syncState.lastErrorEventId, "2");
  assert.equal(repository.__state.appUsers.length, 1);

  shouldFailDelete = false;

  const resumed = await runWorkOSIdentitySync({
    repository,
    supabase: {},
    workos,
    now: () => "2026-04-07T02:05:00.000Z",
    syncWorkOSUserProjection: async ({ user }) => ({
      appUserId: (await repository.findAppUserByWorkOSUserId(user.id))?.id ?? "missing",
    }),
    deleteLegacyAuthUser: async ({ appUser }) => {
      deletedLegacyIds.push(appUser.legacySupabaseUserId);
      return { deleted: true, missing: false };
    },
  });

  assert.equal(resumed.processedEvents, 1);
  assert.equal(repository.__state.syncState.afterCursor, "2");
  assert.deepEqual(deletedLegacyIds, ["legacy_1"]);
  assert.equal(repository.__state.appUsers.length, 0);
  assert.equal(repository.__state.userRestaurants.length, 0);
});

test("runWorkOSIdentitySync maps active memberships and removes inactive memberships", async () => {
  const repository = createMemoryIdentityRepository({
    restaurants: [
      {
        id: "restaurant_1",
        name: "Harbor Hearth",
        workosOrganizationId: "org_1",
      },
    ],
    appUsers: [
      {
        id: "owner-app-user",
        email: "owner@example.com",
        workosUserId: "user_owner",
        legacySupabaseUserId: null,
      },
      {
        id: "staff-app-user",
        email: "staff@example.com",
        workosUserId: "user_staff",
        legacySupabaseUserId: null,
      },
    ],
    userRestaurants: [
      {
        userId: "staff-app-user",
        restaurantId: "restaurant_1",
        role: "staff",
      },
    ],
  });
  const workos = createFakeWorkOS({
    events: [
      {
        sequence: 1,
        id: "1",
        event: "organization_membership.updated",
        createdAt: "2026-04-07T01:00:00.000Z",
        data: {
          id: "membership_owner",
          organizationId: "org_1",
          userId: "user_owner",
          status: "active",
          role: { slug: "owner" },
          roles: [{ slug: "owner" }],
        },
      },
      {
        sequence: 2,
        id: "2",
        event: "organization_membership.updated",
        createdAt: "2026-04-07T01:01:00.000Z",
        data: {
          id: "membership_staff",
          organizationId: "org_1",
          userId: "user_staff",
          status: "inactive",
          role: { slug: "member" },
          roles: [{ slug: "member" }],
        },
      },
    ],
  });

  const result = await runWorkOSIdentitySync({
    repository,
    supabase: {},
    workos,
    now: () => "2026-04-07T03:00:00.000Z",
    syncWorkOSUserProjection: async ({ user }) => ({
      appUserId: (await repository.findAppUserByWorkOSUserId(user.id))?.id ?? null,
    }),
    deleteLegacyAuthUser: async () => ({ deleted: false, missing: true }),
  });

  assert.equal(result.processedEvents, 2);
  assert.deepEqual(repository.__state.userRestaurants, [
    {
      userId: "owner-app-user",
      restaurantId: "restaurant_1",
      role: "owner",
    },
  ]);
});

test("runWorkOSIdentitySync reports ownerless restaurants after membership deletion without deleting the restaurant", async () => {
  const repository = createMemoryIdentityRepository({
    restaurants: [
      {
        id: "restaurant_1",
        name: "Harbor Hearth",
        workosOrganizationId: "org_1",
      },
    ],
    appUsers: [
      {
        id: "owner-app-user",
        email: "owner@example.com",
        workosUserId: "user_owner",
        legacySupabaseUserId: null,
      },
    ],
    userRestaurants: [
      {
        userId: "owner-app-user",
        restaurantId: "restaurant_1",
        role: "owner",
      },
    ],
  });
  const incidents = [];
  const workos = createFakeWorkOS({
    events: [
      {
        sequence: 1,
        id: "1",
        event: "organization_membership.deleted",
        createdAt: "2026-04-07T01:00:00.000Z",
        data: {
          id: "membership_1",
          organizationId: "org_1",
          userId: "user_owner",
          status: "active",
          role: { slug: "owner" },
        },
      },
    ],
  });

  await runWorkOSIdentitySync({
    repository,
    supabase: {},
    workos,
    now: () => "2026-04-07T04:00:00.000Z",
    syncWorkOSUserProjection: async ({ user }) => ({
      appUserId: (await repository.findAppUserByWorkOSUserId(user.id))?.id ?? null,
    }),
    deleteLegacyAuthUser: async () => ({ deleted: false, missing: true }),
    reportIncident(payload) {
      incidents.push(payload);
    },
  });

  assert.equal(repository.__state.restaurants.length, 1);
  assert.equal(repository.__state.userRestaurants.length, 0);
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].type, "ownerless_restaurant");
  assert.equal(incidents[0].restaurantId, "restaurant_1");
  assert.equal(incidents[0].eventId, "1");
});

test("mapWorkOSMembershipRole collapses all non-owner WorkOS roles to staff", () => {
  assert.equal(mapWorkOSMembershipRole("owner"), "owner");
  assert.equal(mapWorkOSMembershipRole("member"), "staff");
  assert.equal(mapWorkOSMembershipRole("admin"), "staff");
  assert.equal(mapWorkOSMembershipRole(null), "staff");
});

test("reconcileWorkOSIdentity reports diffs in dry-run mode and applies them in apply mode", async () => {
  const repository = createMemoryIdentityRepository({
    syncState: {
      syncKey: "primary",
      afterCursor: "old_cursor",
      rangeStart: "2026-04-01T00:00:00.000Z",
      leaseToken: null,
      leaseExpiresAt: null,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastErrorEventId: null,
      lastErrorMessage: null,
    },
    restaurants: [
      {
        id: "restaurant_1",
        name: "Harbor Hearth",
        workosOrganizationId: "org_1",
      },
      {
        id: "restaurant_2",
        name: "Night Market",
        workosOrganizationId: "org_2",
      },
    ],
    appUsers: [
      {
        id: "owner-app-user",
        email: "owner@example.com",
        workosUserId: "user_owner",
        legacySupabaseUserId: null,
      },
      {
        id: "stale-app-user",
        email: "stale@example.com",
        workosUserId: "user_stale",
        legacySupabaseUserId: "legacy_stale",
      },
    ],
    userRestaurants: [
      {
        userId: "stale-app-user",
        restaurantId: "restaurant_2",
        role: "owner",
      },
    ],
  });
  const workos = createFakeWorkOS({
    users: [
      {
        id: "user_owner",
        externalId: "owner-app-user",
        email: "owner@example.com",
        emailVerified: true,
        firstName: "Ada",
        lastName: "Owner",
        profilePictureUrl: null,
      },
      {
        id: "user_new",
        externalId: "new-app-user",
        email: "new@example.com",
        emailVerified: true,
        firstName: "New",
        lastName: "Member",
        profilePictureUrl: null,
      },
    ],
    membershipsByOrganization: {
      org_1: [
        {
          id: "membership_1",
          organizationId: "org_1",
          userId: "user_owner",
          status: "active",
          role: { slug: "owner" },
          roles: [{ slug: "owner" }],
        },
        {
          id: "membership_2",
          organizationId: "org_1",
          userId: "user_new",
          status: "active",
          role: { slug: "member" },
          roles: [{ slug: "member" }],
        },
      ],
      org_2: [],
    },
  });

  const dryRun = await reconcileWorkOSIdentity({
    repository,
    supabase: {},
    workos,
    apply: false,
    now: () => "2026-04-07T05:00:00.000Z",
  });

  assert.equal(dryRun.missingLocalUsers.length, 1);
  assert.equal(dryRun.staleLocalUsers.length, 1);
  assert.equal(dryRun.membershipDiffs.length, 3);
  assert.equal(dryRun.ownerlessRestaurants.length, 1);
  assert.equal(repository.__state.appUsers.length, 2);

  const legacyDeletes = [];
  const apply = await reconcileWorkOSIdentity({
    repository,
    supabase: {},
    workos,
    apply: true,
    now: () => "2026-04-07T05:15:00.000Z",
    syncWorkOSUserProjection: async ({ user }) => {
      const existing = await repository.findAppUserByWorkOSUserId(user.id);
      if (existing) {
        return {
          appUserId: existing.id,
          legacySupabaseUserId: existing.legacySupabaseUserId ?? null,
        };
      }

      repository.__state.appUsers.push({
        id: user.externalId,
        email: user.email,
        workosUserId: user.id,
        legacySupabaseUserId: null,
      });
      return {
        appUserId: user.externalId,
        legacySupabaseUserId: null,
      };
    },
    deleteLegacyAuthUser: async ({ appUser }) => {
      legacyDeletes.push(appUser.legacySupabaseUserId);
      return { deleted: true, missing: false };
    },
  });

  assert.equal(apply.applied.deletedAppUsers, 1);
  assert.equal(apply.applied.seededRangeStart, "2026-04-07T05:15:00.000Z");
  assert.deepEqual(legacyDeletes, ["legacy_stale"]);
  assert.deepEqual(
    repository.__state.appUsers.map((row) => row.workosUserId).sort(),
    ["user_new", "user_owner"]
  );
  assert.deepEqual(repository.__state.userRestaurants, [
    {
      userId: "owner-app-user",
      restaurantId: "restaurant_1",
      role: "owner",
    },
    {
      userId: "new-app-user",
      restaurantId: "restaurant_1",
      role: "staff",
    },
  ]);
  assert.equal(repository.__state.syncState.afterCursor, null);
  assert.equal(
    repository.__state.syncState.rangeStart,
    "2026-04-07T05:15:00.000Z"
  );
});
