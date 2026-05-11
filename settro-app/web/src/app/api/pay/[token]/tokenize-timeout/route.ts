import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";

// Public, no-auth endpoint: used only for logging safe diagnostics when Clover hosted tokenization
// times out on the client before any backend call is made. Do not log secrets.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.public);
  if (rateLimitResponse) return rateLimitResponse;

  const { token } = await params;

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    // ignore
  }

  // Keep logs strictly non-sensitive.
  const payload = {
    tokenPrefix: typeof token === "string" ? token.slice(0, 6) : "",
    clientRequestId: typeof body?.clientRequestId === "string" ? body.clientRequestId : null,
    isInAppBrowser: Boolean(body?.isInAppBrowser),
    userAgent: typeof body?.userAgent === "string" ? body.userAgent.slice(0, 200) : null,
    cloverEnv: typeof body?.cloverEnv === "string" ? body.cloverEnv : null,
    cloverScriptSrc: typeof body?.cloverScriptSrc === "string" ? body.cloverScriptSrc : null,
    messageCount: Number.isFinite(body?.messageCount) ? body.messageCount : null,
    hasIntermediateIframe: Boolean(body?.hasIntermediateIframe),
    hasCardNumberIframe: Boolean(body?.hasCardNumberIframe),
    hasCardDateIframe: Boolean(body?.hasCardDateIframe),
    hasCardCvvIframe: Boolean(body?.hasCardCvvIframe),
    hasCardPostalIframe: Boolean(body?.hasCardPostalIframe),
    // Never log merchantId or API key.
  };

  // Railway console often splits multi-line objects; keep it on one line for filtering.
  console.warn("[PayAPI] clover_tokenize_timeout", JSON.stringify(payload));

  return NextResponse.json({ ok: true });
}
