// Core domain types for Settro

export type ConversationState =
  | 'prospect'
  | 'qualifying'
  | 'booking_offered'
  | 'booked'
  | 'disqualified'
  | 'nurture';

export type ConversationPhase =
  | 'opening'              // Initial contact, get permission
  | 'discovery'            // Asking discovery questions (70% of convo)
  | 'challenge'            // Challenging to test commitment
  | 'decision_required'    // Must qualify or disqualify
  | 'offering'             // Pitching the call
  | 'booking'              // Getting them scheduled
  | 'disqualified';        // Not a fit, exiting gracefully

export type MessageSender = 'user' | 'bot' | 'human';

export type AnalyticsEventType =
  | 'conversation_started'
  | 'qualified'
  | 'booking_offered'
  | 'booked'
  | 'confirmed'
  | 'no_show'
  | 'attended'
  | 'disqualified'
  | 'human_takeover'
  | 'closed_deal';

export interface Client {
  id: string;
  user_id?: string; // Links to Supabase auth.users
  instagram_id: string;
  instagram_scoped_user_id?: string;
  instagram_username: string;
  page_id?: string;
  facebook_page_id?: string;
  access_token: string; // Encrypted
  access_token_expires_at?: Date;
  long_lived_token?: string; // Long-lived Instagram access token
  instagram_account_id?: string; // Instagram account ID for API calls
  token_expires_at?: Date;
  token_last_refreshed_at?: Date;
  calendly_link?: string;
  calendly_api_key?: string; // Encrypted
  offer_name?: string;
  time_zone: string;
  settings: ClientSettings;
  onboarding_completed_at?: Date; // When user completed onboarding wizard
  created_at: Date;
  updated_at: Date;
  is_active: boolean;
}

export interface ClientSettings {
  // AI-Extracted Offering Data
  offering_type?: string; // e.g., "Italian", "Pizza", "Fine Dining"
  offer_description?: string; // Detailed description
  target_audience?: string; // Who this is for
  price_range?: string; // e.g., "$497", "$1000-$5000"
  testimonials?: string[]; // Array of testimonial quotes
  key_benefits?: string[]; // Main value propositions

  // Manual Configuration
  qualification_questions?: string[];
  disqualification_criteria?: string[];
  custom_greeting?: string;
  brand_voice_guidelines?: string;
  max_messages_per_day?: number;
  booking_link?: string; // Calendly or other booking link

  // AI Confidence Scores (0-1)
  confidence_scores?: {
    offer_name?: number;
    offer_description?: number;
    target_audience?: number;
    price_range?: number;
    overall?: number;
  };

  // Source URLs (for re-parsing if needed)
  source_urls?: string[];
  last_ai_extraction_at?: string; // ISO timestamp
}

