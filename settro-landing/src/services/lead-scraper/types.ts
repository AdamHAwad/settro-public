import { z } from 'zod';

// ----------------------------------------------------------------------
// 1. Output Schema (Strict n8n Compliance)
// ----------------------------------------------------------------------

export const N8nLeadSchema = z.object({
  // Decision Maker
  first_name: z.string().default(''),
  last_name: z.string().default(''),
  email: z.string().email(), // Must be a valid email structure
  email_status: z.literal('verified'), // Strict requirement
  contact_headline: z.string().default(''),
  
  // Business Details
  company_name: z.string(),
  company_website_url: z.string().url(), // Must be a valid URL
  contact_formatted_address: z.string().default(''),
  company_phone: z.string().default(''),
  
  // Optional / Bonus Fields
  lead_quality_score: z.number().min(0).max(100).optional(),
  ordering_provider: z.string().optional(),
  latest_positive_review: z.string().optional(),
});

export type N8nLead = z.infer<typeof N8nLeadSchema>;


// ----------------------------------------------------------------------
// 2. Internal Pipeline Types
// ----------------------------------------------------------------------

export type EmailStatus = 'verified' | 'catch-all' | 'risky' | 'unknown' | 'invalid';

export interface RawLeadCandidate {
  // Source Data (e.g., from Google Places)
  source_id: string; // place_id
  company_name: string;
  address: string;
  phone: string;
  website_url: string;
  reviews_count?: number;
  rating?: number;
  types?: string[];
  
  // Enriched Data (Mutable during pipeline)
  decision_maker?: {
    first_name: string;
    last_name: string;
    full_name: string;
    email: string;
    email_status: EmailStatus;
    headline: string;
    linkedin_url?: string;
  };
  
  metadata?: {
    ordering_system?: string;
    busy_factor?: number; // 0-100
    cuisine?: string;
    latest_review_text?: string;
  };
  
  score?: number;
  tier?: 'A' | 'B' | 'F';
}

export interface ScraperConfig {
  target_location: {
    lat: number;
    lng: number;
    radius_meters: number;
  };
  keywords: string[]; // e.g., ["pizza", "sushi"]
  max_results: number;
}
