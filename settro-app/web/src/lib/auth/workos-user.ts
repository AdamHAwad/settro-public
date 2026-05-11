import type { User } from "@workos-inc/node";

export interface AppAuthUser {
  id: string;
  workosUserId: string;
  externalId: string | null;
  email: string;
  email_verified: boolean;
  first_name: string | null;
  last_name: string | null;
  profile_picture_url: string | null;
  app_metadata: {
    provider: "workos";
    providers: ["workos"];
  };
  user_metadata: Record<string, unknown>;
  aud: "authenticated";
  role: "authenticated";
}

export function toAppAuthUser(user: User | null): AppAuthUser | null {
  if (!user) {
    return null;
  }

  return {
    id: user.externalId ?? user.id,
    workosUserId: user.id,
    externalId: user.externalId,
    email: user.email,
    email_verified: user.emailVerified,
    first_name: user.firstName,
    last_name: user.lastName,
    profile_picture_url: user.profilePictureUrl,
    app_metadata: {
      provider: "workos",
      providers: ["workos"],
    },
    user_metadata: {
      first_name: user.firstName,
      last_name: user.lastName,
      profile_picture_url: user.profilePictureUrl,
      external_id: user.externalId,
      workos_user_id: user.id,
    },
    aud: "authenticated",
    role: "authenticated",
  };
}
