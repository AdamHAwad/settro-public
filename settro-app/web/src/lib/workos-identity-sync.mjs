import {
  deleteLegacySupabaseAuthUser,
  syncWorkOSAppUserProjection,
} from "./auth/workos-app-user-sync.mjs";

const WORKOS_IDENTITY_SYNC_KEY = "primary";
const DEFAULT_LEASE_DURATION_MS = 5 * 60 * 1000;
const DEFAULT_EVENT_PAGE_SIZE = 100;
const DEFAULT_MAX_EVENTS_PER_RUN = 500;

export const WORKOS_IDENTITY_EVENTS = [
  "user.created",
  "user.updated",
  "user.deleted",
  "organization_membership.created",
  "organization_membership.updated",
  "organization_membership.deleted",
  "organization.deleted",
];

function normalizeSyncStateRow(row) {
  if (!row) {
    return null;
  }

  return {
    syncKey: row.sync_key ?? row.syncKey ?? WORKOS_IDENTITY_SYNC_KEY,
    afterCursor: row.after_cursor ?? row.afterCursor ?? null,
    rangeStart: row.range_start ?? row.rangeStart ?? null,
    leaseToken: row.lease_token ?? row.leaseToken ?? null,
    leaseExpiresAt: row.lease_expires_at ?? row.leaseExpiresAt ?? null,
    lastSuccessAt: row.last_success_at ?? row.lastSuccessAt ?? null,
    lastErrorAt: row.last_error_at ?? row.lastErrorAt ?? null,
    lastErrorEventId: row.last_error_event_id ?? row.lastErrorEventId ?? null,
    lastErrorMessage: row.last_error_message ?? row.lastErrorMessage ?? null,
  };
}

function normalizeRestaurantRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name ?? null,
    workosOrganizationId:
      row.workos_organization_id ?? row.workosOrganizationId ?? null,
  };
}

function normalizeAppUserRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email ?? null,
    workosUserId: row.workos_user_id ?? row.workosUserId ?? null,
    legacySupabaseUserId:
      row.legacy_supabase_user_id ?? row.legacySupabaseUserId ?? null,
  };
}

function normalizeMembershipRow(row) {
  const appUsers = Array.isArray(row?.app_users)
    ? row.app_users[0] ?? null
    : row?.app_users ?? null;

  return {
    userId: row.user_id ?? row.userId,
    role: row.role,
    email: appUsers?.email ?? row.email ?? null,
    workosUserId:
      appUsers?.workos_user_id ??
      appUsers?.workosUserId ??
      row.workosUserId ??
      null,
  };
}

function extractListRows(response) {
  if (Array.isArray(response?.data)) {
    return response.data;
  }

  if (Array.isArray(response)) {
    return response;
  }

  return [];
}

async function listAllWorkOSUsers(workos) {
  const pagination = await workos.userManagement.listUsers({
    limit: DEFAULT_EVENT_PAGE_SIZE,
  });
  return pagination.autoPagination();
}

async function listOrganizationMemberships(workos, organizationId) {
  const pagination = await workos.userManagement.listOrganizationMemberships({
    organizationId,
    limit: DEFAULT_EVENT_PAGE_SIZE,
  });

  return pagination.autoPagination();
}

function getMembershipRoleSlug(membership) {
  return (
    membership?.role?.slug ??
    membership?.roles?.[0]?.slug ??
    null
  );
}

function getOrganizationIdFromEventData(data) {
  return data?.organizationId ?? data?.id ?? null;
}

function nowIso(now) {
  return typeof now === "function" ? now() : new Date().toISOString();
}

function buildDesiredActiveMemberships({ memberships, workosUsersById, localUsersByWorkOSId }) {
  const desiredMemberships = [];

  for (const membership of memberships) {
    const workosUserId = membership.userId;
    const workosUser = workosUsersById.get(workosUserId) ?? null;
    const localUser = localUsersByWorkOSId.get(workosUserId) ?? null;

    if (membership.status !== "active" || !workosUserId) {
      continue;
    }

    desiredMemberships.push({
      userId: localUser?.id ?? workosUser?.externalId ?? null,
      workosUserId,
      email: workosUser?.email ?? localUser?.email ?? null,
      role: mapWorkOSMembershipRole(getMembershipRoleSlug(membership)),
    });
  }

  return desiredMemberships;
}

