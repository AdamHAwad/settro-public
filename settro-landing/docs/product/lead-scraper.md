# Settro Lead Scraper Specification
**Version:** 1.3.0 (n8n Integration Edition)
**Date:** October 26, 2023
**Objective:** Replace Apify Actor (ID: Vdc44Pez7gXYuEz8v). Generate high-quality, verified restaurant leads to feed a downstream n8n AI icebreaker workflow.

---

## 1. ICP Definition & Targeting (CLARITY)

The Ideal Customer Profile (ICP) for Settro is an Independent or Small-Chain Restaurant in the US, where we can identify a verified decision-maker (Owner/Manager) to contact via Email.

### 1.1 Inclusion Criteria (Must Match ALL)
*   **Category:** Restaurant / Food & Beverage.
*   **Sub-Category Priority:** Pizza, Sushi, Thai, Chinese, Indian, Wings, Burgers.
*   **Location:** United States (specific metro areas defined in config).
*   **Business Type:** SMB / Independent (1–5 locations).
*   **Digital Presence:** Must have a valid **Website** and **Verified Owner Email**.

### 1.2 Exclusion Criteria (Discard IF)
*   **Chains/Franchises:** > 5 locations detected.
*   **Zero Digital Footprint:** No reviews on Google/Yelp.
*   **Missing Core Assets:** No Website, No Phone.
*   **Deliverability Risks (CRITICAL):**
    *   **Unverified Emails:** Any email status other than 'verified' (e.g., 'catch-all', 'risky', 'unknown') → **DISCARD**.
    *   **Spam Traps:** Emails matching `abuse@`, `legal@`, `no-reply@` → **DISCARD**.

---

## 2. Pipeline Architecture & Logic (LOGIC)

### Phase 1: Source Selection
**Primary:** Google Places (Business Data) + LinkedIn/Apollo (Contact Data).

### Phase 2: Collection Workflow (Business Level)
1.  **Discovery:** Grid-based search.
2.  **Extraction:** Core business info.
3.  **Gate:** If `company_website_url` is missing or invalid → **DISCARD**.

### Phase 3: Enrichment Workflow (Person Level)
*   **Decision Maker Search:**
    *   Target: Owner, Founder, CEO, General Manager.
*   **Email Discovery & Verification:**
    *   **Strict Verification:** Ping verify every email.
    *   **Gate:** If `email_status` != 'verified' → **DISCARD**.

### Phase 4: Scoring Workflow
*   Compute `Lead_Quality_Score` (0–100) based on Verified Personal Email + Restaurant Fit.

### Phase 5: Export Workflow
*   **Schema Mapping:** Map internal data to strict n8n JSON format.
*   **Missing Values:** Set any missing optional fields to empty string `""`.
*   **Limit:** Return max **200 results** per execution.

---

## 3. Scoring Rubric (CLARITY / LOGIC)

**Thresholds:**
*   **Tier A (Hot):** Score ≥ 85 (Personal Verified Email + Good Restaurant Fit)
*   **Tier B (Warm):** Score 60–84 (Generic Verified Email + Good Fit)
*   **Tier F (Discard):** Score < 60 or Risky Email

| Factor | Weight | Measurement Method | Logic / Rationale |
| :--- | :--- | :--- | :--- |
| **Contact Quality** | 40% | Email Pattern Analysis | **Personal Verified (name@)** = 100pts.<br>**Generic Verified (info@)** = 30pts. |
| **Review Volume** | 20% | Google Review Count | > 1000 = 100pts (Proven revenue). |
| **Ordering Friction** | 20% | Website Link Analysis | 3rd Party Only = 100pts (High pain point). |
| **Busy Factor** | 10% | "Popular Times" | Peak capacity >80% = 100pts. |
| **Cuisine Fit** | 10% | Keyword Match | Pizza/Thai/Chinese = 100pts. |

---

## 4. Lead List Schema (Strict n8n Requirement)

The output must be a JSON Array of Objects. Each object must contain these exact keys. **Do not omit keys.** Use `""` for nulls.

### Required Fields
*   `first_name` (String) - e.g., "John"
*   `last_name` (String) - e.g., "Smith"
*   `email` (String) - e.g., "john@example.com"
*   `email_status` (String) - **MUST be "verified"**.
*   `company_name` (String) - e.g., "Example Restaurant & Bar LLC"
*   `company_website_url` (String) - Full URL (https://...). Must be accessible.
*   `contact_headline` (String) - e.g., "Owner & General Manager"
*   `contact_formatted_address` (String) - e.g., "123 Main St, San Francisco, CA 94102"
*   `company_phone` (String) - e.g., "+1-415-555-0123"

### Optional Fields (Bonus for Downstream AI)
*   `lead_quality_score` (Integer) - Internal score (0-100).
*   `ordering_provider` (String) - e.g., "Slice", "Toast".
*   `latest_positive_review` (String) - Snippet of a 5-star review.

---

## 5. Scenarios & Edge Cases

### 5.1 Mock Leads

**Lead 1: "Mario's Trattoria" (Accepted)**
*   **Data:** Verified `mario@...` (Personal), Owner, 500 reviews.
*   **Score:** 95/100.
*   **Action:** Included in JSON output.

**Lead 2: "Burger Barn" (Rejected - No Website)**
*   **Data:** High reviews, has phone, but **no website**.
*   **Action:** **Discarded**. (Downstream workflow cannot scrape for icebreakers).

**Lead 3: "Thai Spice" (Rejected - Unverified Email)**
*   **Data:** `jim@example.com` is **Catch-All/Risky**.
*   **Action:** **Discard**. (Fails strict deliverability requirement).

### 5.2 Edge Case Handling

| Edge Case | Detection Rule | Action |
| :--- | :--- | :--- |
| **Missing Job Title** | `contact_headline` null | Set to `""` (Empty String). |
| **Missing Last Name** | Only "Tony" found | Set `last_name` to `""`. |
| **Multiple Locations** | Same Owner, 3 Locations | Return 1 Lead (Soft Dedupe by Email). |

---

## 6. Results & Validation

### 6.1 Success Metrics
*   **Accuracy:** 100% of emails are deliverable. 100% of URLs resolve.
*   **Efficiency:** Process < 20 mins for 200 leads (matches Apify baseline).

### 6.2 Validation Checklist
*   [ ] **Schema Compliance:** Are all 9 required fields present for every object?
*   [ ] **Empty String Check:** No `null` or `undefined` values in JSON.
*   [ ] **URL Accessibility:** Random check 5 URLs - do they load without 403/404?
