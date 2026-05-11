import { NextRequest, NextResponse } from "next/server";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
} from "@/lib/mobile-flow-logging";

function renderFallbackPage() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Return to Settro</title>
    <style>
      :root { color-scheme: dark; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: #111111;
        color: #f7f4ee;
        font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      main {
        width: min(420px, calc(100vw - 32px));
        padding: 32px 28px;
        border: 1px solid rgba(247, 244, 238, 0.14);
        border-radius: 20px;
        background: rgba(255, 255, 255, 0.04);
      }
      h1 {
        margin: 0 0 12px;
        font-size: 24px;
        line-height: 1.2;
      }
      p {
        margin: 0;
        color: rgba(247, 244, 238, 0.78);
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Return to Settro</h1>
      <p>Settro did not reopen automatically. Go back to the iPhone app and try the Clover connection again.</p>
    </main>
  </body>
</html>`;
}

export async function GET(request: NextRequest) {
  logMobileFlowEvent(
    "mobile_clover_universal_link_browser_fallback",
    buildMobileFlowLogContext(request, {
      host: request.nextUrl.host,
      path: request.nextUrl.pathname,
      hasCode: request.nextUrl.searchParams.has("code"),
      hasState: request.nextUrl.searchParams.has("state"),
      merchantId:
        request.nextUrl.searchParams.get("merchant_id") ||
        request.nextUrl.searchParams.get("merchantId"),
    }),
    "warn"
  );

  return new NextResponse(renderFallbackPage(), {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
    },
  });
}