function diffRestaurantMemberships({ restaurant, currentMemberships, desiredMemberships }) {
  const currentByWorkOSUserId = new Map(
    currentMemberships
      .filter((membership) => membership.workosUserId)
      .map((membership) => [membership.workosUserId, membership])
  );
  const desiredByWorkOSUserId = new Map(
    desiredMemberships
      .filter((membership) => membership.workosUserId)
      .map((membership) => [membership.workosUserId, membership])
  );
  const membershipDiffs = [];

  for (const desiredMembership of desiredMemberships) {
    const currentMembership = currentByWorkOSUserId.get(desiredMembership.workosUserId);

    if (!currentMembership) {
      membershipDiffs.push({
        type: "add",
        restaurantId: restaurant.id,
        organizationId: restaurant.workosOrganizationId,
        workosUserId: desiredMembership.workosUserId,
        role: desiredMembership.role,
      });
      continue;
    }

    if (currentMembership.role !== desiredMembership.role) {
      membershipDiffs.push({
        type: "update",
        restaurantId: restaurant.id,
        organizationId: restaurant.workosOrganizationId,
        workosUserId: desiredMembership.workosUserId,
        role: desiredMembership.role,
        previousRole: currentMembership.role,
      });
    }
  }

  for (const currentMembership of currentMemberships) {
    if (!desiredByWorkOSUserId.has(currentMembership.workosUserId)) {
      membershipDiffs.push({
        type: "remove",
        restaurantId: restaurant.id,
        organizationId: restaurant.workosOrganizationId,
        workosUserId: currentMembership.workosUserId,
        role: currentMembership.role,
      });
    }
  }

  return membershipDiffs;
}

async function ensureMembershipUser({
  repository,
  supabase,
  workos,
  workosUserId,
  syncWorkOSUserProjection,
}) {
  let appUser = await repository.findAppUserByWorkOSUserId(workosUserId);

  if (appUser) {
    return appUser;
  }

  const workosUser = await workos.userManagement.getUser(workosUserId);
  const projection = await syncWorkOSUserProjection({
    supabase,
    workos,
    user: workosUser,
  });

  appUser = await repository.findAppUserByWorkOSUserId(workosUserId);

  if (appUser) {
    return appUser;
  }

  return normalizeAppUserRow({
    id: projection.appUserId,
    workos_user_id: workosUserId,
    email: workosUser.email ?? null,
    legacy_supabase_user_id: projection.legacySupabaseUserId ?? null,
  });
}

async function reportOwnerlessRestaurant({
  repository,
  restaurant,
  eventId,
  reportIncident,
}) {
  const ownerCount = await repository.countRestaurantOwners(restaurant.id);

  if (ownerCount > 0) {
    return;
  }

  reportIncident({
    type: "ownerless_restaurant",
    restaurantId: restaurant.id,
    organizationId: restaurant.workosOrganizationId,
    eventId,
  });
}

