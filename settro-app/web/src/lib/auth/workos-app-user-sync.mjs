const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

function normalizeLegacySupabaseUserId(appUser) {
  if (!appUser || typeof appUser !== "object") {
    return null;
  }

  const value =
    appUser.legacySupabaseUserId ??
    appUser.legacy_supabase_user_id ??
    null;

  return typeof value === "string" && value.length > 0 ? value : null;
}

function isSupabaseAuthUserMissingError(error) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const code =
    typeof error.code === "string" ? error.code.toLowerCase() : "";
  const message =
    typeof error.message === "string" ? error.message.toLowerCase() : "";

  return error.status === 404 || code === "user_not_found" || message.includes("user not found");
}

async function findAppUserByWorkOSUserId({ supabase, workosUserId }) {
  const { data, error } = await supabase
    .from("app_users")
    .select("id, legacy_supabase_user_id")
    .eq("workos_user_id", workosUserId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data ?? null;
}

async function getLegacySupabaseUserId({ supabase, appUserId }) {
  const { data, error } = await supabase.auth.admin.getUserById(appUserId);

  if (error) {
    if (isSupabaseAuthUserMissingError(error)) {
      return null;
    }

    throw error;
  }

  return data.user?.id ?? null;
}

export function resolveCanonicalAppUserId({
  existingAppUserId,
  externalId,
  generateId = () => crypto.randomUUID(),
}) {
  const normalizedExistingAppUserId = isValidUuid(existingAppUserId)
    ? existingAppUserId
    : null;
  const normalizedExternalId = isValidUuid(externalId) ? externalId : null;
  const appUserId =
    normalizedExistingAppUserId || normalizedExternalId || generateId();

  return {
    appUserId,
    repairedExternalId: normalizedExternalId !== appUserId,
  };
}

export async function syncWorkOSAppUserProjection({
  supabase,
  workos,
  user,
  generateId = undefined,
}) {
  const existingAppUser = await findAppUserByWorkOSUserId({
    supabase,
    workosUserId: user.id,
  });
  const { appUserId, repairedExternalId } = resolveCanonicalAppUserId({
    existingAppUserId: existingAppUser?.id ?? null,
    externalId: user.externalId ?? null,
    generateId,
  });

  if (repairedExternalId) {
    await workos.userManagement.updateUser({
      userId: user.id,
      externalId: appUserId,
    });
  }

  const legacySupabaseUserId =
    normalizeLegacySupabaseUserId(existingAppUser) ??
    (await getLegacySupabaseUserId({
      supabase,
      appUserId,
    }));

  const { error } = await supabase.from("app_users").upsert(
    {
      id: appUserId,
      workos_user_id: user.id,
      legacy_supabase_user_id: legacySupabaseUserId,
      email: user.email ?? null,
      email_verified: user.emailVerified ?? false,
      first_name: user.firstName ?? null,
      last_name: user.lastName ?? null,
      profile_picture_url: user.profilePictureUrl ?? null,
    },
    {
      onConflict: "id",
    }
  );

  if (error) {
    throw error;
  }

  return {
    appUserId,
    legacySupabaseUserId,
    repairedExternalId,
    user: {
      ...user,
      externalId: appUserId,
    },
  };
}

export async function deleteLegacySupabaseAuthUser({ supabase, appUser }) {
  const legacySupabaseUserId = normalizeLegacySupabaseUserId(appUser);

  if (!legacySupabaseUserId) {
    return {
      deleted: false,
      missing: true,
    };
  }

  const { error } = await supabase.auth.admin.deleteUser(legacySupabaseUserId);

  if (error) {
    if (isSupabaseAuthUserMissingError(error)) {
      return {
        deleted: false,
        missing: true,
      };
    }

    throw new Error(
      typeof error.message === "string"
        ? error.message
        : "Failed to delete linked Supabase auth user"
    );
  }

  return {
    deleted: true,
    missing: false,
  };
}
