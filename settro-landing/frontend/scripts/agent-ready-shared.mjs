const BRAND_NAME = 'Settro';
const BRAND_DESCRIPTION = 'Read-only public agent surface for Settro restaurant workflow resources and missed-call revenue modeling.';
const SITE_DESCRIPTION = 'Settro helps restaurants recover missed calls, take orders through SMS and social DMs, and publish promo reels that feed direct-order conversations.';
const PUBLIC_API_VERSION = '1.0.0';
const MCP_PROTOCOL_VERSION = '2025-06-18';
const A2A_PROTOCOL_VERSION = '0.3.0';
const WEEKS_PER_MONTH = 4.33;
const stopWords = new Set([
  'a',
  'an',
  'and',
  'are',
  'be',
  'can',
  'do',
  'for',
  'from',
  'how',
  'i',
  'in',
  'is',
  'my',
  'of',
  'on',
  'or',
  'should',
  'the',
  'to',
  'what',
  'with'
]);

function normalizeText(value) {
  return String(value ?? '').trim();
}

function slugify(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function tokenize(value) {
  return normalizeText(value)
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter((token) => token.length > 1 && !stopWords.has(token));
}

function roundCurrency(value) {
  return Number(value.toFixed(2));
}

function parseFiniteNumber(value, fieldName) {
  const number = typeof value === 'number' ? value : Number(String(value).trim());

  if (!Number.isFinite(number)) {
    throw new Error(`${fieldName} must be a finite number.`);
  }

  return number;
}

function assertRange(value, fieldName, minimum, maximum) {
  if (value < minimum || value > maximum) {
    throw new Error(`${fieldName} must be between ${minimum} and ${maximum}.`);
  }
}

function buildToolDefinition(name, description, inputSchema, transport) {
  return {
    name,
    description,
    annotations: {
      readOnlyHint: true
    },
    inputSchema,
    transport
  };
}

export const PUBLIC_TOOL_DEFINITIONS = [
  buildToolDefinition(
    'recommend_settro_resource',
    'Recommend the most relevant Settro pages for a restaurant workflow question or implementation constraint.',
    {
      type: 'object',
      additionalProperties: false,
      required: ['intent'],
      properties: {
        intent: {
          type: 'string',
          minLength: 3,
          description: 'Plain-language restaurant workflow question, constraint, or operator goal.'
        },
        integration: {
          type: 'string',
          minLength: 2,
          description: 'Optional POS or channel name such as Square, Clover, Instagram, Facebook, SMS, or phone.'
        }
      }
    },
    {
      method: 'GET',
      path: '/api/public/resource-recommendation'
    }
  ),
  buildToolDefinition(
    'estimate_missed_call_loss',
    'Estimate missed restaurant phone-order loss using weekly call volume, average order value, and missed-call rate percentages.',
    {
      type: 'object',
      additionalProperties: false,
      required: ['callsPerWeek', 'avgOrderValue', 'missedCallRate'],
      properties: {
        callsPerWeek: {
          type: 'number',
          minimum: 0,
          description: 'Total restaurant phone calls per week.'
        },
        avgOrderValue: {
          type: 'number',
          minimum: 0,
          description: 'Average order value in USD.'
        },
        missedCallRate: {
          type: 'number',
          minimum: 0,
          maximum: 100,
          description: 'Missed-call rate as a percentage from 0 to 100.'
        },
        dailyRates: {
          type: 'array',
          minItems: 7,
          maxItems: 7,
          description: 'Optional day-level call volume and missed-call rates. When provided, the sum of daily calls must equal callsPerWeek.',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['day', 'calls', 'missedCallRate'],
            properties: {
              day: {
                type: 'string',
                description: 'Day label such as Monday.'
              },
              calls: {
                type: 'number',
                minimum: 0,
                description: 'Calls received on that day.'
              },
              missedCallRate: {
                type: 'number',
                minimum: 0,
                maximum: 100,
                description: 'Missed-call rate percentage for that day.'
              }
            }
          }
        }
      }
    },
    {
      method: 'POST',
      path: '/api/public/missed-call-loss'
    }
  )
];

