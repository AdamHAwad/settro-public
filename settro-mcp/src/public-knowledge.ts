import type { RouteDefinition, RouteId } from "./types.js";

export const STARTING_AT_USD = 29;
export const WEEKS_PER_MONTH = 4.33;
export const DEFAULT_AVERAGE_ORDER_VALUE_USD = 35;
export const DEFAULT_MISSED_CALL_RATE_PERCENT = 40;

export const SUPPORTED_POS_SYSTEMS = ["square", "clover"] as const;
export const SUPPORTED_CHANNELS = [
  "phone",
  "sms",
  "instagram_dm",
  "facebook_messenger",
] as const;

export const PUBLIC_WORKFLOW_CLAIMS = [
  "Settro texts back missed callers.",
  "Settro supports direct ordering by text message.",
  "Settro supports direct ordering from Instagram messages and Facebook Messenger.",
  "Settro keeps the workflow anchored to Square or Clover.",
  "Settro uses month-to-month pricing starting at $29 per month.",
] as const;

export const ROUTE_MAP: Record<RouteId, RouteDefinition> = {
  calculator: {
    label: "Use the revenue calculator",
    path: "/calculator",
    target: "landing",
  },
  demo_request: {
    label: "Request a demo",
    path: "/demo-request",
    target: "app",
  },
  square_solution: {
    label: "See the Square workflow",
    path: "/square-online-ordering-for-restaurants",
    target: "landing",
  },
  clover_solution: {
    label: "See the Clover workflow",
    path: "/clover-online-ordering-for-restaurants",
    target: "landing",
  },
  missed_call_solution: {
    label: "See missed-call recovery",
    path: "/missed-call-text-back-software-for-restaurants",
    target: "landing",
  },
  social_solution: {
    label: "See social ordering",
    path: "/social-media-ordering-for-restaurants",
    target: "landing",
  },
  playbook: {
    label: "Read the social ordering playbook",
    path: "/restaurant-social-ordering-playbook",
    target: "landing",
  },
};
