import OpenAI from 'openai';
import axios from 'axios';
import TurndownService from 'turndown';
import { config } from '../config';
import { logger } from '../lib/logger';
import { supabase } from '../lib/db';
import type {
  URLParseResponse,
  AIExtractionResponse,
  ExtractedOfferingData,
  CorrectionResponse,
  SaveClientConfigResponse,
  LoadClientConfigResponse,
} from '../types';

/**
 * AI Wizard Service
 *
 * Handles URL parsing, AI extraction of offering details, and configuration management
 * for the AI-powered onboarding wizard.
 */
export class WizardService {
  private client: OpenAI;
  private turndownService: TurndownService;

  constructor() {
    // Use OpenRouter with OpenAI SDK
    this.client = new OpenAI({
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: config.openrouter.apiKey,
      defaultHeaders: {
        'HTTP-Referer': config.app.baseUrl,
        'X-Title': 'Settro - AI Wizard',
      },
    });

    // Configure Turndown for HTML to Markdown conversion
    this.turndownService = new TurndownService({
      headingStyle: 'atx',
      codeBlockStyle: 'fenced',
    });

    // Remove script and style tags
    this.turndownService.remove(['script', 'style', 'iframe', 'noscript']);

    logger.info('WizardService initialized with OpenRouter');
  }

  // ============================================================================
  // HELPER METHODS
  // ============================================================================

  /**
   * Clean JSON response by removing markdown code fences and extracting valid JSON
   */
  private cleanJsonResponse(text: string): string {
    // Remove markdown code fences (```json ... ``` or ``` ... ```)
    let cleaned = text.trim().replace(/^```(?:json)?\n?/,  '').replace(/\n?```$/,  '');
    cleaned = cleaned.trim();

    // Find the first { and last } to extract only the JSON object
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');

    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      // Extract only the JSON portion
      cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    }