export function buildSecurityHeaders() {
  return {
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' https://www.googletagmanager.com https://r2.leadsy.ai",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https:",
      "connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com https://r2.leadsy.ai",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://app.settro.net",
      "object-src 'none'"
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  };
}

function deriveIntegrations(routeKey, route, content) {
  const integrations = new Set();
  const haystack = [
    route.title,
    route.description,
    route.h1,
    route.webPageDescription,
    JSON.stringify(content ?? {})
  ].join(' ').toLowerCase();

  for (const integration of ['square', 'clover', 'instagram', 'facebook', 'sms', 'phone', 'messenger']) {
    if (haystack.includes(integration)) {
      integrations.add(integration);
    }
  }

  if (routeKey === 'calculator' || routeKey === 'missedCallSoftware' || routeKey === 'phoneOrderingSystem') {
    integrations.add('phone');
    integrations.add('sms');
  }

  return [...integrations];
}

function deriveSummary(routeKey, route, ownerQuestionPages, solutionPages) {
  if (ownerQuestionPages[routeKey]) {
    return ownerQuestionPages[routeKey].shortAnswer;
  }

  if (solutionPages[routeKey]) {
    return solutionPages[routeKey].lead;
  }

  if (routeKey === 'socialOrderingPlaybook') {
    return 'Workflow overview for how Settro connects promo reels, Instagram and Facebook messages, and direct-order operations.';
  }

  if (routeKey === 'calculator') {
    return 'Revenue model for missed restaurant calls using weekly call volume, missed-call rate, and average order value.';
  }

  return route.description;
}

function deriveNextLinks(routeKey, routes, ownerQuestionPages, solutionPages) {
  if (ownerQuestionPages[routeKey]) {
    const content = ownerQuestionPages[routeKey];
    const nextLinks = [
      ...content.relatedResources.map((resource) => ({
        title: resource.label,
        url: resource.path
      })),
      {
        title: content.recommendedNextStep.label,
        url: content.recommendedNextStep.path
      }
    ];

    return nextLinks.slice(0, 3);
  }

  if (solutionPages[routeKey]) {
    return solutionPages[routeKey].relatedResources.slice(0, 3).map((resource) => ({
      title: resource.label,
      url: resource.path
    }));
  }

  if (routeKey === 'calculator') {
    return [
      routes.missedCallSoftware,
      routes.phoneOrderingSystem,
      routes.socialMediaOrdering
    ].filter(Boolean).map((route) => ({
      title: route.h1,
      url: route.path
    }));
  }

  if (routeKey === 'socialOrderingPlaybook') {
    return [
      routes.aiVideoGenerator,
      routes.socialMediaOrdering,
      routes.phoneOrderingSystem
    ].filter(Boolean).map((route) => ({
      title: route.h1,
      url: route.path
    }));
  }

  return [
    routes.missedCallSoftware,
    routes.calculator,
    routes.socialMediaOrdering
  ].filter(Boolean).map((route) => ({
    title: route.h1,
    url: route.path
  }));
}

function deriveSearchText(routeKey, route, ownerQuestionPages, solutionPages) {
  const keywordTargets = route.keywordTargets ?? {};
  const ownerContent = ownerQuestionPages[routeKey];
  const solutionContent = solutionPages[routeKey];

  return [
    route.title,
    route.description,
    route.h1,
    route.webPageName,
    route.webPageDescription,
    keywordTargets.primary ?? '',
    ...(keywordTargets.secondary ?? []),
    ownerContent?.question ?? '',
    ownerContent?.shortAnswer ?? '',
    ownerContent?.ownerPain ?? '',
    solutionContent?.title ?? '',
    solutionContent?.lead ?? '',
    ...(solutionContent?.quickTakeItems ?? []),
    ...(solutionContent?.fitItems ?? []),
    ...(solutionContent?.checklistItems ?? [])
  ].join(' ').toLowerCase();
}

