export const AI_EMPLOYEE_REQUEST_ID_HEADER = "x-request-id";
export const AI_EMPLOYEE_ANALYSIS_TIMEFRAME = "1m";
export const AI_EMPLOYEE_ANALYSIS_WINDOW_LABEL = "Last month";
export const AI_EMPLOYEE_ACTIVE_PLAYBOOK = "overview_signal_summary";

export type AiEmployeeRunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export type AiEmployeeRecommendationStatus =
  | "active"
  | "dismissed"
  | "accepted"
  | "archived";

export type AiEmployeeApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "expired"
  | "cancelled";

export type AiEmployeeActionLogType =
  | "run_completed"
  | "run_failed"
  | "recommendation_dismissed"
  | "approval_requested"
  | "approval_decided"
  | "approval_decision"
  | "chat_reply";

export type AiEmployeeSignalTone =
  | "positive"
  | "warning"
  | "blocked"
  | "neutral";

export interface AiEmployeeEvidenceItem {
  source_label: string;
  source_ref: string;
  metric: string;
  value: string;
  time_window: string;
  freshness_at: string | null;
  note?: string | null;
  memory_id?: string | null;
}

export interface AiEmployeePerformanceSignal {
  id: string;
  label: string;
  value: string;
  detail: string;
  tone: AiEmployeeSignalTone;
  source_ref: string;
}

export interface AiEmployeeRecommendationAction {
  label: string;
  kind: "link" | "dismiss" | "chat";
  href?: string | null;
}

export interface AiEmployeeRecommendationItem {
  id: string;
  run_id: string;
  recommendation_type: string;
  title: string;
  reason: string;
  status: AiEmployeeRecommendationStatus;
  priority_score: number;
  created_at: string;
  acted_at: string | null;
  why_prompt: string;
  related_href: string | null;
  evidence: AiEmployeeEvidenceItem[];
  proposed_actions: AiEmployeeRecommendationAction[];
}

export interface AiEmployeeApprovalItem {
  id: string;
  source_run_id: string | null;
  approval_type: string;
  title: string;
  summary: string;
  status: AiEmployeeApprovalStatus;
  requested_channels: string[];
  expires_at: string | null;
  acted_at: string | null;
}

export interface AiEmployeeActionHistoryItem {
  id: string;
  run_id: string | null;
  entry_type: AiEmployeeActionLogType | string;
  title: string;
  summary: string;
  created_at: string;
  metadata: Record<string, unknown>;
}

export interface AiEmployeeRunSummary {
  id: string;
  request_id: string;
  run_type: string;
  trigger_source: string;
  status: AiEmployeeRunStatus;
  goal_summary: string | null;
  model_provider: string;
  model_name: string;
  started_at: string;
  completed_at: string | null;
  error_code: string | null;
  error_message: string | null;
  recommendation_count: number;
  consulted_knowledge_sources: string[];
}

export interface AiEmployeeStatusStrip {
  phase_label: string;
  latest_run_state: string;
  latest_run_status: AiEmployeeRunStatus | null;
  latest_run_at: string | null;
  analysis_window_label: string;
  request_id: string | null;
}

export interface AiEmployeeChatBootstrap {
  intro: string;
  suggestions: string[];
}

export interface AiEmployeeConsolePayload {
  status_strip: AiEmployeeStatusStrip;
  recommendations: AiEmployeeRecommendationItem[];
  pending_approvals: AiEmployeeApprovalItem[];
  performance_signals: AiEmployeePerformanceSignal[];
  action_history: AiEmployeeActionHistoryItem[];
  latest_run: AiEmployeeRunSummary | null;
  chat_bootstrap: AiEmployeeChatBootstrap;
  request_id: string;
}

export interface AiEmployeeRunResult {
  run_id: string;
  request_id: string;
  status: AiEmployeeRunStatus;
  recommendations: AiEmployeeRecommendationItem[];
  performance_signals: AiEmployeePerformanceSignal[];
  consulted_knowledge_sources: string[];
}

export interface AiEmployeeRunDetailPayload {
  run: AiEmployeeRunSummary;
  recommendations: AiEmployeeRecommendationItem[];
  action_history: AiEmployeeActionHistoryItem[];
  request_id: string;
}

export interface AiEmployeeChatResponse {
  reply: string;
  request_id: string;
  run_id?: string | null;
  created_run?: boolean;
  provenance: string[];
}

export interface AiEmployeeRestaurantContext {
  userId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantTimeZone: string;
  subscriptionPlan: string | null;
  facebookConnected: boolean;
  instagramConnected: boolean;
}

export interface AiEmployeeSignalBundle {
  performanceSignals: AiEmployeePerformanceSignal[];
  observations: AiEmployeeObservation[];
}

export interface AiEmployeeObservation {
  id: string;
  recommendation_type: string;
  title: string;
  reason: string;
  priority_score: number;
  related_href: string | null;
  why_prompt: string;
  evidence: AiEmployeeEvidenceItem[];
  proposed_actions: AiEmployeeRecommendationAction[];
}