async function processIdentityEvent({
  event,
  repository,
  supabase,
  workos,
  syncWorkOSUserProjection,
  deleteLegacyAuthUser,
  reportIncident,
}) {
  if (event.event === "user.created" || event.event === "user.updated") {
    const workosUserId = event.data?.id ?? null;

    if (!workosUserId) {
      throw new Error(`WorkOS user event ${event.id} is missing data.id`);
    }

    const workosUser = await workos.userManagement.getUser(workosUserId);
    await syncWorkOSUserProjection({
      supabase,
      workos,
      user: workosUser,
    });
    return;
  }

  if (event.event === "user.deleted") {
    const workosUserId = event.data?.id ?? null;

    if (!workosUserId) {
      throw new Error(`WorkOS user.deleted event ${event.id} is missing data.id`);
    }

    const appUser = await repository.findAppUserByWorkOSUserId(workosUserId);

    if (!appUser) {
      return;
    }

    await deleteLegacyAuthUser({
      supabase,
      appUser,
    });
    await repository.deleteAppUserById(appUser.id);
    return;
  }

  if (
    event.event === "organization_membership.created" ||
    event.event === "organization_membership.updated"
  ) {
    const organizationId = event.data?.organizationId ?? null;
    const workosUserId = event.data?.userId ?? null;

    if (!organizationId || !workosUserId) {
      throw new Error(
        `WorkOS membership event ${event.id} is missing organizationId or userId`
      );
    }

    const restaurant = await repository.findRestaurantByOrganizationId(organizationId);

    if (!restaurant) {
      return;
    }

    const appUser = await ensureMembershipUser({
      repository,
      supabase,
      workos,
      workosUserId,
      syncWorkOSUserProjection,
    });

    if (event.data.status !== "active") {
      await repository.deleteUserRestaurant({
        userId: appUser.id,
        restaurantId: restaurant.id,
      });
      await reportOwnerlessRestaurant({
        repository,
        restaurant,
        eventId: event.id,
        reportIncident,
      });
      return;
    }

    await repository.upsertUserRestaurant({
      userId: appUser.id,
      restaurantId: restaurant.id,
      role: mapWorkOSMembershipRole(getMembershipRoleSlug(event.data)),
    });
    return;
  }

  if (event.event === "organization_membership.deleted") {
    const organizationId = event.data?.organizationId ?? null;
    const workosUserId = event.data?.userId ?? null;

    if (!organizationId || !workosUserId) {
      throw new Error(
        `WorkOS membership deletion event ${event.id} is missing organizationId or userId`
      );
    }

    const restaurant = await repository.findRestaurantByOrganizationId(organizationId);

    if (!restaurant) {
      return;
    }

    const appUser = await repository.findAppUserByWorkOSUserId(workosUserId);

    if (!appUser) {
      return;
    }

    await repository.deleteUserRestaurant({
      userId: appUser.id,
      restaurantId: restaurant.id,
    });
    await reportOwnerlessRestaurant({
      repository,
      restaurant,
      eventId: event.id,
      reportIncident,
    });
    return;
  }

  if (event.event === "organization.deleted") {
    const organizationId = getOrganizationIdFromEventData(event.data);

    if (!organizationId) {
      throw new Error(`WorkOS organization.deleted event ${event.id} is missing an organization id`);
    }

    const restaurant = await repository.findRestaurantByOrganizationId(organizationId);

    if (!restaurant) {
      return;
    }

    reportIncident({
      type: "deleted_workos_organization",
      restaurantId: restaurant.id,
      organizationId,
      eventId: event.id,
    });
    return;
  }

  throw new Error(`Unsupported WorkOS identity event: ${event.event}`);
}

export function mapWorkOSMembershipRole(roleSlug) {
  return roleSlug === "owner" ? "owner" : "staff";
}

export async function handleWorkOSIdentitySyncCronRequest({
  authorizationHeader,
  cronSecret,
  runSync,
}) {
  if (cronSecret && authorizationHeader !== `Bearer ${cronSecret}`) {
    return {
      status: 401,
      body: {
        error: "Unauthorized",
      },
    };
  }

  const result = await runSync();

  if (!result.acquired) {
    return {
      status: 204,
      body: null,
    };
  }

  return {
    status: 200,
    body: result,
  };
}

