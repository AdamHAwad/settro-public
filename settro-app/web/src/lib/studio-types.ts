export interface OverlayStyle {
  position: "bottom-center" | "center" | "top-center";
  fontSize: number;
  textColor: string;
  backgroundColor: string;
  backgroundOpacity: number;
  maxWidthPercent: number;
  paddingX: number;
  paddingY: number;
  bottomOffset: number;
}

export interface StudioStoryboardShot {
  shot_id: string;
  target_duration_seconds: number;
  intent: string;
  camera: string;
  motion: string;
  transition_to_next?: {
    type: "hard_cut" | "dissolve";
    duration_ms: number;
  } | null;
  textlessness_priority?: "strict";
}

export interface StudioStoryboardPlan {
  template_id: string;
  attempt: number;
  total_duration_seconds: number;
  prompt_recipe_version?: string;
  psychology_objective?: string;
  evidence_priority?: string[];
  risk_flags?: string[];
  prepared_input_path?: string | null;
  single_task_submission?: {
    prompt: string;
    duration_seconds: number;
    aspect_ratio: string;
    resolution?: string;
    generate_audio: boolean;
  } | null;
  shots: StudioStoryboardShot[];
  current_phase?: string;
  current_shot_index?: number;
  current_shot_count?: number;
}

export interface StudioQcFrameSample {
  shot_id: string;
  shot_index: number;
  sample_percent: number;
  time_seconds: number;
  detected_text: string;
  readable_text_detected: boolean;
}

export interface StudioQcReport {
  classifier: "ffmpeg_ocr" | "ffmpeg_ocr_skipped";
  retry_attempted: boolean;
  text_qa_skipped?: boolean;
  detected_text: boolean;
  sample_count: number;
  samples: StudioQcFrameSample[];
  warnings?: Array<{
    shot_id: string;
    shot_index: number;
    code: string;
  }>;
}

export type StudioAgentStatus =
  | "idle"
  | "analyzing"
  | "collecting"
  | "ready_to_generate"
  | "generating"
  | "post_generate";

export interface StudioImageAnalysis {
  subject_name: string;
  dish_type: string;
  cuisine_clues: string[];
  texture_signals: string[];
  plausible_motion_moments: string[];
  plating_style: string;
  visual_risks: string[];
  confidence: number;
  summary: string;
}

export interface StudioShotBeat {
  beat_id: string;
  start_sec: number;
  end_sec: number;
  intent: string;
  camera: string;
  motion: string;
  sensory_goal: string;
  conversion_role: string;
}

export interface StudioTrendSignals {
  cache_key: string | null;
  retrieval_mode: string;
  signals: string[];
  notes: string[];
}

export interface TrendSnapshot {
  source: "live" | "cache" | "internal";
  patterns: string[];
  notes: string[];
  queried_at: string;
  research_used: boolean;
}

export interface ConstraintDecision {
  instruction: string;
  status: "preserved" | "modified" | "translated" | "rejected";
  reason: string;
}

export interface UserIntentContract {
  intent_summary: string;
  explicit_wants: string[];
  explicit_avoids: string[];
  inferred_preferences: string[];
  uncertain_inferences: string[];
  constraint_decisions: ConstraintDecision[];
}

export interface CreativeConcept {
  id: string;
  label: string;
  summary: string;
  hook_strategy: string;
  pacing_profile: string;
  production_style: string;
  platform_emphasis: string;
  conversion_emphasis: string;
  sensory_emphasis: string;
  why_this_concept: string;
}

export interface StudioAgentMemoryV2 {
  prior_projects: Array<{
    project_id: string;
    title: string;
    prompt_title: string | null;
    concept_summary: string;
    selected_concept_id: string | null;
    selected_concept_label: string | null;
    selected_creative_mode: string | null;
    status: string;
    updated_at: string | null;
    last_generation_status: string | null;
    last_generation_completed_at: string | null;
    publication_outcomes: Array<{
      channel: string;
      status: string;
      permalink?: string | null;
    }>;
  }>;
}

export interface PerformancePrior {
  kind: string;
  signal: string;
  confidence: "low" | "medium" | "high";
  source_project_ids: string[];
}

