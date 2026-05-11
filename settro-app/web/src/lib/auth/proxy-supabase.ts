import { NextRequest, NextResponse } from "next/server";

export function isAuthTokenPotentiallyValid(
  authCookies: { name: string; value: string }[]
): boolean {
  try {
    const sortedCookies = authCookies
      .filter((c) => c.value)
      .sort((a, b) => a.name.localeCompare(b.name));

    let cookieValue = "";
    const baseCookie = sortedCookies.find((c) => !c.name.includes("."));
    if (baseCookie) {
      cookieValue = baseCookie.value;
    } else {
      cookieValue = sortedCookies.map((c) => c.value).join("");
    }

    if (!cookieValue) return false;

    let sessionStr: string;
    try {
      sessionStr = atob(cookieValue);
    } catch {
      sessionStr = decodeURIComponent(cookieValue);
    }

    const session = JSON.parse(sessionStr);
    const accessToken = session?.access_token;
    if (!accessToken) return false;

    const parts = accessToken.split(".");
    if (parts.length !== 3) return false;

    const payload = JSON.parse(atob(parts[1]));
    const exp = payload.exp;
    if (!exp) return true;

    const now = Math.floor(Date.now() / 1000);
    const sevenDays = 7 * 24 * 60 * 60;
    return exp > now - sevenDays;
  } catch {
    return true;
  }
}

export function clearSupabaseAuthCookies(
  request: NextRequest,
  response: NextResponse
): void {
  const cookiesToClear = request.cookies
    .getAll()
    .filter(
      (cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token")
    );

  for (const cookie of cookiesToClear) {
    response.cookies.set({
      name: cookie.name,
      value: "",
      maxAge: 0,
      path: "/",
    });
  }
}