export async function runWorkOSIdentitySync({
  repository,
  supabase,
  workos,
  now = () => new Date().toISOString(),
  syncKey = WORKOS_IDENTITY_SYNC_KEY,
  leaseDurationMs = DEFAULT_LEASE_DURATION_MS,
  eventPageSize = DEFAULT_EVENT_PAGE_SIZE,
  maxEvents = DEFAULT_MAX_EVENTS_PER_RUN,
  syncWorkOSUserProjection = async ({ user }) =>
    syncWorkOSAppUserProjection({
      supabase,
      workos,
      user,
    }),
  deleteLegacyAuthUser = async ({ appUser }) =>
    deleteLegacySupabaseAuthUser({
      supabase,
      appUser,
    }),
  reportIncident = (_payload) => {},
}) {
  const leaseToken = crypto.randomUUID();
  const lease = await repository.acquireSyncLease({
    syncKey,
    leaseToken,
    now: nowIso(now),
    leaseDurationMs,
    rangeStart: nowIso(now),
  });

  if (!lease) {
    return {
      acquired: false,
      processedEvents: 0,
    };
  }

  let afterCursor = lease.afterCursor ?? null;
  const rangeStart = lease.rangeStart ?? nowIso(now);
  let processedEvents = 0;
  let currentEventId = null;

  try {
    while (processedEvents < maxEvents) {
      const remaining = Math.min(eventPageSize, maxEvents - processedEvents);
      const response = await workos.events.listEvents({
        events: WORKOS_IDENTITY_EVENTS,
        after: afterCursor ?? undefined,
        rangeStart: afterCursor ? undefined : rangeStart,
        limit: remaining,
      });
      const events = extractListRows(response);

      if (events.length === 0) {
        break;
      }

      for (const event of events) {
        currentEventId = event.id ?? null;
        await processIdentityEvent({
          event,
          repository,
          supabase,
          workos,
          syncWorkOSUserProjection,
          deleteLegacyAuthUser,
          reportIncident,
        });
        processedEvents += 1;
        afterCursor = event.id;
        await repository.markEventSuccess({
          syncKey,
          leaseToken,
          afterCursor,
          now: nowIso(now),
          leaseDurationMs,
        });

        if (processedEvents >= maxEvents) {
          break;
        }
      }
    }
  } catch (error) {
    await repository.recordSyncFailure({
      syncKey,
      leaseToken,
      now: nowIso(now),
      eventId: currentEventId,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }

  await repository.releaseSyncLease({
    syncKey,
    leaseToken,
    now: nowIso(now),
  });

  return {
    acquired: true,
    processedEvents,
    afterCursor,
  };
}

export async function reconcileWorkOSIdentity({
  repository,
  supabase,
  workos,
  apply = false,
  now = () => new Date().toISOString(),
  syncKey = WORKOS_IDENTITY_SYNC_KEY,
  syncWorkOSUserProjection = async ({ user }) =>
    syncWorkOSAppUserProjection({
      supabase,
      workos,
      user,
    }),
  deleteLegacyAuthUser = async ({ appUser }) =>
    deleteLegacySupabaseAuthUser({
      supabase,
      appUser,
    }),
  reportIncident = (_payload) => {},
}) {
  const [workosUsers, localUsers, restaurants] = await Promise.all([
    listAllWorkOSUsers(workos),
    repository.listWorkOSAppUsers(),
    repository.listRestaurantsWithOrganizations(),
  ]);

  const workosUsersById = new Map(workosUsers.map((user) => [user.id, user]));
  const localUsersByWorkOSId = new Map(
    localUsers
      .filter((user) => user.workosUserId)
      .map((user) => [user.workosUserId, user])
  );

  const missingLocalUsers = workosUsers.filter(
    (user) => !localUsersByWorkOSId.has(user.id)
  );
  const staleLocalUsers = localUsers.filter(
    (user) => user.workosUserId && !workosUsersById.has(user.workosUserId)
  );
  const membershipDiffs = [];
  const ownerlessRestaurants = [];

  for (const restaurant of restaurants) {
    const [memberships, currentMemberships] = await Promise.all([
      listOrganizationMemberships(workos, restaurant.workosOrganizationId),
      repository.listRestaurantMemberships(restaurant.id),
    ]);
    const desiredMemberships = buildDesiredActiveMemberships({
      memberships,
      workosUsersById,
      localUsersByWorkOSId,
    });

    membershipDiffs.push(
      ...diffRestaurantMemberships({
        restaurant,
        currentMemberships,
        desiredMemberships,
      })
    );

    if (!desiredMemberships.some((membership) => membership.role === "owner")) {
      ownerlessRestaurants.push({
        restaurantId: restaurant.id,
        organizationId: restaurant.workosOrganizationId,
      });
    }
  }

  if (!apply) {
    return {
      missingLocalUsers,
      staleLocalUsers,
      membershipDiffs,
      ownerlessRestaurants,
    };
  }

  for (const user of workosUsers) {
    await syncWorkOSUserProjection({
      supabase,
      workos,
      user,
    });
  }

  const appliedLocalUsers = await repository.listWorkOSAppUsers();
  const appliedLocalUsersByWorkOSId = new Map(
    appliedLocalUsers
      .filter((user) => user.workosUserId)
      .map((user) => [user.workosUserId, user])
  );

  for (const restaurant of restaurants) {
    const [memberships, currentMemberships] = await Promise.all([
      listOrganizationMemberships(workos, restaurant.workosOrganizationId),
      repository.listRestaurantMemberships(restaurant.id),
    ]);
    const desiredMemberships = buildDesiredActiveMemberships({
      memberships,
      workosUsersById,
      localUsersByWorkOSId: appliedLocalUsersByWorkOSId,
    });
    const desiredByWorkOSUserId = new Map(
      desiredMemberships
        .filter((membership) => membership.workosUserId)
        .map((membership) => [membership.workosUserId, membership])
    );

    for (const currentMembership of currentMemberships) {
      if (!desiredByWorkOSUserId.has(currentMembership.workosUserId)) {
        await repository.deleteUserRestaurant({
          userId: currentMembership.userId,
          restaurantId: restaurant.id,
        });
      }
    }

    for (const desiredMembership of desiredMemberships) {
      if (!desiredMembership.userId) {
        throw new Error(
          `Missing app user id for WorkOS user ${desiredMembership.workosUserId}`
        );
      }

      await repository.upsertUserRestaurant({
        userId: desiredMembership.userId,
        restaurantId: restaurant.id,
        role: desiredMembership.role,
      });
    }

    if (!desiredMemberships.some((membership) => membership.role === "owner")) {
      reportIncident({
        type: "ownerless_restaurant",
        restaurantId: restaurant.id,
        organizationId: restaurant.workosOrganizationId,
        eventId: null,
      });
    }
  }

  let deletedAppUsers = 0;

  for (const staleLocalUser of staleLocalUsers) {
    await deleteLegacyAuthUser({
      supabase,
      appUser: staleLocalUser,
    });
    await repository.deleteAppUserById(staleLocalUser.id);
    deletedAppUsers += 1;
  }

  const seededRangeStart = nowIso(now);
  await repository.seedSyncState({
    syncKey,
    rangeStart: seededRangeStart,
  });

  return {
    missingLocalUsers,
    staleLocalUsers,
    membershipDiffs,
    ownerlessRestaurants,
    applied: {
      deletedAppUsers,
      seededRangeStart,
    },
  };
}

export function createSupabaseWorkOSIdentitySyncRepository(supabase) {
  async function expectSingleRow(query) {
    const { data, error } = await query;

    if (error) {
      throw error;
    }

    return data ?? null;
  }

  async function updateSingletonRow({
    values,
    syncKey,
    leaseToken,
    requireLease = true,
    failOnMissing = true,
  }) {
    let query = supabase
      .from("workos_identity_sync_state")
      .update(values)
      .eq("sync_key", syncKey);

    if (requireLease) {
      query = query.eq("lease_token", leaseToken);
    }

    const row = await expectSingleRow(query.select("*").maybeSingle());

    if (!row && requireLease && failOnMissing) {
      throw new Error("Lost WorkOS identity sync lease");
    }

    return normalizeSyncStateRow(row);
  }

  return {
    async acquireSyncLease({ syncKey, leaseToken, now, leaseDurationMs, rangeStart }) {
      const leaseExpiresAt = new Date(
        new Date(now).getTime() + leaseDurationMs
      ).toISOString();
      const { data, error } = await supabase.rpc(
        "acquire_workos_identity_sync_lease",
        {
          p_sync_key: syncKey,
          p_lease_token: leaseToken,
          p_now: now,
          p_lease_expires_at: leaseExpiresAt,
          p_range_start: rangeStart,
        }
      );

      if (error) {
        throw error;
      }

      const row = Array.isArray(data) ? data[0] ?? null : data ?? null;
      return normalizeSyncStateRow(row);
    },

    async markEventSuccess({ syncKey, leaseToken, afterCursor, now, leaseDurationMs }) {
      const leaseExpiresAt = new Date(
        new Date(now).getTime() + leaseDurationMs
      ).toISOString();

      return updateSingletonRow({
        syncKey,
        leaseToken,
        values: {
          after_cursor: afterCursor,
          last_success_at: now,
          last_error_at: null,
          last_error_event_id: null,
          last_error_message: null,
          lease_expires_at: leaseExpiresAt,
        },
      });
    },

    async releaseSyncLease({ syncKey, leaseToken, now }) {
      return updateSingletonRow({
        syncKey,
        leaseToken,
        values: {
          lease_token: null,
          lease_expires_at: null,
          last_success_at: now,
        },
      });
    },

    async recordSyncFailure({ syncKey, leaseToken, now, eventId, message }) {
      return updateSingletonRow({
        syncKey,
        leaseToken,
        values: {
          lease_token: null,
          lease_expires_at: null,
          last_error_at: now,
          last_error_event_id: eventId,
          last_error_message: message,
        },
        failOnMissing: false,
      });
    },

    async findRestaurantByOrganizationId(organizationId) {
      const row = await expectSingleRow(
        supabase
          .from("restaurants")
          .select("id, name, workos_organization_id")
          .eq("workos_organization_id", organizationId)
          .maybeSingle()
      );

      return normalizeRestaurantRow(row);
    },

    async findAppUserByWorkOSUserId(workosUserId) {
      const row = await expectSingleRow(
        supabase
          .from("app_users")
          .select("id, email, workos_user_id, legacy_supabase_user_id")
          .eq("workos_user_id", workosUserId)
          .maybeSingle()
      );

      return normalizeAppUserRow(row);
    },

    async upsertUserRestaurant({ userId, restaurantId, role }) {
      const { error } = await supabase.from("user_restaurants").upsert(
        {
          user_id: userId,
          restaurant_id: restaurantId,
          role,
        },
        {
          onConflict: "user_id,restaurant_id",
        }
      );

      if (error) {
        throw error;
      }
    },

    async deleteUserRestaurant({ userId, restaurantId }) {
      const { error } = await supabase
        .from("user_restaurants")
        .delete()
        .eq("user_id", userId)
        .eq("restaurant_id", restaurantId);

      if (error) {
        throw error;
      }
    },

    async countRestaurantOwners(restaurantId) {
      const { count, error } = await supabase
        .from("user_restaurants")
        .select("user_id", {
          count: "exact",
          head: true,
        })
        .eq("restaurant_id", restaurantId)
        .eq("role", "owner");

      if (error) {
        throw error;
      }

      return count ?? 0;
    },

    async deleteAppUserById(appUserId) {
      const { error } = await supabase
        .from("app_users")
        .delete()
        .eq("id", appUserId);

      if (error) {
        throw error;
      }
    },

    async listRestaurantsWithOrganizations() {
      const { data, error } = await supabase
        .from("restaurants")
        .select("id, name, workos_organization_id")
        .not("workos_organization_id", "is", null);

      if (error) {
        throw error;
      }

      return extractListRows(data).map(normalizeRestaurantRow);
    },

    async listRestaurantMemberships(restaurantId) {
      const { data, error } = await supabase
        .from("user_restaurants")
        .select("user_id, role, app_users(email, workos_user_id)")
        .eq("restaurant_id", restaurantId);

      if (error) {
        throw error;
      }

      return extractListRows(data).map(normalizeMembershipRow);
    },

    async listWorkOSAppUsers() {
      const { data, error } = await supabase
        .from("app_users")
        .select("id, email, workos_user_id, legacy_supabase_user_id")
        .not("workos_user_id", "is", null);

      if (error) {
        throw error;
      }

      return extractListRows(data).map(normalizeAppUserRow);
    },

    async seedSyncState({ syncKey, rangeStart }) {
      const row = await expectSingleRow(
        supabase
          .from("workos_identity_sync_state")
          .upsert(
            {
              sync_key: syncKey,
              after_cursor: null,
              range_start: rangeStart,
              lease_token: null,
              lease_expires_at: null,
              last_error_at: null,
              last_error_event_id: null,
              last_error_message: null,
            },
            {
              onConflict: "sync_key",
            }
          )
          .select("*")
          .maybeSingle()
      );

      return normalizeSyncStateRow(row);
    },
  };
}
