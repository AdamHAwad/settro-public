/**
 * Website Generator Service
 *
 * Main service that orchestrates website generation:
 * 1. Fetches restaurant data
 * 2. Scrapes existing website for brand data
 * 3. Generates AI copy
 * 4. Replaces template variables
 * 5. Saves generated website to database
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { query } from '../db/pool.js';
import { generateAllCopy } from './copy-generator.js';
import { getLatestWebsiteCrawlJob } from './website-crawl-jobs.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = join(__dirname, '../templates/website');

/**
 * Load a template file
 *
 * @param {string} templateName - Name of the template file
 * @returns {string} Template content
 */
function loadTemplate(templateName) {
  const templatePath = join(TEMPLATES_DIR, templateName);
  return readFileSync(templatePath, 'utf-8');
}

/**
 * Format phone number for display
 *
 * @param {string} phone - E.164 format phone number
 * @returns {string} Formatted phone number
 */
function formatPhoneNumber(phone) {
  if (!phone) return '';

  // Remove +1 prefix if present
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('1') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  return phone;
}

/**
 * Format business hours from JSON to readable string
 *
 * @param {Object} openHours - Open hours JSON object
 * @returns {string} Formatted hours string
 */
function formatBusinessHours(openHours) {
  if (!openHours || typeof openHours !== 'object') {
    return 'Contact us for hours';
  }

  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const dayNames = {
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
    sat: 'Saturday',
    sun: 'Sunday',
  };

  // Group consecutive days with same hours
  const groups = [];
  let currentGroup = null;

  for (const day of days) {
    const hours = openHours[day];
    if (!hours) continue;

    const hoursStr = `${formatTime(hours.open)} - ${formatTime(hours.close)}`;

    if (currentGroup && currentGroup.hours === hoursStr) {
      currentGroup.days.push(day);
    } else {
      if (currentGroup) groups.push(currentGroup);
      currentGroup = { days: [day], hours: hoursStr };
    }
  }

  if (currentGroup) groups.push(currentGroup);

  // Format groups
  return groups.map(group => {
    if (group.days.length === 1) {
      return `${dayNames[group.days[0]]}: ${group.hours}`;
    }
    return `${dayNames[group.days[0]]} - ${dayNames[group.days[group.days.length - 1]]}: ${group.hours}`;
  }).join(', ');
}

/**
 * Format time from 24h to 12h
 *
 * @param {string} time - Time in 24h format (HH:MM)
 * @returns {string} Time in 12h format
 */
function formatTime(time) {
  if (!time) return '';

  const [hours, minutes] = time.split(':').map(Number);
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;

  return `${displayHours}${minutes ? `:${minutes.toString().padStart(2, '0')}` : ''}${period}`;
}

/**
 * Generate a unique URL slug from business name
 *
 * @param {string} businessName - The business name
 * @returns {Promise<string>} Unique slug
 */
async function generateUniqueSlug(businessName) {
  // Create base slug from business name
  let baseSlug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);

  // Check if slug exists
  const { rows } = await query(
    'SELECT website_slug FROM restaurants WHERE website_slug LIKE $1',
    [`${baseSlug}%`]
  );

  if (rows.length === 0) {
    return baseSlug;
  }

  // Add number suffix if needed
  const existingSlugs = new Set(rows.map(r => r.website_slug));
  let counter = 1;
  let slug = baseSlug;

  while (existingSlugs.has(slug)) {
    counter++;
    slug = `${baseSlug}-${counter}`;
  }

  return slug;
}

/**
 * Replace all template variables in content
 *
 * @param {string} template - Template content with {{VARIABLE}} placeholders
 * @param {Object} data - Data object with variable values
 * @returns {string} Processed content
 */
function replaceTemplateVariables(template, data) {
  let result = template;

  // Replace all {{VARIABLE}} placeholders
  for (const [key, value] of Object.entries(data)) {
    const placeholder = `{{${key}}}`;
    result = result.split(placeholder).join(value || '');
  }

  return result;
}

/**
 * Get restaurant data from database
 *
 * @param {string} restaurantId - Restaurant UUID
 * @returns {Promise<Object>} Restaurant data
 */
async function getRestaurantData(restaurantId) {
  const { rows } = await query(
    'SELECT * FROM restaurants WHERE id = $1',
    [restaurantId]
  );

  if (rows.length === 0) {
    throw new Error(`Restaurant not found: ${restaurantId}`);
  }

  return rows[0];
}

/**
 * Save generated website to database
 *
 * @param {string} restaurantId - Restaurant UUID
 * @param {Object} websiteData - Generated website data
 */
async function saveGeneratedWebsite(restaurantId, websiteData) {
  await query(
    `UPDATE restaurants SET
      generated_website_html = $1,
      generated_privacy_policy = $2,
      generated_terms = $3,
      website_slug = $4,
      website_generated_at = NOW(),
      a2p_status = 'website_generated',
      scraped_brand_data = $5
    WHERE id = $6`,
    [
      websiteData.html,
      websiteData.privacyPolicy,
      websiteData.termsOfService,
      websiteData.slug,
      JSON.stringify(websiteData.brandData),
      restaurantId,
    ]
  );
}

