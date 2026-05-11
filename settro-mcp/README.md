# Settro MCP

Public, deterministic, read-only MCP service for Settro prospect questions.

## Constraints

- No LLM calls.
- No database reads.
- No customer-specific answers.
- No arbitrary remote URL fetching.
- Rate-limited Streamable HTTP MCP endpoint.
- Signed redirect attribution links for outbound CTAs.

## Endpoints

- `POST /mcp` - MCP Streamable HTTP endpoint.
- `GET /mcp` - returns method-not-allowed JSON-RPC response.
- `GET /healthz` - health check.
- `GET /server.json` - MCP server metadata.
- `GET /c/:token` - signed attribution redirect.
- `GET /` - public HTML overview.

## Tools

- `estimate_missed_call_loss`
- `compare_direct_order_recovery_options`
- `assess_social_ordering_readiness`
- `generate_settro_fit_summary`

Tool logic lives in `src/tools.ts`. Public constants live in `src/public-knowledge.ts`.

## Run

```bash
npm install
npm run dev
```

## Validate

```bash
npm run build
npm test
```