    return cleaned;
  }

  // ============================================================================
  // URL FETCHING & PARSING
  // ============================================================================

  /**
   * Fetch URL content and convert HTML to Markdown
   */
  async parseURL(url: string): Promise<URLParseResponse> {
    try {
      logger.info({ url }, 'Fetching URL content');

      // Validate URL format
      const urlObj = new URL(url);
      if (!['http:', 'https:'].includes(urlObj.protocol)) {
        return {
          success: false,
          error: 'Invalid URL protocol. Only HTTP and HTTPS are supported.',
        };
      }

      // Fetch the page with reasonable timeout
      const response = await axios.get(url, {
        timeout: 15000,
        maxRedirects: 5,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; Settro/1.0; +https://settro.ai)',
        },
      });

      // Check if response is HTML
      const contentType = response.headers['content-type'] || '';
      if (!contentType.includes('text/html')) {
        return {
          success: false,
          error: 'URL does not point to an HTML page. Please provide a link to a web page.',
        };
      }

      // Convert HTML to Markdown
      const html = response.data;
      const markdown = this.turndownService.turndown(html);

      // Extract title from HTML
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : undefined;

      logger.info({ url, contentLength: markdown.length }, 'Successfully parsed URL');

      return {
        success: true,
        content: markdown,
        title,
      };
    } catch (error: any) {
      logger.error({ error, url }, 'Failed to parse URL');

      if (error.code === 'ENOTFOUND') {
        return {
          success: false,
          error: 'Could not find the website. Please check the URL and try again.',
        };
      }

      if (error.code === 'ETIMEDOUT') {
        return {
          success: false,
          error: 'Request timed out. The website took too long to respond.',
        };
      }

      if (error.response?.status === 403 || error.response?.status === 401) {
        return {
          success: false,
          error: 'Access denied. The page may require authentication or be password-protected.',
        };
      }

      return {
        success: false,
        error: `Failed to fetch page: ${error.message}`,
      };
    }
  }

  // ============================================================================
  // AI EXTRACTION
  // ============================================================================

  /**
   * Use AI to extract offering details from page content
   */
  async extractOfferingData(
    url: string,
    content: string,
    offeringType: string
  ): Promise<AIExtractionResponse> {
    try {
      logger.info({ url, offeringType, contentLength: content.length }, 'Extracting offering data with AI');

      const prompt = this.buildExtractionPrompt(content, offeringType, url);

      const completion = await this.client.chat.completions.create({
        model: config.openrouter.model,
        messages: [
          {
            role: 'system',
            content: 'You are an expert at analyzing sales pages and extracting key offering details. You provide structured JSON responses.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3, // Lower temperature for more consistent extraction
        response_format: { type: 'json_object' },
      });

      const responseText = completion.choices[0].message.content;
      if (!responseText) {
        throw new Error('No response from AI');
      }

      // Clean response to remove markdown code fences if present
      const cleanedResponse = this.cleanJsonResponse(responseText);
      const extracted = JSON.parse(cleanedResponse);

      // Validate and structure the extracted data
      const extractedData: ExtractedOfferingData = {
        offer_name: extracted.offer_name || 'Untitled Offering',
        offer_description: extracted.offer_description || '',
        target_audience: extracted.target_audience || '',
        price_range: extracted.price_range || 'Contact for pricing',
        testimonials: extracted.testimonials || [],
        key_benefits: extracted.key_benefits || [],
        booking_link: extracted.booking_link || undefined,
        confidence_scores: {
          offer_name: extracted.confidence?.offer_name || 0.5,
          offer_description: extracted.confidence?.offer_description || 0.5,
          target_audience: extracted.confidence?.target_audience || 0.5,
          price_range: extracted.confidence?.price_range || 0.5,
          booking_link: extracted.confidence?.booking_link,
          overall: extracted.confidence?.overall || 0.5,
        },
      };

      // Generate conversational summary
      const summary = await this.generateConversationalSummary(extractedData, offeringType);

      logger.info({ url, overallConfidence: extractedData.confidence_scores.overall }, 'Successfully extracted offering data');

      return {
        success: true,
        extracted_data: extractedData,
        conversational_summary: summary,
      };
    } catch (error: any) {
      // Log detailed error information for debugging
      logger.error({
        url,
        errorMessage: error.message,
        errorStatus: error.status,
        errorCode: error.code,
        errorType: error.type,
        errorResponse: error.response?.data,
        errorStack: error.stack,
      }, 'Failed to extract offering data');

      return {
        success: false,
        error: `AI extraction failed: ${error.message || 'Unknown error'}`,
      };
    }
  }

  /**
   * Build the extraction prompt for AI
   */
  private buildExtractionPrompt(content: string, offeringType: string, url: string): string {
    // Truncate content if too long (keep first 8000 chars to stay within token limits)
    const truncatedContent = content.length > 8000 ? content.substring(0, 8000) + '...' : content;

    return `Analyze this ${offeringType} offering page and extract key details.

URL: ${url}
Offering Type: ${offeringType}

PAGE CONTENT:
${truncatedContent}

Extract the following information and return as JSON:
{
  "offer_name": "The name/title of the offering",
  "offer_description": "A concise 2-3 sentence description of what this offering provides and its main value proposition",
  "target_audience": "Who this is specifically for (be specific about their situation, role, or problems)",
  "price_range": "The price or price range (e.g., '$497', '$1000-$5000', 'Contact for pricing')",
  "testimonials": ["Array of 2-5 testimonial quotes if found"],
  "key_benefits": ["Array of 3-5 main benefits or outcomes"],
  "booking_link": "Calendly or booking URL if found, otherwise null",
  "confidence": {
    "offer_name": 0.0-1.0,
    "offer_description": 0.0-1.0,
    "target_audience": 0.0-1.0,
    "price_range": 0.0-1.0,
    "booking_link": 0.0-1.0,
    "overall": 0.0-1.0
  }
}

IMPORTANT:
- Be specific and accurate based on the actual content
- If information is unclear or missing, indicate lower confidence
- Extract actual testimonial quotes, not summaries
- For target_audience, be specific about WHO this is for
- Keep descriptions concise but informative`;
  }

  /**
   * Generate friendly conversational summary of extracted data
   */
  private async generateConversationalSummary(
    data: ExtractedOfferingData,
    offeringType: string
  ): Promise<string> {
    const prompt = `Based on this extracted offering data, write a friendly 3-4 sentence summary that explains what you understood about their offering. End with "Is this correct?"

Offering Type: ${offeringType}
Name: ${data.offer_name}
Description: ${data.offer_description}
Target Audience: ${data.target_audience}
Price: ${data.price_range}
Benefits: ${data.key_benefits?.join(', ') || 'Not specified'}

Write as if you're talking to the creator, showing you understand their offering. Be warm and conversational.`;

    const completion = await this.client.chat.completions.create({
      model: config.openrouter.model,
      messages: [
        {
          role: 'system',
          content: 'You are a friendly AI assistant helping someone set up their offering. Speak warmly and naturally.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.7,
    });

    return completion.choices[0].message.content || 'I analyzed your offering. Is this correct?';
  }

  // ============================================================================
  // CORRECTION HANDLING
  // ============================================================================

  /**
   * Process user correction and update extracted data
   */
  async handleCorrection(
    currentData: ExtractedOfferingData,
    userCorrection: string
  ): Promise<CorrectionResponse> {
    try {
      logger.info({ userCorrection }, 'Processing user correction');

      const prompt = `The user is correcting the extracted data about their offering.

CURRENT UNDERSTANDING:
${JSON.stringify(currentData, null, 2)}

USER CORRECTION:
"${userCorrection}"

Update the data based on their correction and return the complete updated JSON in the same format as the current data.
Also generate a new conversational summary showing your updated understanding, ending with "Is this correct?"

Return as JSON:
{
  "updated_data": { ... complete ExtractedOfferingData object ... },
  "conversational_summary": "Your updated understanding..."
}`;

      const completion = await this.client.chat.completions.create({
        model: config.openrouter.model,
        messages: [
          {
            role: 'system',
            content: 'You are helping refine offering details based on user feedback. Be attentive to their corrections.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' },
      });

      const responseText = completion.choices[0].message.content;
      if (!responseText) {
        throw new Error('No response from AI');
      }

      // Clean response to remove markdown code fences if present
      const cleanedResponse = this.cleanJsonResponse(responseText);
      const result = JSON.parse(cleanedResponse);

      logger.info('Successfully processed correction');

      return {
        success: true,
        updated_data: result.updated_data,
        conversational_summary: result.conversational_summary,
      };
    } catch (error: any) {
      // Log detailed error information for debugging
      logger.error({
        errorMessage: error.message,
        errorStatus: error.status,
        errorCode: error.code,
        errorType: error.type,
        errorResponse: error.response?.data,
        errorStack: error.stack,
      }, 'Failed to process correction');

      return {
        success: false,
        error: `Failed to process correction: ${error.message || 'Unknown error'}`,
      };
    }
  }

  // ============================================================================
  // DATABASE OPERATIONS
  // ============================================================================

  /**
   * Save client configuration to database
   */
  async saveClientConfig(
    userId: string,
    offeringType: string,
    extractedData: ExtractedOfferingData,
    sourceUrl: string
  ): Promise<SaveClientConfigResponse> {
    try {
      logger.info({ userId, offeringType }, 'Saving client configuration');

      // Check if client already exists for this user
      let existingClients = await supabase
        .from('clients')
        .select('id')
        .eq('user_id', userId)
        .limit(1);

      // If no client found by user_id, check for OAuth clients without user_id
      // These are clients created during Instagram OAuth that need to be claimed
      if (!existingClients.data || existingClients.data.length === 0) {
        existingClients = await supabase
          .from('clients')
          .select('id')
          .is('user_id', null)
          .not('instagram_account_id', 'is', null)
          .limit(1);

        logger.info({ userId, foundOAuthClient: (existingClients.data?.length ?? 0) > 0 },
          'Checked for unclaimed OAuth client');
      }

      const settings = {
        offering_type: offeringType,
        offer_description: extractedData.offer_description,
        target_audience: extractedData.target_audience,
        price_range: extractedData.price_range,
        testimonials: extractedData.testimonials,
        key_benefits: extractedData.key_benefits,
        booking_link: extractedData.booking_link,
        confidence_scores: extractedData.confidence_scores,
        source_urls: [sourceUrl],
        last_ai_extraction_at: new Date().toISOString(),
      };

      if (existingClients.data && existingClients.data.length > 0) {
        // Update existing client
        const clientId = existingClients.data[0].id;
        const { error } = await supabase
          .from('clients')
          .update({
            user_id: userId, // Set/update user_id (important for OAuth clients)
            offer_name: extractedData.offer_name,
            calendly_link: extractedData.booking_link || null,
            onboarding_completed_at: new Date().toISOString(), // Mark onboarding as complete
            settings,
            updated_at: new Date().toISOString(),
          })
          .eq('id', clientId);

        if (error) throw error;

        logger.info({ userId, clientId }, 'Updated existing client configuration and marked onboarding complete');

        return {
          success: true,
          client_id: clientId,
        };
      } else {
        // Create new client
        const { data: newClient, error } = await supabase
          .from('clients')
          .insert({
            user_id: userId,
            instagram_id: `temp_${userId}`, // Temporary, will be updated during Instagram OAuth
            instagram_username: `user_${userId.substring(0, 8)}`, // Temporary
            access_token: 'pending', // Will be set during Instagram OAuth
            offer_name: extractedData.offer_name,
            calendly_link: extractedData.booking_link || null,
            onboarding_completed_at: new Date().toISOString(), // Mark onboarding as complete
            time_zone: 'UTC',
            settings,
          })
          .select('id')
          .single();

        if (error) throw error;

        logger.info({ userId, clientId: newClient.id }, 'Created new client configuration and marked onboarding complete');

        return {
          success: true,
          client_id: newClient.id,
        };
      }
    } catch (error: any) {
      logger.error({ error, userId }, 'Failed to save client configuration');
      return {
        success: false,
        error: `Failed to save configuration: ${error.message}`,
      };
    }
  }

  /**
   * Load existing client configuration for a user
   */
  async loadClientConfig(userId: string): Promise<LoadClientConfigResponse> {
    try {
      logger.info({ userId }, 'Loading client configuration');

      const { data: client, error } = await supabase
        .from('clients')
        .select('*')
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          // No rows returned
          return {
            success: true,
            client: undefined,
          };
        }
        throw error;
      }

      logger.info({ userId, clientId: client.id }, 'Loaded client configuration');

      return {
        success: true,
        client,
      };
    } catch (error: any) {
      logger.error({ error, userId }, 'Failed to load client configuration');
      return {
        success: false,
        error: `Failed to load configuration: ${error.message}`,
      };
    }
  }
}