function parseLooseJson(value) {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Main function to generate a complete website for a restaurant
 *
 * @param {string} restaurantId - Restaurant UUID
 * @returns {Promise<Object>} Generation result with preview URL
 */
export async function generateWebsite(restaurantId) {
  console.log(`Starting website generation for restaurant: ${restaurantId}`);

  // 1. Fetch restaurant data
  const restaurant = await getRestaurantData(restaurantId);
  console.log(`Generating website for: ${restaurant.name}`);

  // 2. Read the latest successful unified crawl result if available.
  let brandData = restaurant.scraped_brand_data;
  if (!brandData) {
    const latestCrawl = await getLatestWebsiteCrawlJob({
      restaurantId,
      purpose: 'activation_assets',
    });
    brandData = parseLooseJson(latestCrawl?.result_json)?.brandData || null;
  }

  if (!brandData) {
    // Use default brand data if no website to scrape
    brandData = {
      cuisineType: 'Restaurant',
      brandVoice: 'welcoming',
      specialties: [],
      uniqueSellingPoints: [],
      targetAudience: 'everyone',
      atmosphere: 'comfortable',
      socialMediaLinks: {},
    };
  }

  // 3. Generate AI copy based on brand data
  console.log('Generating AI copy...');
  const generatedCopy = await generateAllCopy(restaurant, brandData);

  // 4. Prepare all template variables
  const businessName = restaurant.dba_name || restaurant.legal_business_name || restaurant.name;
  const templateData = {
    // Basic Info
    BUSINESS_NAME: businessName,
    PHONE_NUMBER: formatPhoneNumber(restaurant.primary_forward_number),
    PHONE_NUMBER_E164: restaurant.primary_forward_number,
    BUSINESS_EMAIL: restaurant.rep_email || '',

    // Address
    STREET_ADDRESS: restaurant.street_address || '',
    STREET_ADDRESS_2: restaurant.street_address_2 || '',
    CITY: restaurant.city || '',
    STATE: restaurant.state || '',
    ZIP_CODE: restaurant.zip_code || '',
    FULL_ADDRESS: `${restaurant.street_address}, ${restaurant.city}, ${restaurant.state} ${restaurant.zip_code}`,
    FULL_ADDRESS_WITH_COUNTRY: `${restaurant.street_address}, ${restaurant.city}, ${restaurant.state} ${restaurant.zip_code}, USA`,

    // Hours
    BUSINESS_HOURS: formatBusinessHours(restaurant.open_hours),

    // URLs
    ORDERING_URL: restaurant.ordering_url || '#',
    LOGO_URL: restaurant.logo_url || 'assets/images/default-logo.svg',

    // Social Media
    FACEBOOK_URL: brandData.socialMediaLinks?.facebook || '#',
    INSTAGRAM_URL: brandData.socialMediaLinks?.instagram || '#',
    YELP_URL: brandData.socialMediaLinks?.yelp || '#',

    // Dates
    CURRENT_YEAR: new Date().getFullYear().toString(),
    CURRENT_DATE: new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),

    // AI-Generated Copy
    ...generatedCopy,
  };

  // 5. Load and process templates
  console.log('Processing templates...');
  const indexTemplate = loadTemplate('index.html.template');
  const privacyTemplate = loadTemplate('privacy.html.template');
  const termsTemplate = loadTemplate('terms.html.template');

  const html = replaceTemplateVariables(indexTemplate, templateData);
  const privacyPolicy = replaceTemplateVariables(privacyTemplate, templateData);
  const termsOfService = replaceTemplateVariables(termsTemplate, templateData);

  // 6. Generate unique slug
  const slug = await generateUniqueSlug(businessName);
  console.log(`Generated slug: ${slug}`);

  // 7. Save to database
  await saveGeneratedWebsite(restaurantId, {
    html,
    privacyPolicy,
    termsOfService,
    slug,
    brandData,
  });

  console.log(`Website generation complete for: ${businessName}`);

  return {
    success: true,
    slug,
    previewUrl: `/preview/${slug}`,
    publicUrl: `/r/${slug}`,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Regenerate website with updated brand data
 *
 * @param {string} restaurantId - Restaurant UUID
 * @param {boolean} rescrape - Whether to rescrape the website
 * @returns {Promise<Object>} Generation result
 */
export async function regenerateWebsite(restaurantId, rescrape = false) {
  if (rescrape) {
    // Clear existing brand data to force rescrape
    await query(
      'UPDATE restaurants SET scraped_brand_data = NULL WHERE id = $1',
      [restaurantId]
    );
  }

  return generateWebsite(restaurantId);
}

export default {
  generateWebsite,
  regenerateWebsite,
};