export function buildResourceCatalog(manifest, ownerQuestionPages, solutionPages) {
  return Object.entries(manifest.routes)
    .map(([routeKey, route]) => ({
      id: routeKey,
      title: route.h1,
      path: route.path,
      summary: deriveSummary(routeKey, route, ownerQuestionPages, solutionPages),
      integrations: deriveIntegrations(routeKey, route, ownerQuestionPages[routeKey] ?? solutionPages[routeKey]),
      nextLinks: deriveNextLinks(routeKey, manifest.routes, ownerQuestionPages, solutionPages),
      searchText: deriveSearchText(routeKey, route, ownerQuestionPages, solutionPages)
    }));
}

export function recommendSettroResources(resourceCatalog, { intent, integration }) {
  const normalizedIntent = normalizeText(intent);

  if (normalizedIntent.length < 3) {
    throw new Error('intent must be at least 3 characters long.');
  }

  const intentTokens = tokenize(normalizedIntent);
  const normalizedIntegration = normalizeText(integration).toLowerCase();

  const ranked = resourceCatalog
    .map((resource) => {
      let score = 0;
      const matchedTerms = [];

      if (resource.searchText.includes(normalizedIntent.toLowerCase())) {
        score += 8;
      }

      for (const token of intentTokens) {
        if (resource.searchText.includes(token)) {
          score += token.length >= 5 ? 3 : 2;
          matchedTerms.push(token);
        }
      }

      if (normalizedIntegration) {
        if (resource.integrations.includes(normalizedIntegration)) {
          score += 6;
        } else if (resource.searchText.includes(normalizedIntegration)) {
          score += 3;
        }
      }

      return {
        ...resource,
        score,
        matchedTerms
      };
    })
    .filter((resource) => resource.score > 0)
    .sort((left, right) => right.score - left.score || left.title.localeCompare(right.title))
    .slice(0, 3);

  return {
    intent: normalizedIntent,
    integration: normalizedIntegration || null,
    recommendations: ranked.map((resource) => ({
      title: resource.title,
      url: resource.path,
      reason: normalizedIntegration && resource.integrations.includes(normalizedIntegration)
        ? `Matched ${normalizedIntegration} plus the operator intent terms ${resource.matchedTerms.join(', ') || 'in the page copy'}.`
        : `Matched the operator intent terms ${resource.matchedTerms.join(', ') || 'in the page copy'}.`,
      nextLinks: resource.nextLinks
    })),
    message: ranked.length > 0
      ? null
      : 'No Settro resource matched the provided intent with enough confidence.'
  };
}

export function estimateMissedCallLoss(input) {
  const callsPerWeek = parseFiniteNumber(input.callsPerWeek, 'callsPerWeek');
  const avgOrderValue = parseFiniteNumber(input.avgOrderValue, 'avgOrderValue');
  const missedCallRate = parseFiniteNumber(input.missedCallRate, 'missedCallRate');
  const dailyRates = input.dailyRates;

  assertRange(callsPerWeek, 'callsPerWeek', 0, Number.MAX_SAFE_INTEGER);
  assertRange(avgOrderValue, 'avgOrderValue', 0, Number.MAX_SAFE_INTEGER);
  assertRange(missedCallRate, 'missedCallRate', 0, 100);

  let effectiveCallsPerWeek = callsPerWeek;
  let effectiveMissedCallRate = missedCallRate;

  if (dailyRates !== undefined) {
    if (!Array.isArray(dailyRates) || dailyRates.length !== 7) {
      throw new Error('dailyRates must contain exactly 7 day-level entries when provided.');
    }

    let weightedMissedCalls = 0;
    let totalDailyCalls = 0;

    for (const [index, entry] of dailyRates.entries()) {
      const dayLabel = normalizeText(entry.day);
      const dayCalls = parseFiniteNumber(entry.calls, `dailyRates[${index}].calls`);
      const dayMissedCallRate = parseFiniteNumber(entry.missedCallRate, `dailyRates[${index}].missedCallRate`);

      if (dayLabel.length === 0) {
        throw new Error(`dailyRates[${index}].day must be a non-empty string.`);
      }

      assertRange(dayCalls, `dailyRates[${index}].calls`, 0, Number.MAX_SAFE_INTEGER);
      assertRange(dayMissedCallRate, `dailyRates[${index}].missedCallRate`, 0, 100);

      totalDailyCalls += dayCalls;
      weightedMissedCalls += dayCalls * (dayMissedCallRate / 100);
    }

    if (Math.abs(totalDailyCalls - callsPerWeek) > 0.01) {
      throw new Error('The sum of dailyRates calls must equal callsPerWeek.');
    }

    effectiveCallsPerWeek = totalDailyCalls;
    effectiveMissedCallRate = totalDailyCalls === 0 ? 0 : (weightedMissedCalls / totalDailyCalls) * 100;
  }

  const missedCallsPerWeek = effectiveCallsPerWeek * (effectiveMissedCallRate / 100);
  const missedCallsPerMonth = missedCallsPerWeek * WEEKS_PER_MONTH;
  const monthlyLoss = missedCallsPerMonth * avgOrderValue;

  return {
    callsPerWeek: roundCurrency(effectiveCallsPerWeek),
    avgOrderValue: roundCurrency(avgOrderValue),
    missedCallRate: roundCurrency(effectiveMissedCallRate),
    missedCallsPerMonth: roundCurrency(missedCallsPerMonth),
    monthlyLoss: roundCurrency(monthlyLoss),
    annualLoss: roundCurrency(monthlyLoss * 12),
    methodology: 'callsPerWeek × (missedCallRate / 100) × avgOrderValue × 4.33'
  };
}

