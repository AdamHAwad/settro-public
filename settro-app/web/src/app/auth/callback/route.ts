import { handleAuth } from "@workos-inc/authkit-nextjs";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import { persistWorkOSStateCookie } from "@/lib/auth/workos-state-cookie";
import type { WorkOSAuthState } from "@/lib/auth/workos-state-cookie";
import { logCloverReviewEvent } from "@/lib/clover-review-logging";
import { persistCloverReviewTraceCookie } from "@/lib/clover-review-trace";

export const GET = handleAuth({
  baseURL: getAppBaseUrl(),
  returnPathname: "/auth/bootstrap",
  onSuccess: async ({ state }) => {
    const parsedState = state ? (JSON.parse(state) as WorkOSAuthState) : null;
    await persistWorkOSStateCookie(parsedState);
    await persistCloverReviewTraceCookie(parsedState?.cloverTraceId || null);
    logCloverReviewEvent("auth_callback_success", {
      traceId: parsedState?.cloverTraceId || null,
      hasState: Boolean(parsedState),
      flow: parsedState?.flow || null,
      cloverLaunchPath: parsedState?.cloverLaunchPath || null,
    });
  },
});