export interface PolicyProfile {
  hands_only: boolean;
  partial_human_ok: boolean;
  bite_mouth_only: boolean;
  unidentifiable_diner_ok: boolean;
  faces_allowed: boolean;
}

export interface SeedanceDirectionFields {
  latest_direction: string;
  pacing: string;
  bite_human_framing?: string | null;
  realism_lock: string;
  end_state_requirement: string;
  brand_tone_pressure?: string | null;
  camera_preference?: string | null;
  realism_requested?: boolean;
  primary_motion_motif?: string | null;
  human_interaction_mode?: "none" | "hands_only" | "mouth_only" | null;
  visible_cause_rule?: string | null;
}

export interface SeedanceCanonBeat {
  beat_id: string;
  start_sec: number;
  end_sec: number;
  action: string;
  shot_type?: string;
  camera: string;
  motion: string;
  style: string;
  sensory_goal: string;
  audio_cue?: string;
  continuity_note?: string;
  actor_visibility?: "none" | "hands_only" | "mouth_only";
  visible_cause?: string;
  state_anchor?: string;
  conversion_role: string;
  critical?: boolean;
}

export interface SeedancePlanningCanon {
  compiler_version: string;
  planner_version?: string;
  clip_mode: "single_clip_image_to_video";
  first_frame_binding: string;
  optimization_policy?: string;
  creative_mode?: string;
  restaurant_context?: string;
  subject: {
    name: string;
    dish_type: string;
    plating_style: string;
    restaurant_name?: string | null;
    texture_signals?: string[];
  };
  continuity_locks?: string[];
  realism_locks?: string[];
  action_arc: {
    summary: string;
    hook?: string;
    pacing: string;
    goal?: string;
    bite_human_framing?: string | null;
    realism_lock?: string | null;
    end_state_requirement?: string | null;
  };
  camera_language?: string;
  style_language?: string;
  audio_direction?: string;
  brief: {
    optimization_policy: string;
    creative_mode: string;
    restaurant_context: string;
    business_objective: string;
    production_target: string;
    expansion_policy: string;
    trend_translation: string[];
  };
  camera_plan: {
    opening: string;
    movement: string;
    finish: string;
    writing_policy: string;
  };
  style: {
    visual_finish: string;
    realism_lock?: string | null;
    brand_tone_pressure?: string | null;
    production_style?: string | null;
  };
  motion_intensity: "low" | "medium" | "high";
  hard_locks: string[];
  beats: SeedanceCanonBeat[];
  end_state: string;
  audio: string;
  escalation_level: 1 | 2 | 3;
  render_strategy: string;
  primary_motion_motif?: string;
  human_interaction_mode?: "none" | "hands_only" | "mouth_only";
  visible_cause_rule?: string;
  constraint_audit?: ConstraintDecision[];
  direction_fields?: SeedanceDirectionFields | null;
  needs_clarification?: boolean;
  clarification_reason?: string | null;
}

export interface GenerationPackage {
  compiler_version?: string;
  planner_version?: string;
  render_strategy?: string;
  main_prompt: string;
  negative_constraints: string[];
  continuity_constraints: string[];
  caption_direction: string;
  hook_strategy: string;
  posting_angle: string;
  why_this_concept: string;
}

export interface StudioCreativePackage {
  optimization_policy: string;
  selected_creative_mode: string | null;
  selected_creative_mode_id?: string | null;
  schema_version?: string;
  user_intent_contract?: UserIntentContract | null;
  project_memory?: StudioAgentMemoryV2 | null;
  performance_priors?: PerformancePrior[];
  trend_snapshot?: TrendSnapshot | null;
  candidate_concepts?: CreativeConcept[];
  selected_concept?: CreativeConcept | null;
  seedance_planning_canon?: SeedancePlanningCanon | null;
  generation_package?: GenerationPackage | null;
  constraint_audit?: ConstraintDecision[];
  policy_profile?: PolicyProfile | null;
  capability_notes?: string[];
  capability_flags?: {
    performance_data_available: boolean;
    trend_research_available: boolean;
    meta_insights_available: boolean;
  };
  restaurant_context_summary: string;
  image_analysis: StudioImageAnalysis | null;
  trend_signals: StudioTrendSignals | null;
  question_answers: Record<string, string>;
  concept_summary: string;
  shot_plan: StudioShotBeat[];
  seedance_prompt: string;
  caption_draft: string;
  caption_suggestions?: string[] | null;
  overlay_headline_draft: string;
  overlay_supporting_draft: string;
  music_direction: string;
  ready_to_generate: boolean;
}