function buildAgentSkill(tool) {
  return {
    id: tool.name,
    name: tool.name,
    description: tool.description,
    tags: ['restaurant', 'settro', 'read-only'],
    examples: tool.name === 'recommend_settro_resource'
      ? [
          'Find the best Settro page for missed-call recovery.',
          'Recommend a Settro resource for Square restaurants.'
        ]
      : [
          'Estimate monthly missed-call loss for 240 calls per week.',
          'Model annual missed-call loss for a restaurant.'
        ],
    inputModes: ['application/json'],
    outputModes: ['application/json']
  };
}

export function buildAgentCard(baseUrl) {
  const preferredUrl = `${baseUrl}/api/public`;
  const mcpUrl = `${baseUrl}/mcp`;

  return {
    name: `${BRAND_NAME} Public Agent`,
    description: BRAND_DESCRIPTION,
    version: PUBLIC_API_VERSION,
    protocolVersion: A2A_PROTOCOL_VERSION,
    url: preferredUrl,
    preferredTransport: 'HTTP+JSON',
    additionalInterfaces: [
      {
        transport: 'JSONRPC',
        url: mcpUrl
      }
    ],
    supportedInterfaces: [
      {
        url: preferredUrl,
        protocolBinding: 'HTTP+JSON',
        protocolVersion: '1.0'
      },
      {
        url: mcpUrl,
        protocolBinding: 'JSONRPC',
        protocolVersion: MCP_PROTOCOL_VERSION
      }
    ],
    iconUrl: `${baseUrl}/favicon.png`,
    documentationUrl: `${baseUrl}/openapi.json`,
    defaultInputModes: ['application/json'],
    defaultOutputModes: ['application/json'],
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false
    },
    skills: PUBLIC_TOOL_DEFINITIONS.map(buildAgentSkill)
  };
}

export function buildAgentsDirectory(baseUrl) {
  return {
    version: PUBLIC_API_VERSION,
    agents: [
      {
        id: 'settro-public-agent',
        name: `${BRAND_NAME} Public Agent`,
        description: BRAND_DESCRIPTION,
        agentCardUrl: `${baseUrl}/.well-known/agent.json`,
        currentAgentCardUrl: `${baseUrl}/.well-known/agent-card.json`,
        openApiUrl: `${baseUrl}/openapi.json`,
        mcpServerCardUrl: `${baseUrl}/.well-known/mcp.json`,
        skills: PUBLIC_TOOL_DEFINITIONS.map((tool) => tool.name)
      }
    ]
  };
}

