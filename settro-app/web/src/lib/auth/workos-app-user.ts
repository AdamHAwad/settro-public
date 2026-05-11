import type { User } from "@workos-inc/node";
import type { AppAuthUser } from "@/lib/auth/workos-user";
import { getWorkOSClient } from "@/lib/auth/workos";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  resolveCanonicalAppUserId,
  syncWorkOSAppUserProjection,
} from "./workos-app-user-sync.mjs";

type AppUserRow = {
  id: string;
};

async function findAppUserByWorkOSUserId(
  workosUserId: string
): Promise<AppUserRow | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("app_users")
    .select("id")
    .eq("workos_user_id", workosUserId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data ?? null;
}

async function updateWorkOSExternalId(workosUserId: string, appUserId: string) {
  const workos = getWorkOSClient();
  await workos.userManagement.updateUser({
    userId: workosUserId,
    externalId: appUserId,
  });
}

export async function ensureCanonicalAppUserIdentity(user: User) {
  const workos = getWorkOSClient();
  const hydratedUser = await workos.userManagement.getUser(user.id);
  const projection = await syncWorkOSAppUserProjection({
    supabase: createAdminClient(),
    workos,
    user: hydratedUser,
  });

  return {
    appUserId: projection.appUserId,
    user: projection.user as User,
    repairedExternalId: projection.repairedExternalId,
  };
}

export async function getCanonicalAppUserIdentity(authUser: AppAuthUser) {
  const existingAppUser = await findAppUserByWorkOSUserId(authUser.workosUserId);
  const { appUserId, repairedExternalId } = resolveCanonicalAppUserId({
    existingAppUserId: existingAppUser?.id ?? null,
    externalId: authUser.externalId ?? null,
  });

  if (repairedExternalId) {
    await updateWorkOSExternalId(authUser.workosUserId, appUserId);
  }

  return {
    appUserId,
    repairedExternalId,
  };
}

export async function getCanonicalAppUserId(authUser: AppAuthUser) {
  const { appUserId } = await getCanonicalAppUserIdentity(authUser);
  return appUserId;
}