export interface StudioAgentMessage {
  id: string;
  project_id: string;
  restaurant_id: string;
  role: "assistant" | "user" | "system";
  message_type: "message" | "status" | "action";
  content: string;
  chips?: string[] | null;
  question_id?: string | null;
  action_id?: string | null;
  action_label?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

export interface StudioGeneration {
  id: string;
  project_id: string;
  restaurant_id: string;
  provider: string;
  model_alias: "seedance_latest" | "kling_latest";
  resolved_model_id: string;
  external_task_id: string | null;
  provider_task_ids?: Array<{
    shot_id: string;
    shot_index: number;
    provider?: string | null;
    attempt_kind?: "primary" | "fallback" | null;
    attempt_index?: number | null;
    external_task_id: string;
    resolved_model_id: string;
    status?: string;
    submitted_at?: string | null;
    terminal_at?: string | null;
    terminal_status?: string | null;
    fallback_reason?: string | null;
  }> | null;
  status: "queued" | "submitted" | "processing" | "succeeded" | "failed" | "timed_out";
  source_video_path: string | null;
  prompt_recipe_version?: string | null;
  psychology_objective?: string | null;
  risk_flags?: string[] | null;
  storyboard_plan?: StudioStoryboardPlan | null;
  qc_report?: StudioQcReport | null;
  failure_code: string | null;
  failure_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  source_video_url?: string | null;
}

export interface StudioGenerationProgress {
  fraction: number;
  percent: number;
  seconds_remaining: number;
  estimated_completion_at: string;
  source: "historical_phase_model";
  confidence: "low" | "medium" | "high";
  sample_count: number;
  calculated_at: string;
}

export interface StudioPublication {
  id: string;
  project_id: string;
  restaurant_id: string;
  channel: "instagram" | "facebook";
  status: "queued" | "processing" | "succeeded" | "failed";
  overlay_video_path: string | null;
  platform_media_id: string | null;
  platform_post_id: string | null;
  platform_permalink?: string | null;
  failure_code: string | null;
  failure_message: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface StudioWebsiteCandidate {
  url: string;
  kind: "food" | "fallback";
  label: "Food" | "Fallback";
}

export interface StudioProject {
  id: string;
  restaurant_id: string;
  created_by: string;
  title_override?: string | null;
  input_image_path: string;
  prompt?: string;
  template_id: string;
  caption: string;
  overlay_text: string;
  overlay_style: OverlayStyle;
  selected_channels: Array<"instagram" | "facebook">;
  status: "draft" | "generating" | "ready" | "failed" | "publishing" | "published";
  agent_status?: StudioAgentStatus;
  agent_error_code?: string | null;
  agent_error_message?: string | null;
  agent_error_retryable?: boolean | null;
  agent_status_updated_at?: string | null;
  creative_package?: StudioCreativePackage | null;
  source_context_snapshot?: Record<string, unknown> | null;
  entry_image_source?: string | null;
  agent_messages?: StudioAgentMessage[];
  last_generation_id: string | null;
  created_at: string;
  updated_at: string;
  last_generation?: StudioGeneration | null;
  generation_progress?: StudioGenerationProgress | null;
  publications?: StudioPublication[];
  input_image_url?: string | null;
  preview_video_url?: string | null;
  website_url?: string | null;
  website_candidates?: StudioWebsiteCandidate[];
  website_scan_summary?: Record<string, unknown> | null;
  channel_connections?: {
    instagram: boolean;
    facebook: boolean;
  };
}

export interface StudioQuotaState {
  weeklyCap: number;
  used: number;
  remaining: number;
  resetAt: string;
  plan: string | null | undefined;
}
