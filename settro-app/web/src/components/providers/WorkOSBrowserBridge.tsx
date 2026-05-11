"use client";

import { useEffect } from "react";
import { useAccessToken, useAuth } from "@workos-inc/authkit-nextjs/components";
import { clearBrowserAuthState, setBrowserAuthState } from "@/lib/auth/workos-browser-state";
import { toAppAuthUser } from "@/lib/auth/workos-user";

export function WorkOSBrowserBridge({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { user } = useAuth();
  const { getAccessToken } = useAccessToken();

  useEffect(() => {
    setBrowserAuthState({
      user: toAppAuthUser(user),
      getAccessToken,
    });

    return () => {
      clearBrowserAuthState();
    };
  }, [getAccessToken, user]);

  return <>{children}</>;
}
