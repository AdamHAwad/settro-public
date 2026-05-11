import { createReadStream, readFileSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import {
  buildMcpInitializeResult,
  buildMcpToolList,
  buildMcpToolResult,
  buildPublicApiError,
  buildResourceCatalog,
  buildSecurityHeaders,
  callPublicTool,
  estimateMissedCallLoss,
  recommendSettroResources,
  routeMarkdownFilename
} from './agent-ready-shared.mjs';

const distDir = resolve('dist');
const manifestPath = resolve('src/seo/seoManifest.json');
const ownerQuestionPagesPath = resolve('src/content/ownerQuestionPages.json');
const solutionPagesPath = resolve('src/content/solutionPages.json');
const defaultPort = Number(process.env.PORT || 4173);
const defaultHost = '0.0.0.0';
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const ownerQuestionPages = JSON.parse(readFileSync(ownerQuestionPagesPath, 'utf8'));
const solutionPages = JSON.parse(readFileSync(solutionPagesPath, 'utf8'));
const resourceCatalog = buildResourceCatalog(manifest, ownerQuestionPages, solutionPages);
const securityHeaders = buildSecurityHeaders();
const routeToHtmlFile = new Map();
const routeToMarkdownFile = new Map();

for (const route of Object.values(manifest.routes)) {
  const normalizedPath = normalizeRoutePath(route.path);
  routeToHtmlFile.set(normalizedPath, route.path === '/' ? 'index.html' : `${route.path.replace(/^\//, '')}/index.html`);
  routeToMarkdownFile.set(normalizedPath, routeMarkdownFilename(route.path));
}

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.xml': 'text/xml; charset=utf-8'
};

function normalizeRoutePath(pathname) {
  if (!pathname || pathname === '/') {
    return '/';
  }

  return pathname.replace(/\/+$/, '') || '/';
}

function acceptsMarkdown(acceptHeader) {
  return typeof acceptHeader === 'string' && acceptHeader.toLowerCase().includes('text/markdown');
}

function resolveDistPath(relativePath) {
  const absolutePath = resolve(distDir, relativePath);

  if (!absolutePath.startsWith(`${distDir}/`) && absolutePath !== distDir) {
    return null;
  }

  return absolutePath;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveStaticPath(pathname) {
  const relativePath = pathname.replace(/^\/+/, '');
  const candidate = resolveDistPath(relativePath);

  if (!candidate) {
    return null;
  }

  return await fileExists(candidate) ? candidate : null;
}

function writeHead(res, statusCode, headers = {}) {
  res.writeHead(statusCode, {
    ...securityHeaders,
    ...headers
  });
}

function sendJson(res, statusCode, payload, headers = {}) {
  writeHead(res, statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...headers
  });
  res.end(JSON.stringify(payload, null, 2));
}

function sendText(res, statusCode, body, headers = {}) {
  writeHead(res, statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    ...headers
  });
  res.end(body);
}

async function streamFile(res, req, filePath, headers = {}) {
  const extension = extname(filePath).toLowerCase();
  const type = contentTypes[extension] || 'application/octet-stream';

  writeHead(res, 200, {
    'Content-Type': type,
    ...headers
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  createReadStream(filePath).pipe(res);
}

async function readRequestBody(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf8');
}

async function parsePostBody(req) {
  const contentType = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
  const rawBody = await readRequestBody(req);

  if (contentType === 'application/json') {
    return rawBody.length === 0 ? {} : JSON.parse(rawBody);
  }

  if (contentType === 'application/x-www-form-urlencoded' || contentType === '') {
    return Object.fromEntries(new URLSearchParams(rawBody));
  }

  throw new Error(`Unsupported content type: ${contentType || 'unknown'}`);
}

function buildJsonRpcSuccess(id, result) {
  return {
    jsonrpc: '2.0',
    id,
    result
  };
}

function buildJsonRpcError(id, code, message) {
  return {
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message
    }
  };
}

async function handlePublicApi(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/public/resource-recommendation') {
    try {
      const result = recommendSettroResources(resourceCatalog, {
        intent: url.searchParams.get('intent'),
        integration: url.searchParams.get('integration')
      });

      sendJson(res, 200, result);
    } catch (error) {
      sendJson(res, 422, buildPublicApiError(error.message));
    }

    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/public/missed-call-loss') {
    try {
      const payload = await parsePostBody(req);
      const result = estimateMissedCallLoss(payload);

      sendJson(res, 200, result);
    } catch (error) {
      const statusCode = String(error.message).startsWith('Unsupported content type:') ? 415 : 422;
      sendJson(res, statusCode, buildPublicApiError(error.message));
    }

    return true;
  }

  if (req.method === 'POST' && url.pathname === '/mcp') {
    try {
      const body = await parsePostBody(req);
      const { id = null, method, params = {} } = body ?? {};

      if (method === 'initialize') {
        sendJson(res, 200, buildJsonRpcSuccess(id, buildMcpInitializeResult()));
        return true;
      }

      if (method === 'tools/list') {
        sendJson(res, 200, buildJsonRpcSuccess(id, {
          tools: buildMcpToolList()
        }));
        return true;
      }

      if (method === 'tools/call') {
        const result = callPublicTool(resourceCatalog, params.name, params.arguments ?? {});
        sendJson(res, 200, buildJsonRpcSuccess(id, buildMcpToolResult(result)));
        return true;
      }

      sendJson(res, 200, buildJsonRpcError(id, -32601, `Unsupported method: ${method}`));
    } catch (error) {
      sendJson(res, 200, buildJsonRpcError(null, -32602, error.message));
    }

    return true;
  }

  return false;
}

async function resolveRoutedFile(pathname, acceptHeader) {
  const normalizedPath = normalizeRoutePath(pathname);
  const wantsMarkdown = acceptsMarkdown(acceptHeader);
  const relativePath = wantsMarkdown ? routeToMarkdownFile.get(normalizedPath) : routeToHtmlFile.get(normalizedPath);

  if (!relativePath) {
    return null;
  }

  const filePath = resolveDistPath(relativePath);

  if (!filePath || !(await fileExists(filePath))) {
    return null;
  }

  return {
    filePath,
    vary: true
  };
}

function createPrerenderServer() {
  return createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');

    if (await handlePublicApi(req, res, url)) {
      return;
    }

    const routedFile = await resolveRoutedFile(url.pathname, req.headers.accept);

    if (routedFile) {
      await streamFile(res, req, routedFile.filePath, routedFile.vary ? { Vary: 'Accept' } : {});
      return;
    }

    const staticFilePath = await resolveStaticPath(url.pathname);

    if (staticFilePath) {
      await streamFile(res, req, staticFilePath);
      return;
    }

    sendText(res, 404, 'Not found');
  });
}

export async function startPrerenderServer({ port = defaultPort, host = defaultHost } = {}) {
  const server = createPrerenderServer();

  await new Promise((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise);
    server.listen(port, host, () => resolvePromise());
  });

  const address = server.address();

  return {
    server,
    host,
    port: typeof address === 'object' && address ? address.port : port
  };
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  startPrerenderServer().then(({ host, port }) => {
    console.log(`Prerender server running on http://${host}:${port}`);
  }).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
