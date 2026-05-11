import { startPrerenderServer } from './serve-prerender.mjs';

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function expectJson(response, label) {
  assert(response.ok, `[${label}] Expected 2xx response, received ${response.status}`);
  return response.json();
}

async function run() {
  const { server, port } = await startPrerenderServer({
    host: '127.0.0.1',
    port: 0
  });

  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const markdownResponse = await fetch(`${baseUrl}/`, {
      headers: {
        Accept: 'text/markdown'
      }
    });
    const markdownBody = await markdownResponse.text();

    assert(markdownResponse.ok, '[/ markdown] Expected 200 response');
    assert(markdownResponse.headers.get('content-type')?.includes('text/markdown'), '[/ markdown] Expected text/markdown response');
    assert(markdownResponse.headers.get('vary')?.includes('Accept'), '[/ markdown] Expected Vary: Accept header');
    assert(markdownBody.includes('# Miss fewer orders. Get more sales.'), '[/ markdown] Missing markdown H1');

    const homeResponse = await fetch(`${baseUrl}/`);

    assert(homeResponse.ok, '[/] Expected 200 response');
    assert(homeResponse.headers.get('strict-transport-security') === 'max-age=31536000; includeSubDomains; preload', '[/] Missing HSTS header');
    assert(homeResponse.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"), '[/] Missing CSP frame-ancestors directive');
    assert(homeResponse.headers.get('x-content-type-options') === 'nosniff', '[/] Missing X-Content-Type-Options header');
    assert(homeResponse.headers.get('x-frame-options') === 'DENY', '[/] Missing X-Frame-Options header');
    assert(homeResponse.headers.get('referrer-policy') === 'strict-origin-when-cross-origin', '[/] Missing Referrer-Policy header');

    for (const path of [
      '/.well-known/webmcp.json',
      '/.well-known/agent.json',
      '/.well-known/agent-card.json',
      '/.well-known/agents.json',
      '/.well-known/mcp.json',
      '/openapi.json'
    ]) {
      const response = await fetch(`${baseUrl}${path}`);
      assert(response.ok, `[${path}] Expected 200 response`);
    }

    const recommendation = await expectJson(
      await fetch(`${baseUrl}/api/public/resource-recommendation?intent=Need%20Square%20missed-call%20recovery&integration=Square`),
      'resource-recommendation'
    );

    assert(Array.isArray(recommendation.recommendations), '[resource-recommendation] Missing recommendations array');
    assert(recommendation.recommendations.length > 0, '[resource-recommendation] Expected at least one recommendation');
    assert(
      recommendation.recommendations.some((item) => item.url === '/square-online-ordering-for-restaurants'),
      '[resource-recommendation] Missing Square workflow recommendation'
    );
    assert(
      recommendation.recommendations.some((item) => item.url === '/missed-call-text-back-software-for-restaurants'),
      '[resource-recommendation] Missing missed-call recovery recommendation'
    );

    const missedCallLoss = await expectJson(
      await fetch(`${baseUrl}/api/public/missed-call-loss`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          callsPerWeek: 240,
          avgOrderValue: 34,
          missedCallRate: 18
        })
      }),
      'missed-call-loss'
    );

    assert(missedCallLoss.missedCallsPerMonth === 187.06, '[missed-call-loss] Unexpected missedCallsPerMonth');
    assert(missedCallLoss.monthlyLoss === 6359.9, '[missed-call-loss] Unexpected monthlyLoss');
    assert(missedCallLoss.annualLoss === 76318.85, '[missed-call-loss] Unexpected annualLoss');

    const mcpInitialize = await expectJson(
      await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {}
        })
      }),
      'mcp initialize'
    );

    assert(mcpInitialize.result?.serverInfo?.name === 'settro-public-mcp', '[mcp initialize] Missing MCP server info');

    const mcpTools = await expectJson(
      await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {}
        })
      }),
      'mcp tools/list'
    );

    assert(mcpTools.result?.tools?.some((tool) => tool.name === 'recommend_settro_resource'), '[mcp tools/list] Missing recommendation tool');
    assert(mcpTools.result?.tools?.some((tool) => tool.name === 'estimate_missed_call_loss'), '[mcp tools/list] Missing calculator tool');

    const openApi = await expectJson(await fetch(`${baseUrl}/openapi.json`), 'openapi');

    assert(openApi.paths['/api/public/resource-recommendation']?.get?.operationId === 'recommend_settro_resource', '[openapi] Unexpected recommendation operationId');
    assert(openApi.paths['/api/public/missed-call-loss']?.post?.operationId === 'estimate_missed_call_loss', '[openapi] Unexpected calculator operationId');

    console.log('HTTP verification passed.');
  } finally {
    await new Promise((resolvePromise, rejectPromise) => {
      server.close((error) => {
        if (error) {
          rejectPromise(error);
          return;
        }

        resolvePromise();
      });
    });
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