export interface Contact {
  id: string;
  client_id: string;
  instagram_user_id: string;
  username?: string;
  full_name?: string;
  profile_picture_url?: string;
  language: string;
  state: ConversationState;
  lead_score: number;
  attributes: ContactAttributes;
  conversation_metadata?: ConversationMetadata;  // Phase-aware tracking
  thread_id?: string;
  human_owner?: string;
  last_message_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface ContactAttributes {
  email?: string;
  phone?: string;
  goal?: string;
  budget?: string;
  timeline?: string;
  current_situation?: string;
  pain_points?: string[];
  objections_raised?: string[];
  [key: string]: unknown;
}

// Phase-Aware Conversation Tracking
export interface DiscoveryChecklist {
  current_situation: boolean;  // What they do now
  desired_outcome: boolean;    // Their goal
  timeline: boolean;           // How long they've wanted this
  obstacles_tried: boolean;    // What they've tried before
  urgency: boolean;            // Why now vs later
  resources: boolean;          // Financial qualification
}

export interface QualificationSignals {
  positive: string[];  // e.g., "has budget", "has urgency", "decision maker"
  negative: string[];  // e.g., "tire kicker", "no budget", "no timeline"
  score: number;       // -10 to +10
}

export interface ConversationMetadata {
  phase: ConversationPhase;
  discovery_checklist: DiscoveryChecklist;
  qualification_signals: QualificationSignals;
  message_count: number;
  last_phase_transition_at?: Date;
  phase_history?: Array<{ phase: ConversationPhase; timestamp: Date }>;
}

export interface Message {
  id: string;
  contact_id: string;
  sender: MessageSender;
  text: string;
  instagram_message_id?: string;
  timestamp: Date;
  metadata: Record<string, unknown>;
}

export interface Booking {
  id: string;
  contact_id: string;
  client_id: string;
  scheduled_at: Date;
  calendly_event_id?: string;
  confirmed: boolean;
  attended?: boolean;
  reminder_sent_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface Subscription {
  id: string;
  client_id: string;
  polar_customer_id: string;
  polar_subscription_id: string;
  plan_name: 'trial' | 'starter' | 'growth' | 'scale' | 'enterprise';
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'paused';
  message_limit: number;
  messages_used_current_period: number;
  period_start: Date;
  period_end: Date;
  cancel_at_period_end: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface AnalyticsEvent {
  id: string;
  client_id: string;
  contact_id?: string;
  event_type: AnalyticsEventType;
  event_data: Record<string, unknown>;
  created_at: Date;
}

export interface AuditLog {
  id: string;
  client_id?: string;
  contact_id?: string;
  event_type: string;
  details: Record<string, unknown>;
  created_at: Date;
}

export interface ObjectionTemplate {
  id: string;
  client_id?: string;
  key: string;
  objection_text?: string; // The text of the objection being addressed
  response_template: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

// Instagram Graph API Types
export interface InstagramWebhookEntry {
  id: string;
  time: number;
  messaging?: InstagramMessagingEvent[];
}

export interface InstagramMessagingEvent {
  sender: { id: string };
  recipient: { id: string };
  timestamp: number;
  message?: {
    mid: string;
    text?: string;
    attachments?: unknown[];
  };
}

export interface InstagramWebhookPayload {
  object: 'instagram';
  entry: InstagramWebhookEntry[];
}

// Calendly Webhook Types
export interface CalendlyWebhookPayload {
  event: string;
  payload: {
    event_type: {
      uuid: string;
      kind: string;
      name: string;
    };
    event: {
      uuid: string;
      start_time: string;
      end_time: string;
      status: string;
    };
    invitee: {
      uuid: string;
      email: string;
      name: string;
      custom_questions_answers?: Array<{
        question: string;
        answer: string;
      }>;
    };
  };
}

// State Machine Types
export interface StateTransition {
  from: ConversationState;
  to: ConversationState;
  condition?: (contact: Contact) => boolean;
  action?: (contact: Contact) => Promise<void>;
}

// LLM Types
export interface LLMPromptContext {
  contact: Contact;
  messages: Message[];
  client: Client;
  objection_templates?: ObjectionTemplate[];
}

export interface LLMResponse {
  message: string;  // The actual response text
  confidence: number;  // 0-1 confidence score
  suggested_actions?: string[];  // e.g., ['send_booking_link', 'mark_disqualified']
  metadata: {
    phase: ConversationPhase;
    discovery_checklist: DiscoveryChecklist;
    qualification_signals: QualificationSignals;
    message_count: number;
    last_phase_transition_at?: Date;
    phase_history?: Array<{ phase: ConversationPhase; timestamp: Date }>;
    [key: string]: any;  // Allow additional metadata
  };
  // Deprecated fields (for backward compatibility)
  text?: string;
  suggested_state?: ConversationState;
  suggested_phase?: ConversationPhase;
  lead_score_delta?: number;
  extracted_attributes?: Partial<ContactAttributes>;
  updated_discovery?: Partial<DiscoveryChecklist>;
  updated_signals?: Partial<QualificationSignals>;
  requires_human?: boolean;
}

// API Response Types
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  conversations?: T[]; // Alias for items (for backward compatibility)
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Rate Limiting Types
export interface RateLimitInfo {
  client_id: string;
  window_start: Date;
  message_count: number;
  limit: number;
  remaining: number;
  reset_at: Date;
}

// Simulator Types
export interface SimulatorSession {
  id: string;
  contact_id: string;
  client_config: Record<string, unknown>;
  created_at: Date;
  last_activity_at: Date;
  completed: boolean;
  conversion_event?: string | null; // 'booked' | 'disqualified' | null
  metadata: Record<string, unknown>;
}

// AI Wizard Types
export interface URLParseRequest {
  url: string;
  offering_type?: string; // Pre-selected by user in Step 2
}

export interface URLParseResponse {
  success: boolean;
  content?: string; // Raw page content (HTML converted to markdown)
  title?: string;
  error?: string;
}

export interface AIExtractionRequest {
  url: string;
  content: string; // Page content from URLParseResponse
  offering_type: string; // From Step 2
}

export interface AIExtractionResponse {
  success: boolean;
  extracted_data?: ExtractedOfferingData;
  conversational_summary?: string; // Friendly AI summary for Step 4
  error?: string;
}

export interface ExtractedOfferingData {
  offer_name: string;
  offer_description: string;
  target_audience: string;
  price_range: string;
  testimonials?: string[];
  key_benefits?: string[];
  booking_link?: string; // Calendly or other booking link if found
  confidence_scores: {
    offer_name: number; // 0-1
    offer_description: number;
    target_audience: number;
    price_range: number;
    booking_link?: number;
    overall: number;
  };
}

export interface SaveClientConfigRequest {
  offering_type: string;
  extracted_data: ExtractedOfferingData;
  source_url: string;
  user_id: string; // From Supabase auth
}

export interface SaveClientConfigResponse {
  success: boolean;
  client_id?: string;
  error?: string;
}

export interface LoadClientConfigResponse {
  success: boolean;
  client?: Client;
  error?: string;
}

// AI Wizard Correction Types
export interface CorrectionRequest {
  current_understanding: ExtractedOfferingData;
  user_correction: string; // What the user says is wrong
}

export interface CorrectionResponse {
  success: boolean;
  updated_data?: ExtractedOfferingData;
  conversational_summary?: string; // "Here's my updated understanding..."
  error?: string;
}
