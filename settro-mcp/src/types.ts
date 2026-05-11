export const ANSWER_VERSION = "v1" as const;
export const MCP_SERVER_ID = "settro_sales_team" as const;

export type ToolName =
  | "estimate_missed_call_loss"
  | "compare_direct_order_recovery_options"
  | "assess_social_ordering_readiness"
  | "generate_settro_fit_summary";

export type RouteId =
  | "calculator"
  | "demo_request"
  | "square_solution"
  | "clover_solution"
  | "missed_call_solution"
  | "social_solution"
  | "playbook";

export interface ToolLink {
  route_id: RouteId;
  cta_kind: RouteId;
  placement: "primary" | "secondary";
  label: string;
  href: string;
}

export interface ToolResponseShape {
  run_id: string;
  answer_version: typeof ANSWER_VERSION;
  content: string;
  caveats: string[];
  links: ToolLink[];
}

export interface RedirectTokenPayload {
  tool: ToolName;
  run_id: string;
  route_id: RouteId;
  cta_kind: RouteId;
  issued_at: string;
  expires_at: string;
}

export interface RouteDefinition {
  label: string;
  path: string;
  target: "landing" | "app";
}

export interface ServiceConfig {
  port: number;
  baseUrl: string;
  landingBaseUrl: string;
  appBaseUrl: string;
  attributionSecret: string;
  ga4MeasurementId: string | null;
  ga4ApiSecret: string | null;
  toolTimeoutMs: number;
  redirectTtlSeconds: number;
}

export interface RequestLogContext {
  requestId: string;
  tool: ToolName | "tools/list" | null;
  runId: string | null;
  ipHash: string;
  userAgentHash: string;
  startedAt: number;
  status: "ok" | "error" | "rate_limited";
}

export interface ToolExecutionContext {
  config: ServiceConfig;
  requestLog: RequestLogContext;
  now: Date;
  createRedirectLink: (
    tool: ToolName,
    routeId: RouteId,
    placement: "primary" | "secondary"
  ) => ToolLink;
}