export function buildWebMcpDocument(baseUrl) {
  return {
    version: PUBLIC_API_VERSION,
    origin: baseUrl,
    name: `${BRAND_NAME} WebMCP Tools`,
    description: BRAND_DESCRIPTION,
    tools: PUBLIC_TOOL_DEFINITIONS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      readOnlyHint: true,
      method: tool.transport.method,
      endpoint: `${baseUrl}${tool.transport.path}`,
      inputSchema: tool.inputSchema
    }))
  };
}

export function buildMcpServerCard(baseUrl) {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json',
    version: '1.0',
    protocolVersion: MCP_PROTOCOL_VERSION,
    serverInfo: {
      name: 'settro-public-mcp',
      title: `${BRAND_NAME} Public MCP Server`,
      version: PUBLIC_API_VERSION
    },
    description: BRAND_DESCRIPTION,
    iconUrl: `${baseUrl}/favicon.png`,
    documentationUrl: `${baseUrl}/openapi.json`,
    transport: {
      type: 'streamable-http',
      endpoint: `${baseUrl}/mcp`
    },
    capabilities: {
      tools: {
        listChanged: false
      }
    },
    authentication: {
      required: false,
      schemes: []
    },
    instructions: 'These tools are read-only and return public Settro page recommendations or missed-call loss estimates.',
    tools: PUBLIC_TOOL_DEFINITIONS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations
    }))
  };
}

export function buildOpenApiDocument(baseUrl) {
  return {
    openapi: '3.1.0',
    info: {
      title: `${BRAND_NAME} Public API`,
      version: PUBLIC_API_VERSION,
      description: BRAND_DESCRIPTION
    },
    servers: [
      {
        url: baseUrl
      }
    ],
    paths: {
      '/api/public/resource-recommendation': {
        get: {
          operationId: 'recommend_settro_resource',
          summary: 'Recommend the most relevant Settro resources for an operator question.',
          parameters: [
            {
              name: 'intent',
              in: 'query',
              required: true,
              schema: {
                type: 'string',
                minLength: 3
              },
              description: 'Plain-language operator intent or workflow question.'
            },
            {
              name: 'integration',
              in: 'query',
              required: false,
              schema: {
                type: 'string'
              },
              description: 'Optional POS or channel name.'
            }
          ],
          responses: {
            200: {
              description: 'Recommendation response',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['intent', 'integration', 'recommendations', 'message'],
                    properties: {
                      intent: { type: 'string' },
                      integration: { type: ['string', 'null'] },
                      message: { type: ['string', 'null'] },
                      recommendations: {
                        type: 'array',
                        items: {
                          type: 'object',
                          additionalProperties: false,
                          required: ['title', 'url', 'reason', 'nextLinks'],
                          properties: {
                            title: { type: 'string' },
                            url: { type: 'string' },
                            reason: { type: 'string' },
                            nextLinks: {
                              type: 'array',
                              items: {
                                type: 'object',
                                additionalProperties: false,
                                required: ['title', 'url'],
                                properties: {
                                  title: { type: 'string' },
                                  url: { type: 'string' }
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            },
            422: {
              description: 'Validation error'
            }
          }
        }
      },
      '/api/public/missed-call-loss': {
        post: {
          operationId: 'estimate_missed_call_loss',
          summary: 'Estimate monthly and annual missed-call revenue loss.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: PUBLIC_TOOL_DEFINITIONS[1].inputSchema
              },
              'application/x-www-form-urlencoded': {
                schema: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['callsPerWeek', 'avgOrderValue', 'missedCallRate'],
                  properties: {
                    callsPerWeek: { type: 'number' },
                    avgOrderValue: { type: 'number' },
                    missedCallRate: { type: 'number' }
                  }
                }
              }
            }
          },
          responses: {
            200: {
              description: 'Missed-call loss estimate',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    additionalProperties: false,
                    required: [
                      'callsPerWeek',
                      'avgOrderValue',
                      'missedCallRate',
                      'missedCallsPerMonth',
                      'monthlyLoss',
                      'annualLoss',
                      'methodology'
                    ],
                    properties: {
                      callsPerWeek: { type: 'number' },
                      avgOrderValue: { type: 'number' },
                      missedCallRate: { type: 'number' },
                      missedCallsPerMonth: { type: 'number' },
                      monthlyLoss: { type: 'number' },
                      annualLoss: { type: 'number' },
                      methodology: { type: 'string' }
                    }
                  }
                }
              }
            },
            422: {
              description: 'Validation error'
            }
          }
        }
      }
    }
  };
}

