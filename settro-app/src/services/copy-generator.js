/**
 * Copy Generator Service
 *
 * Generates AI-powered marketing copy for restaurant websites
 * based on scraped brand data and business information.
 */

import { generateCompletion, generateJSONCompletion } from './openrouter.js';

/**
 * Generate a compelling hero tagline for the restaurant
 *
 * @param {Object} brandData - Scraped brand data
 * @param {string} businessName - The business name
 * @returns {Promise<string>} Generated tagline
 */
export async function generateHeroTagline(brandData, businessName) {
  const systemPrompt = `You are an expert marketing copywriter specializing in restaurant branding.
Create compelling, memorable taglines that capture a restaurant's essence.
Keep taglines short (5-10 words maximum) and impactful.`;

  const userPrompt = `Generate a compelling, short tagline (maximum 10 words) for a ${brandData.cuisineType || 'restaurant'} called "${businessName}".

Brand voice: ${brandData.brandVoice || 'welcoming'}
Specialties: ${(brandData.specialties || []).join(', ') || 'quality food'}
Unique selling points: ${(brandData.uniqueSellingPoints || []).join(', ') || 'great experience'}
Existing tagline (for reference, create something fresh): ${brandData.existingTagline || 'none'}

The tagline should:
- Be memorable and unique to this restaurant
- Reflect the restaurant's personality and brand voice
- Appeal to their target audience
- NOT use generic phrases like "best in town" or "since 1990"
- NOT include the restaurant name

Return ONLY the tagline text, no quotes or explanation.`;

  const tagline = await generateCompletion(systemPrompt, userPrompt, {
    temperature: 0.8,
    maxTokens: 50,
  });

  return tagline.replace(/^["']|["']$/g, '').trim();
}

/**
 * Generate a welcome message for the website
 *
 * @param {Object} brandData - Scraped brand data
 * @param {string} businessName - The business name
 * @returns {Promise<string>} Generated welcome message
 */
export async function generateWelcomeMessage(brandData, businessName) {
  const systemPrompt = `You are an expert marketing copywriter specializing in restaurant websites.
Write warm, inviting welcome messages that make customers feel at home.
Keep the tone consistent with the restaurant's brand voice.`;

  const userPrompt = `Write a warm, inviting welcome paragraph (2-3 sentences) for ${businessName}, a ${brandData.cuisineType || 'restaurant'}.

Brand voice: ${brandData.brandVoice || 'welcoming'}
Atmosphere: ${brandData.atmosphere || 'comfortable'}
Target audience: ${brandData.targetAudience || 'everyone'}
Specialties: ${(brandData.specialties || []).join(', ') || 'quality food'}

The welcome message should:
- Be warm and inviting
- Match the brand voice
- Make customers want to visit or order
- Be 2-3 sentences long
- NOT be generic or cliche

Return ONLY the welcome message text.`;

  const message = await generateCompletion(systemPrompt, userPrompt, {
    temperature: 0.7,
    maxTokens: 200,
  });

  return message.trim();
}

/**
 * Generate a business description/about text
 *
 * @param {Object} brandData - Scraped brand data
 * @param {string} businessName - The business name
 * @returns {Promise<string>} Generated description
 */
export async function generateBusinessDescription(brandData, businessName) {
  const systemPrompt = `You are an expert marketing copywriter specializing in restaurant 'About Us' content.
Write engaging descriptions that tell the restaurant's story and highlight what makes them special.`;

  const userPrompt = `Write an engaging 'About Us' description (3-4 sentences) for ${businessName}, a ${brandData.cuisineType || 'restaurant'}.

Brand voice: ${brandData.brandVoice || 'welcoming'}
Unique selling points: ${(brandData.uniqueSellingPoints || []).join(', ') || 'quality and service'}
Specialties: ${(brandData.specialties || []).join(', ') || 'delicious food'}
Atmosphere: ${brandData.atmosphere || 'comfortable'}

The description should:
- Tell the restaurant's story authentically
- Highlight what makes them unique
- Connect emotionally with readers
- Be 3-4 sentences long
- Match the brand voice

Return ONLY the description text.`;

  const description = await generateCompletion(systemPrompt, userPrompt, {
    temperature: 0.7,
    maxTokens: 300,
  });

  return description.trim();
}

/**
 * Generate an A2P-compliant privacy policy
 *
 * @param {string} businessName - The business name
 * @param {string} address - Business address
 * @param {string} email - Business email
 * @param {string} phone - Business phone
 * @returns {Promise<string>} Generated privacy policy HTML
 */
export async function generatePrivacyPolicy(businessName, address, email, phone) {
  const systemPrompt = `You are a legal expert specializing in privacy policies for small businesses.
Create comprehensive, A2P 10DLC compliant privacy policies for SMS messaging.
The policy MUST include clear statements about mobile information not being shared with third parties.`;

  const userPrompt = `Generate a privacy policy for ${businessName}, a restaurant that uses SMS messaging for customer communication.

Business Address: ${address}
Business Email: ${email}
Business Phone: ${phone}

The privacy policy MUST include these A2P 10DLC required elements:
1. Clear description of data collection practices
2. SMS/text messaging disclosure section
3. CRITICAL: Statement that "No mobile information will be shared with third parties/affiliates for marketing/promotional purposes"
4. Message frequency disclosure
5. Message and data rates notice
6. How to opt-out (reply STOP)
7. How to get help (reply HELP)
8. Data retention policy
9. Contact information

Format the response as clean HTML with h2 and p tags for sections.
Do NOT include doctype, html, head, or body tags - just the content.`;

  const policy = await generateCompletion(systemPrompt, userPrompt, {
    temperature: 0.3,
    maxTokens: 3000,
  });

  return policy.trim();
}

/**
 * Generate terms of service
 *
 * @param {string} businessName - The business name
 * @param {string} address - Business address
 * @returns {Promise<string>} Generated terms HTML
 */
export async function generateTermsOfService(businessName, address) {
  const systemPrompt = `You are a legal expert specializing in terms of service for small businesses.
Create comprehensive terms of service that cover SMS messaging and online ordering.`;

  const userPrompt = `Generate terms of service for ${businessName}, a restaurant with SMS messaging and online ordering.

Business Address: ${address}

The terms of service should include:
1. Acceptance of terms
2. Description of services (restaurant, SMS messaging, online ordering)
3. SMS messaging terms (opt-in, frequency, rates, opt-out)
4. Online ordering terms
5. User conduct
6. Intellectual property
7. Limitation of liability
8. Governing law

Format the response as clean HTML with h2 and p tags for sections.
Do NOT include doctype, html, head, or body tags - just the content.`;

  const terms = await generateCompletion(systemPrompt, userPrompt, {
    temperature: 0.3,
    maxTokens: 3000,
  });

  return terms.trim();
}

/**
 * Generate all copy for a restaurant website
 *
 * @param {Object} restaurant - Restaurant data from database
 * @param {Object} brandData - Scraped brand data
 * @returns {Promise<Object>} All generated copy
 */
export async function generateAllCopy(restaurant, brandData) {
  const businessName = restaurant.dba_name || restaurant.legal_business_name || restaurant.name;
  const address = `${restaurant.street_address}, ${restaurant.city}, ${restaurant.state} ${restaurant.zip_code}`;
  const email = restaurant.rep_email || 'info@example.com';
  const phone = restaurant.primary_forward_number;

  console.log(`Generating copy for: ${businessName}`);

  // Generate all copy in parallel for speed
  const [
    heroTagline,
    welcomeMessage,
    businessDescription,
    privacyPolicy,
    termsOfService,
  ] = await Promise.all([
    generateHeroTagline(brandData, businessName),
    generateWelcomeMessage(brandData, businessName),
    generateBusinessDescription(brandData, businessName),
    generatePrivacyPolicy(businessName, address, email, phone),
    generateTermsOfService(businessName, address),
  ]);

  return {
    HERO_TAGLINE: heroTagline,
    WELCOME_MESSAGE: welcomeMessage,
    BUSINESS_DESCRIPTION: businessDescription,
    PRIVACY_POLICY_CONTENT: privacyPolicy,
    TERMS_CONTENT: termsOfService,
    CUISINE_TYPE: brandData.cuisineType || 'Restaurant',
    generatedAt: new Date().toISOString(),
  };
}

export default {
  generateHeroTagline,
  generateWelcomeMessage,
  generateBusinessDescription,
  generatePrivacyPolicy,
  generateTermsOfService,
  generateAllCopy,
};
