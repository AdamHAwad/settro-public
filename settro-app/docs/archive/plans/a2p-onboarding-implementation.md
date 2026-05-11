# A2P 10DLC Onboarding Implementation Guide

> **Purpose:** Comprehensive task list and implementation guide for enhanced onboarding that collects A2P registration data, scrapes client websites, and auto-generates compliant landing pages.

---

## Table of Contents

1. [Overview](#overview)
2. [Phase 1: Database Schema Updates](#phase-1-database-schema-updates)
3. [Phase 2: Website Template Creation](#phase-2-website-template-creation)
4. [Phase 3: OpenRouter AI Integration](#phase-3-openrouter-ai-integration)
5. [Phase 4: Multi-Step Onboarding UI](#phase-4-multi-step-onboarding-ui)
6. [Phase 5: Website Generator Service](#phase-5-website-generator-service)
7. [Phase 6: Admin Dashboard Enhancements](#phase-6-admin-dashboard-enhancements)
8. [Phase 7: Generated Website Hosting](#phase-7-generated-website-hosting)
9. [Testing & QA](#testing--qa)

---

## Overview

### Goals
- Collect all A2P 10DLC registration requirements during onboarding (5-10 minutes)
- Scrape client's existing website to understand their brand voice and niche
- Auto-generate A2P-compliant landing pages with tailored copy
- Display all collected data and generated websites in admin dashboard for manual review
- **No auto-submission to Twilio** - admin manually submits after review

### Key Components
- **7-step onboarding form** (replaces current 2-step)
- **Website scraper** (via OpenRouter/GPT-4.1)
- **Template-based website generator** (using Basha Mediterranean as base)
- **Admin dashboard A2P section** (view/edit all data, preview generated sites)

---

## Phase 1: Database Schema Updates

### Status: [ ] Not Started

### Tasks

#### 1.1 Create Migration for A2P Fields
- [ ] Create new migration file: `supabase/migrations/xxx_add_a2p_fields.sql`

```sql
-- A2P Business Information
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS legal_business_name VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dba_name VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS ein VARCHAR(20);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS business_type VARCHAR(50); -- Corporation, LLC, Partnership, Sole Proprietorship, Non-profit
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS business_industry VARCHAR(50) DEFAULT 'FOOD_AND_BEVERAGE';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS company_type VARCHAR(20) DEFAULT 'private'; -- private, public
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS stock_exchange VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS stock_ticker VARCHAR(20);

-- Authorized Representative
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_first_name VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_last_name VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_email VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_phone VARCHAR(20);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_job_title VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rep_job_position VARCHAR(50); -- Owner, CEO, Director, VP, CFO, General Counsel, Other

-- Business Address
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS street_address VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS street_address_2 VARCHAR(255);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS state VARCHAR(2);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS zip_code VARCHAR(10);

-- Website & Branding (scraped from existing site)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS existing_website_url VARCHAR(500);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS scraped_brand_data JSONB; -- Store scraped info: cuisine type, brand voice, specialties, etc.
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS logo_url VARCHAR(500);

-- Generated Website
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS website_slug VARCHAR(100) UNIQUE;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_website_html TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_privacy_policy TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS generated_terms TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS website_generated_at TIMESTAMPTZ;

-- A2P Registration Tracking (for future auto-submission)
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS a2p_status VARCHAR(50) DEFAULT 'not_started';
-- Values: not_started, data_collected, website_generated, pending_review, submitted, approved, rejected
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_customer_profile_sid VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_brand_sid VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_campaign_sid VARCHAR(50);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS twilio_messaging_service_sid VARCHAR(50);

-- Onboarding Progress
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS onboarding_step INTEGER DEFAULT 1;
-- 1: Business Info, 2: Representative, 3: Address, 4: Operations, 5: Website Scrape, 6: Review, 7: Complete

-- Create index for website slug lookup
CREATE INDEX IF NOT EXISTS idx_restaurants_website_slug ON restaurants(website_slug);
```

#### 1.2 Apply Migration
- [ ] Run migration via Supabase CLI or dashboard

#### 1.3 Update TypeScript Types
- [ ] Update `web/src/types/database.ts` (if exists) or create type definitions

---

## Phase 2: Website Template Creation

### Status: [ ] Not Started

### Tasks

#### 2.1 Analyze Client Example Website
- [ ] Review `/Client Example Website (for you to turn into a template that can be perfectly tailored)/index.html`
- [ ] Identify all business-specific content to replace:
  - Business name: "Basha Mediterranean Eatery" (15 occurrences)
  - Cuisine type: "Mediterranean" (9 occurrences)
  - Phone number: "(585) 416-4052"
  - Address: "2900 Monroe Ave, Rochester New York 14618"
  - Business hours: "11AM to 8PM on Monday–Saturday and 11AM to 7PM on weekends"
  - Social media links (Facebook, Instagram, Yelp)
  - Logo image
  - Hero tagline
  - Map/location embed

#### 2.2 Create Template Structure
- [ ] Create directory: `src/templates/website/`
- [ ] Create template files:
  - `src/templates/website/index.html.template` - Main page with variables
  - `src/templates/website/privacy.html.template` - Privacy policy page
  - `src/templates/website/terms.html.template` - Terms of service page
  - `src/templates/website/sms-opt-in.html.template` - SMS opt-in disclosure section

#### 2.3 Define Template Variables
```javascript
// Template variables to replace
const TEMPLATE_VARIABLES = {
  // Basic Info
  '{{BUSINESS_NAME}}': 'legal_business_name or dba_name',
  '{{PHONE_NUMBER}}': 'primary_forward_number (formatted)',
  '{{PHONE_NUMBER_E164}}': 'primary_forward_number (E.164 for tel: links)',

  // Address
  '{{STREET_ADDRESS}}': 'street_address',
  '{{CITY}}': 'city',
  '{{STATE}}': 'state',
  '{{ZIP_CODE}}': 'zip_code',
  '{{FULL_ADDRESS}}': 'street_address, city, state zip_code',

  // Hours
  '{{BUSINESS_HOURS}}': 'Formatted from open_hours JSON',

  // Branding (AI-generated based on scraped data)
  '{{HERO_TAGLINE}}': 'AI-generated tagline',
  '{{CUISINE_TYPE}}': 'AI-determined cuisine type',
  '{{BUSINESS_DESCRIPTION}}': 'AI-generated description',
  '{{WELCOME_MESSAGE}}': 'AI-generated welcome text',

  // URLs
  '{{ORDERING_URL}}': 'ordering_url',
  '{{WEBSITE_URL}}': 'Generated site URL',
  '{{LOGO_URL}}': 'logo_url or default',

  // Social Media (optional)
  '{{FACEBOOK_URL}}': 'From scraped data or empty',
  '{{INSTAGRAM_URL}}': 'From scraped data or empty',
  '{{YELP_URL}}': 'From scraped data or empty',

  // Legal (static templates with business name)
  '{{CURRENT_YEAR}}': 'new Date().getFullYear()',
  '{{PRIVACY_POLICY_CONTENT}}': 'AI-generated privacy policy',
  '{{TERMS_CONTENT}}': 'AI-generated terms of service',

  // A2P Compliance
  '{{SMS_OPT_IN_DISCLOSURE}}': 'Standard A2P opt-in disclosure',
  '{{SMS_DATA_RATES_DISCLAIMER}}': '"Message and data rates may apply"',
  '{{SMS_OPT_OUT_INSTRUCTIONS}}': '"Reply STOP to unsubscribe"',
};
```

#### 2.4 Create Base Template Files
- [ ] Convert `index.html` to template with variables
- [ ] Create privacy policy template (A2P compliant)
- [ ] Create terms of service template
- [ ] Add SMS opt-in section (checkbox NOT pre-selected)
- [ ] Copy necessary CSS/fonts/images to template assets

---

## Phase 3: OpenRouter AI Integration

### Status: [ ] Not Started

### Tasks

#### 3.1 Set Up OpenRouter Client
- [ ] Add OpenRouter API key to environment variables: `OPENROUTER_API_KEY`
- [ ] Create service file: `src/services/openrouter.js`

```javascript
// src/services/openrouter.js
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MODEL = 'openai/gpt-4.1'; // or gpt-4-turbo

export async function generateCompletion(systemPrompt, userPrompt, options = {}) {
  const response = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.BASE_URL,
      'X-Title': 'Settro Website Generator',
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: options.temperature || 0.7,
      max_tokens: options.maxTokens || 2000,
    }),
  });

  const data = await response.json();
  return data.choices[0].message.content;
}
```

#### 3.2 Create Website Scraper Service
- [ ] Create file: `src/services/website-scraper.js`
- [ ] Implement functions:
  - `scrapeWebsite(url)` - Fetch and parse website HTML
  - `extractBrandData(html, businessName)` - Use AI to extract brand info
  - `determineCuisineType(html)` - Identify restaurant cuisine
  - `extractSocialLinks(html)` - Find social media URLs
  - `extractContactInfo(html)` - Find phone, address, hours

```javascript
// AI prompt for brand extraction
const BRAND_EXTRACTION_PROMPT = `
Analyze this restaurant website HTML and extract the following information in JSON format:
{
  "cuisineType": "e.g., Mediterranean, Italian, Pizza, Sushi, Mexican, etc.",
  "brandVoice": "e.g., casual, upscale, family-friendly, trendy, traditional",
  "specialties": ["list of signature dishes or menu highlights"],
  "uniqueSellingPoints": ["what makes this restaurant special"],
  "targetAudience": "who their customers are",
  "atmosphere": "description of restaurant vibe",
  "socialMediaLinks": {
    "facebook": "url or null",
    "instagram": "url or null",
    "yelp": "url or null",
    "twitter": "url or null"
  },
  "existingTagline": "any tagline found on site or null",
  "menuHighlights": ["notable menu items mentioned"],
  "priceRange": "budget, moderate, upscale, or unknown"
}
`;
```

#### 3.3 Create Copy Generator Service
- [ ] Create file: `src/services/copy-generator.js`
- [ ] Implement functions:
  - `generateHeroTagline(brandData, businessName)` - Create compelling tagline
  - `generateWelcomeMessage(brandData, businessName)` - Welcome text
  - `generateBusinessDescription(brandData, businessName)` - About text
  - `generatePrivacyPolicy(businessName, address, email)` - A2P compliant
  - `generateTermsOfService(businessName, address)` - A2P compliant

```javascript
// AI prompt for tagline generation
const TAGLINE_PROMPT = `
Generate a compelling, short tagline (max 10 words) for a {{cuisineType}} restaurant called "{{businessName}}".

Brand voice: {{brandVoice}}
Specialties: {{specialties}}
Unique selling points: {{uniqueSellingPoints}}

The tagline should:
- Be memorable and unique
- Reflect the restaurant's personality
- Appeal to their target audience
- NOT use generic phrases like "best in town"

Return ONLY the tagline, no quotes or explanation.
`;
```

---

## Phase 4: Multi-Step Onboarding UI

### Status: [ ] Not Started

### Tasks

#### 4.1 Create Onboarding Components
- [ ] Create directory: `web/src/components/onboarding/`
- [ ] Create step components:
  - `OnboardingProgress.tsx` - Progress indicator (7 steps)
  - `Step1BusinessInfo.tsx` - Legal name, EIN, business type
  - `Step2Representative.tsx` - Authorized rep details
  - `Step3Address.tsx` - Business address
  - `Step4Operations.tsx` - Phone, ordering URL, hours, timezone
  - `Step5WebsiteScrape.tsx` - Enter existing website URL, trigger scrape
  - `Step6Review.tsx` - Review all data, preview generated website
  - `Step7Complete.tsx` - Success, next steps

#### 4.2 Update Onboarding Page
- [ ] Rewrite `web/src/app/(auth)/onboarding/page.tsx`
- [ ] Implement step navigation (next, back, skip where allowed)
- [ ] Add form validation per step
- [ ] Save progress to database after each step
- [ ] Allow resuming from last completed step

#### 4.3 Create API Routes for Onboarding
- [ ] Create `web/src/app/api/onboarding/` directory
- [ ] Create endpoints:
  - `POST /api/onboarding/business-info` - Save step 1
  - `POST /api/onboarding/representative` - Save step 2
  - `POST /api/onboarding/address` - Save step 3
  - `POST /api/onboarding/operations` - Save step 4
  - `POST /api/onboarding/scrape-website` - Trigger website scrape
  - `POST /api/onboarding/generate-website` - Generate compliant site
  - `GET /api/onboarding/status` - Get current step and data

#### 4.4 Form Field Specifications

**Step 1: Business Information**
| Field | Type | Required | Validation |
|-------|------|----------|------------|
| legal_business_name | text | Yes | Min 2 chars, must match EIN letter |
| dba_name | text | No | Display name if different |
| ein | text | Yes | Format: XX-XXXXXXX (with mask) |
| business_type | select | Yes | Corporation, LLC, Partnership, Sole Proprietorship, Non-profit |
| company_type | radio | Yes | Private (default), Public |
| stock_exchange | text | Conditional | Required if Public |
| stock_ticker | text | Conditional | Required if Public |

**Step 2: Authorized Representative**
| Field | Type | Required | Validation |
|-------|------|----------|------------|
| rep_first_name | text | Yes | Min 1 char |
| rep_last_name | text | Yes | Min 1 char |
| rep_email | email | Yes | Valid email, non-disposable domain |
| rep_phone | tel | Yes | Valid US phone number |
| rep_job_title | text | Yes | Exact job title |
| rep_job_position | select | Yes | Owner, CEO, Director, VP, CFO, General Counsel, Other |

**Step 3: Business Address**
| Field | Type | Required | Validation |
|-------|------|----------|------------|
| street_address | text | Yes | Must include street number |
| street_address_2 | text | No | Suite, unit, etc. |
| city | text | Yes | Min 2 chars |
| state | select | Yes | US state dropdown (2-letter) |
| zip_code | text | Yes | 5 or 9 digit format |

**Step 4: Operations**
| Field | Type | Required | Validation |
|-------|------|----------|------------|
| primary_forward_number | tel | Yes | Valid 10-digit US number |
| ordering_url | url | Yes | Valid, accessible URL |
| timezone | select | Yes | US timezones |
| open_hours | custom | Yes | Hours picker per day |

**Step 5: Website Scrape**
| Field | Type | Required | Validation |
|-------|------|----------|------------|
| existing_website_url | url | Yes | Valid, accessible URL |
| (display scraped data for confirmation) |

**Step 6: Review**
| Field | Type | Required | Validation |
|-------|------|----------|------------|
| (read-only display of all data) |
| (preview of generated website) |
| confirmation_checkbox | checkbox | Yes | Must acknowledge accuracy |

---

## Phase 5: Website Generator Service

### Status: [ ] Not Started

### Tasks

#### 5.1 Create Generator Service
- [ ] Create file: `src/services/website-generator.js`
- [ ] Implement main function: `generateWebsite(restaurantId)`

```javascript
// src/services/website-generator.js
import { readFileSync } from 'fs';
import { join } from 'path';
import { generateCompletion } from './openrouter.js';
import { query } from '../db/pool.js';

export async function generateWebsite(restaurantId) {
  // 1. Fetch restaurant data
  const restaurant = await getRestaurantData(restaurantId);

  // 2. Load template
  const template = loadTemplate('index.html.template');

  // 3. Generate AI copy based on scraped brand data
  const generatedCopy = await generateAllCopy(restaurant);

  // 4. Replace all template variables
  const html = replaceTemplateVariables(template, {
    ...restaurant,
    ...generatedCopy,
  });

  // 5. Generate privacy policy
  const privacyPolicy = await generatePrivacyPolicy(restaurant);

  // 6. Generate terms of service
  const termsOfService = await generateTermsOfService(restaurant);

  // 7. Save to database
  await saveGeneratedWebsite(restaurantId, {
    html,
    privacyPolicy,
    termsOfService,
  });

  // 8. Generate unique slug
  const slug = await generateUniqueSlug(restaurant.legal_business_name);

  return {
    success: true,
    slug,
    previewUrl: `/preview/${slug}`,
  };
}
```

#### 5.2 Template Variable Replacement
- [ ] Create function to replace all `{{VARIABLE}}` placeholders
- [ ] Handle conditional sections (e.g., social links only if available)
- [ ] Sanitize all user input before insertion

#### 5.3 Privacy Policy Generator
- [ ] Create A2P-compliant privacy policy template
- [ ] Required elements:
  - Business name and contact info
  - Data collection disclosure
  - SMS/text messaging disclosure
  - "No mobile information shared with third parties" statement
  - Opt-out instructions
  - Data retention policy

#### 5.4 Terms of Service Generator
- [ ] Create terms of service template
- [ ] Required elements:
  - Service description
  - SMS messaging terms
  - Opt-in/opt-out terms
  - Acceptable use
  - Limitation of liability

---

## Phase 6: Admin Dashboard Enhancements

### Status: [ ] Not Started

### Tasks

#### 6.1 Create A2P Registration Section
- [ ] Add new page: `web/src/app/admin/restaurants/[id]/a2p/page.tsx`
- [ ] Display all collected A2P data in organized sections
- [ ] Add edit capabilities for each field
- [ ] Show A2P status indicator

#### 6.2 A2P Data Display Components
- [ ] Create components:
  - `A2PBusinessInfo.tsx` - Business details with edit
  - `A2PRepresentative.tsx` - Rep details with edit
  - `A2PAddress.tsx` - Address with edit
  - `A2PStatus.tsx` - Registration status tracker

#### 6.3 Generated Website Preview
- [ ] Add "View Generated Website" button
- [ ] Implement preview modal or new tab
- [ ] Show privacy policy and terms pages
- [ ] Add "Regenerate Website" action

#### 6.4 Website Download/Export
- [ ] Add "Download Website Files" button
- [ ] Package HTML, CSS, assets as ZIP
- [ ] Include all pages (index, privacy, terms)

#### 6.5 Update Restaurant Detail Page
- [ ] Add A2P section to existing `web/src/app/admin/restaurants/[id]/page.tsx`
- [ ] Show A2P status badge
- [ ] Link to full A2P details page
- [ ] Display generated website URL

#### 6.6 Restaurant List Updates
- [ ] Add A2P status column to restaurant list
- [ ] Add filter by A2P status
- [ ] Show website generation status

---

## Phase 7: Generated Website Hosting

### Status: [ ] Not Started

### Tasks

#### 7.1 Create Preview Route
- [ ] Create `web/src/app/preview/[slug]/page.tsx`
- [ ] Serve generated HTML from database
- [ ] Add meta tags for SEO

#### 7.2 Create Public Routes (for production)
- [ ] Create `web/src/app/r/[slug]/page.tsx` - Main page
- [ ] Create `web/src/app/r/[slug]/privacy/page.tsx`
- [ ] Create `web/src/app/r/[slug]/terms/page.tsx`

#### 7.3 Static Asset Handling
- [ ] Decide on asset storage (local vs CDN vs S3)
- [ ] Handle logo uploads
- [ ] Serve template CSS/fonts

---

## Testing & QA

### Status: [ ] Not Started

### Tasks

#### 8.1 Unit Tests
- [ ] Test template variable replacement
- [ ] Test EIN validation
- [ ] Test phone number formatting
- [ ] Test website scraper parsing

#### 8.2 Integration Tests
- [ ] Test full onboarding flow
- [ ] Test website generation end-to-end
- [ ] Test admin dashboard data display

#### 8.3 Manual QA Checklist
- [ ] Complete onboarding as new user
- [ ] Verify all data saved correctly
- [ ] Check generated website renders properly
- [ ] Verify privacy policy contains required A2P elements
- [ ] Verify terms of service is complete
- [ ] Test admin dashboard view/edit functionality
- [ ] Test website download/export

---

## Environment Variables Required

```bash
# Add to .env
OPENROUTER_API_KEY=replace-with-openrouter-api-key
OPENROUTER_MODEL=openai/gpt-4.1
```

---

## File Structure (New Files)

```
src/
├── services/
│   ├── openrouter.js           # OpenRouter AI client
│   ├── website-scraper.js      # Website scraping service
│   ├── copy-generator.js       # AI copy generation
│   └── website-generator.js    # Main website generator
├── templates/
│   └── website/
│       ├── index.html.template
│       ├── privacy.html.template
│       ├── terms.html.template
│       └── assets/
│           ├── css/
│           ├── fonts/
│           └── images/
web/src/
├── app/
│   ├── (auth)/
│   │   └── onboarding/
│   │       └── page.tsx        # Updated multi-step onboarding
│   ├── admin/
│   │   └── restaurants/
│   │       └── [id]/
│   │           └── a2p/
│   │               └── page.tsx # New A2P details page
│   ├── api/
│   │   └── onboarding/
│   │       ├── business-info/route.ts
│   │       ├── representative/route.ts
│   │       ├── address/route.ts
│   │       ├── operations/route.ts
│   │       ├── scrape-website/route.ts
│   │       ├── generate-website/route.ts
│   │       └── status/route.ts
│   ├── preview/
│   │   └── [slug]/
│   │       └── page.tsx        # Website preview
│   └── r/
│       └── [slug]/
│           ├── page.tsx        # Public generated site
│           ├── privacy/page.tsx
│           └── terms/page.tsx
└── components/
    └── onboarding/
        ├── OnboardingProgress.tsx
        ├── Step1BusinessInfo.tsx
        ├── Step2Representative.tsx
        ├── Step3Address.tsx
        ├── Step4Operations.tsx
        ├── Step5WebsiteScrape.tsx
        ├── Step6Review.tsx
        └── Step7Complete.tsx
```

---

## Progress Tracking

| Phase | Status | Completion % | Notes |
|-------|--------|--------------|-------|
| Phase 1: Database | Not Started | 0% | |
| Phase 2: Template | Not Started | 0% | |
| Phase 3: AI Integration | Not Started | 0% | |
| Phase 4: Onboarding UI | Not Started | 0% | |
| Phase 5: Generator | Not Started | 0% | |
| Phase 6: Admin Dashboard | Not Started | 0% | |
| Phase 7: Hosting | Not Started | 0% | |
| Testing & QA | Not Started | 0% | |

---

## Notes & Decisions

- **No auto-submission**: Admin manually reviews and submits A2P registration
- **AI Model**: Using OpenRouter with `openai/gpt-4.1` for copy generation
- **Website hosting**: Generated sites served from Next.js app at `/r/[slug]`
- **Template source**: Basha Mediterranean website as base template
- **Privacy policy**: Must include "no mobile information shared with third parties" per A2P requirements
- **SMS opt-in**: Checkbox must NOT be pre-selected per A2P requirements

---

*Last Updated: January 7, 2026*