export function buildStaticProtocolDocuments(baseUrl) {
  const agentCard = buildAgentCard(baseUrl);
  const mcpCard = buildMcpServerCard(baseUrl);

  return {
    '/openapi.json': JSON.stringify(buildOpenApiDocument(baseUrl), null, 2),
    '/.well-known/webmcp.json': JSON.stringify(buildWebMcpDocument(baseUrl), null, 2),
    '/.well-known/agent.json': JSON.stringify(agentCard, null, 2),
    '/.well-known/agent-card.json': JSON.stringify(agentCard, null, 2),
    '/.well-known/agents.json': JSON.stringify(buildAgentsDirectory(baseUrl), null, 2),
    '/.well-known/mcp.json': JSON.stringify(mcpCard, null, 2),
    '/.well-known/mcp/server-card.json': JSON.stringify(mcpCard, null, 2)
  };
}

export function buildLlmsFullText(baseUrl, manifest, resourceCatalog) {
  const routeLines = resourceCatalog.map((resource) => {
    const absoluteUrl = `${baseUrl}${resource.path}`;
    const markdownUrl = resource.path === '/' ? `${baseUrl}/` : absoluteUrl;

    return [
      `- ${resource.title}`,
      `  URL: ${absoluteUrl}`,
      `  Markdown: request ${markdownUrl} with Accept: text/markdown`,
      `  Summary: ${resource.summary}`
    ].join('\n');
  }).join('\n');

  return [
    `# ${BRAND_NAME}`,
    '',
    SITE_DESCRIPTION,
    '',
    '## Public read-only tools',
    ...PUBLIC_TOOL_DEFINITIONS.map((tool) => `- ${tool.name}: ${tool.description} (${tool.transport.method} ${baseUrl}${tool.transport.path})`),
    '',
    `OpenAPI: ${baseUrl}/openapi.json`,
    `WebMCP: ${baseUrl}/.well-known/webmcp.json`,
    `A2A agent card: ${baseUrl}/.well-known/agent.json`,
    `Current A2A card path: ${baseUrl}/.well-known/agent-card.json`,
    `MCP server card: ${baseUrl}/.well-known/mcp.json`,
    '',
    '## Route inventory',
    routeLines,
    '',
    `Generated from ${Object.keys(manifest.routes).length} public routes.`
  ].join('\n');
}

export function routeMarkdownFilename(routePath) {
  return routePath === '/' ? 'index.md' : `${routePath.replace(/^\//, '')}/index.md`;
}

export function buildPublicApiError(message) {
  return {
    error: message
  };
}

export function buildMcpToolList() {
  return PUBLIC_TOOL_DEFINITIONS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations
  }));
}

export function buildMcpInitializeResult() {
  return {
    protocolVersion: MCP_PROTOCOL_VERSION,
    serverInfo: {
      name: 'settro-public-mcp',
      title: `${BRAND_NAME} Public MCP Server`,
      version: PUBLIC_API_VERSION
    },
    capabilities: {
      tools: {
        listChanged: false
      }
    }
  };
}

export function callPublicTool(resourceCatalog, toolName, argumentsObject) {
  if (toolName === 'recommend_settro_resource') {
    return recommendSettroResources(resourceCatalog, argumentsObject ?? {});
  }

  if (toolName === 'estimate_missed_call_loss') {
    return estimateMissedCallLoss(argumentsObject ?? {});
  }

  throw new Error(`Unknown tool: ${toolName}`);
}

export function buildMcpToolResult(result) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(result)
      }
    ]
  };
}

export function buildResourceSlug(value) {
  return slugify(value);
}
