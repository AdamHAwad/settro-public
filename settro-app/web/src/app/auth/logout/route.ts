import { signOut } from "@workos-inc/authkit-nextjs";
import { getAppBaseUrl } from "@/lib/runtime-urls";

export async function GET() {
  await signOut({
    returnTo: `${getAppBaseUrl()}/login`,
  });
}
