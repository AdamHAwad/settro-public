import "dotenv/config";
import fs from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { createWorkOS } from "@workos-inc/node";

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const supabase = createClient(
  required("NEXT_PUBLIC_SUPABASE_URL"),
  required("SUPABASE_SERVICE_ROLE_KEY"),
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

const workosApiKey = required("WORKOS_API_KEY");
const workos = createWorkOS({
  apiKey: workosApiKey,
  clientId: required("WORKOS_CLIENT_ID"),
});

async function workosRequest(path, init = {}) {
  const response = await fetch(`https://api.workos.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${workosApiKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (response.ok) {
    return response.status === 204 ? null : response.json();
  }

  if (response.status === 404) {
    return null;
  }

  const errorText = await response.text();
  throw new Error(`WorkOS API ${response.status}: ${errorText}`);
}

async function fetchUsers() {
  if (process.env.SUPABASE_AUTH_EXPORT_FILE) {
    const raw = await fs.readFile(process.env.SUPABASE_AUTH_EXPORT_FILE, "utf8");
    return JSON.parse(raw);
  }

  const users = [];
  let page = 1;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 200,
    });

    if (error) {
      throw error;
    }

    const pageUsers = (data?.users ?? []).map((user) => ({
      id: user.id,
      email: user.email,
      encrypted_password: null,
      email_confirmed_at: user.email_confirmed_at,
      raw_user_meta_data: user.user_metadata ?? {},
      app_metadata: user.app_metadata ?? {},
      identities: user.identities ?? [],
      created_at: user.created_at,
      updated_at: user.updated_at,
    }));

    users.push(...pageUsers);

    if (!data?.nextPage) {
      break;
    }

    page = data.nextPage;
  }

  return users;
}

async function fetchIdentities() {
  if (process.env.SUPABASE_AUTH_EXPORT_FILE) {
    const users = await fetchUsers();
    return users.flatMap((user) => {
      const providers = user.app_metadata?.providers ?? [];
      if (providers.length > 0) {
        return providers.map((provider) => ({
          user_id: user.id,
          provider,
        }));
      }

      const identities = user.identities ?? [];
      if (identities.length > 0) {
        return identities.map((identity) => ({
          user_id: user.id,
          provider: identity.provider,
        }));
      }

      return [
        {
          user_id: user.id,
          provider: user.app_metadata?.provider ?? "email",
        },
      ];
    });
  }

  const users = await fetchUsers();
  return users.flatMap((user) => {
    const providers = user.app_metadata?.providers ?? [];
    if (providers.length > 0) {
      return providers.map((provider) => ({
        user_id: user.id,
        provider,
      }));
    }

    return [
      {
        user_id: user.id,
        provider: user.app_metadata?.provider ?? "email",
      },
    ];
  });
}

async function fetchRestaurants() {
  const { data, error } = await supabase
    .from("restaurants")
    .select("id, name, workos_organization_id")
    .order("created_at", { ascending: true });

  if (error) {
    throw error;
  }

  return data ?? [];
}

async function fetchMemberships() {
  const { data, error } = await supabase
    .from("user_restaurants")
    .select("user_id, restaurant_id, role")
    .order("created_at", { ascending: true });

  if (error) {
    throw error;
  }

  return data ?? [];
}

async function ensureRole(roleSlug) {
  const existingRole = await workosRequest(`/authorization/roles/${roleSlug}`);

  if (existingRole) {
    return existingRole;
  }

  return workosRequest("/authorization/roles", {
    method: "POST",
    body: JSON.stringify({
      slug: roleSlug,
      name:
        roleSlug === "owner"
          ? "Owner"
          : roleSlug === "staff"
            ? "Staff"
            : roleSlug
                .split(/[_-]/g)
                .filter(Boolean)
                .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                .join(" "),
      description: `Imported Settro membership role: ${roleSlug}`,
    }),
  });
}

async function ensureOrganization(restaurant) {
  let organization = null;

  try {
    organization = await workos.organizations.getOrganizationByExternalId(restaurant.id);
  } catch {
    organization = await workos.organizations.createOrganization({
      name: restaurant.name,
      externalId: restaurant.id,
      metadata: {
        restaurant_id: restaurant.id,
      },
    });
  }

  await supabase
    .from("restaurants")
    .update({
      workos_organization_id: organization.id,
    })
    .eq("id", restaurant.id);

  return organization;
}

async function ensureUser(user, providersByUserId) {
  let workosUser = null;

  try {
    workosUser = await workos.userManagement.getUserByExternalId(user.id);
  } catch {
    const createPayload = {
      email: user.email,
      emailVerified: Boolean(user.email_confirmed_at),
      externalId: user.id,
      firstName: user.raw_user_meta_data?.first_name || undefined,
      lastName: user.raw_user_meta_data?.last_name || undefined,
      metadata: {
        source: "supabase-auth-import",
        providers: JSON.stringify(providersByUserId.get(user.id) ?? ["email"]),
      },
    };

    if (user.encrypted_password) {
      createPayload.passwordHash = user.encrypted_password;
      createPayload.passwordHashType = "bcrypt";
    }

    workosUser = await workos.userManagement.createUser(createPayload);
  }

  await supabase.from("app_users").upsert(
    {
      id: user.id,
      workos_user_id: workosUser.id,
      legacy_supabase_user_id: user.id,
      email: workosUser.email,
      email_verified: workosUser.emailVerified,
      first_name: workosUser.firstName,
      last_name: workosUser.lastName,
      profile_picture_url: workosUser.profilePictureUrl,
      created_at: user.created_at,
      updated_at: user.updated_at,
    },
    {
      onConflict: "id",
    }
  );

  return workosUser;
}

async function ensureMembership(workosUserId, organizationId, roleSlug) {
  const memberships = await workos.userManagement.listOrganizationMemberships({
    organizationId,
    userId: workosUserId,
  });

  const existingMembership = memberships.data[0];

  if (!existingMembership) {
    await workos.userManagement.createOrganizationMembership({
      organizationId,
      userId: workosUserId,
      roleSlug,
    });
    return;
  }

  const existingRoleSlug =
    existingMembership.role?.slug ||
    existingMembership.roles?.[0]?.slug ||
    null;

  if (existingRoleSlug !== roleSlug) {
    await workos.userManagement.updateOrganizationMembership(existingMembership.id, {
      roleSlug,
    });
  }
}

async function main() {
  const [users, identities, restaurants, memberships] = await Promise.all([
    fetchUsers(),
    fetchIdentities(),
    fetchRestaurants(),
    fetchMemberships(),
  ]);

  const requiredRoleSlugs = new Set(["owner", "staff"]);
  for (const membership of memberships) {
    if (membership.role) {
      requiredRoleSlugs.add(membership.role);
    }
  }

  for (const roleSlug of requiredRoleSlugs) {
    await ensureRole(roleSlug);
  }

  const providersByUserId = new Map();
  for (const identity of identities) {
    const providers = providersByUserId.get(identity.user_id) ?? [];
    if (!providers.includes(identity.provider)) {
      providers.push(identity.provider);
    }
    providersByUserId.set(identity.user_id, providers);
  }

  const organizationsByRestaurantId = new Map();
  for (const restaurant of restaurants) {
    const organization = await ensureOrganization(restaurant);
    organizationsByRestaurantId.set(restaurant.id, organization);
  }

  const workosUsersByAppUserId = new Map();
  for (const user of users) {
    const workosUser = await ensureUser(user, providersByUserId);
    workosUsersByAppUserId.set(user.id, workosUser);
  }

  for (const membership of memberships) {
    const workosUser = workosUsersByAppUserId.get(membership.user_id);
    const organization = organizationsByRestaurantId.get(membership.restaurant_id);

    if (!workosUser || !organization) {
      continue;
    }

    await ensureMembership(workosUser.id, organization.id, membership.role);
  }

  console.log(
    JSON.stringify(
      {
        importedUsers: users.length,
        importedRestaurants: restaurants.length,
        importedMemberships: memberships.length,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
