/**
 * AI Service
 *
 * Handles all AI classification and extraction using OpenRouter API.
 */

import { query } from '../db/pool.js';
import { v4 as uuidv4 } from 'uuid';

const OPENROUTER_API = 'https://openrouter.ai/api/v1/chat/completions';

async function callOpenRouter(systemPrompt, userPrompt) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL || 'anthropic/claude-3-haiku';

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY not configured');
  }

  const response = await fetch(OPENROUTER_API, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.BASE_URL || 'http://localhost:3000',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.1,
      max_tokens: 100,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter API error: ${errorText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content?.trim();

  if (!content) {
    throw new Error('Empty AI response');
  }

  // Try to parse JSON from response
  try {
    return JSON.parse(content);
  } catch {
    // Try to extract JSON from response
    const jsonMatch = content.match(/\{[^}]+\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error(`Invalid AI response format: ${content}`);
  }
}

/**
 * Log an AI classification event.
 */
async function logAiEvent(restaurantId, conversationId, classificationType, input, output) {
  const eventId = uuidv4();
  await query(`
    INSERT INTO events (id, restaurant_id, conversation_id, type, payload)
    VALUES ($1, $2, $3, 'ai_classification', $4)
  `, [
    eventId,
    restaurantId,
    conversationId || null,
    JSON.stringify({
      classificationType,
      input,
      output,
    }),
  ]);
  return eventId;
}

/**
 * Classify message intent as ORDER, GREETING, or NONE.
 */
export async function classifyMessageIntent(message, restaurantId, conversationId) {
  const heuristicClassify = (raw) => {
    const text = String(raw || '').trim();
    const lower = text.toLowerCase();

    if (!lower) {
      return { intent: 'NONE', confidence: 0.1, source: 'heuristic_empty' };
    }

    // Common short greetings (especially on social DMs).
    const greetingPhrases = new Set([
      'hi', 'hey', 'hello', 'yo', 'sup', 'hiya', 'howdy', 'good morning', 'good afternoon', 'good evening',
    ]);
    if (greetingPhrases.has(lower)) {
      return { intent: 'GREETING', confidence: 0.95, source: 'heuristic_greeting' };
    }
    if (lower.length <= 20 && /^(hi|hey|hello)\b/.test(lower)) {
      return { intent: 'GREETING', confidence: 0.9, source: 'heuristic_greeting' };
    }

    // Ordering/menu keywords.
    if (/\b(menu|order|pickup|delivery|deliver|reorder|repeat my order)\b/.test(lower)) {
      return { intent: 'ORDER', confidence: 0.85, source: 'heuristic_order_keyword' };
    }
    if (/\b(i(?:'| a)m|i(?:'|)d)\s+(want|like|need)\b/.test(lower)) {
      return { intent: 'ORDER', confidence: 0.7, source: 'heuristic_order_phrase' };
    }

    return { intent: 'NONE', confidence: 0.4, source: 'heuristic_none' };
  };

  const systemPrompt = `You are a message classifier for a restaurant ordering system. Classify the customer's message into exactly one of these categories:

- ORDER: The customer wants to place an order, asks about ordering, mentions food items, or asks about the menu
- GREETING: The customer is saying hello, hi, hey, good morning, etc. without clearly indicating ordering intent
- NONE: The message doesn't fit the above categories (questions about hours, location, complaints, etc.)

Respond ONLY with valid JSON: {"intent": "ORDER" | "GREETING" | "NONE", "confidence": 0.0-1.0}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Classify this message: "${message}"`);

    const validIntents = ['ORDER', 'GREETING', 'NONE'];
    if (!validIntents.includes(result.intent)) {
      throw new Error(`Invalid intent: ${result.intent}`);
    }

    await logAiEvent(restaurantId, conversationId, 'message_intent', message, result);

    return {
      intent: result.intent,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    const heuristic = heuristicClassify(message);
    await logAiEvent(restaurantId, conversationId, 'message_intent', message, {
      error: error.message,
      heuristic,
    });

    return {
      intent: heuristic.intent,
      confidence: heuristic.confidence,
      error: error.message,
    };
  }
}

/**
 * Classify a response as YES, NO, or UNCLEAR.
 */
export async function classifyYesNo(message, context, restaurantId, conversationId) {
  const contextInfo = context ? `\nContext: ${context}` : '';

  const systemPrompt = `You are a yes/no classifier for a restaurant ordering system. The customer was asked a yes/no question and this is their response.${contextInfo}

Classify their response as:
- YES: The customer is affirming, agreeing, or saying yes (includes "yeah", "sure", "ok", "yep", "definitely", "please", etc.)
- NO: The customer is declining, disagreeing, or saying no (includes "nope", "not now", "no thanks", "nah", etc.)
- UNCLEAR: The response doesn't clearly indicate yes or no, or is off-topic

Respond ONLY with valid JSON: {"classification": "YES" | "NO" | "UNCLEAR", "confidence": 0.0-1.0}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Classify this response: "${message}"`);

    const validClassifications = ['YES', 'NO', 'UNCLEAR'];
    if (!validClassifications.includes(result.classification)) {
      throw new Error(`Invalid classification: ${result.classification}`);
    }

    await logAiEvent(restaurantId, conversationId, 'yes_no', message, result);

    return {
      classification: result.classification,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'yes_no', message, { error: error.message });

    return {
      classification: 'UNCLEAR',
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Detect if a message indicates pickup intent.
 */
export async function detectPickupIntent(message, restaurantId, conversationId) {
  const systemPrompt = `You are a pickup intent detector for a restaurant ordering system. The customer was asked if they want to place a pickup order.

Determine if their response indicates they want to proceed with pickup ordering:
- DETECTED: Customer says yes, ok, sure, sounds good, that works, pickup is fine, or otherwise indicates they want to proceed with pickup
- NOT_DETECTED: Customer declines, asks about delivery, or the message is unclear/off-topic

Respond ONLY with valid JSON: {"detected": true | false, "confidence": 0.0-1.0}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Does this message indicate pickup intent? "${message}"`);

    await logAiEvent(restaurantId, conversationId, 'pickup_intent', message, result);

    return {
      detected: Boolean(result.detected),
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'pickup_intent', message, { error: error.message });

    return {
      detected: false,
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Extract a full name from a message.
 */
export async function extractFullName(message, restaurantId, conversationId) {
  const systemPrompt = `You are a name extractor for a restaurant ordering system. The customer was asked for their full name after placing an order.

Extract the full name from their message if present. The name should be a person's name (first name, or first and last name).

Respond ONLY with valid JSON: {"extracted": true | false, "name": "Full Name" | null, "confidence": 0.0-1.0}

Examples:
- "John Smith" -> {"extracted": true, "name": "John Smith", "confidence": 0.95}
- "My name is Sarah" -> {"extracted": true, "name": "Sarah", "confidence": 0.9}
- "It's under Mike Johnson" -> {"extracted": true, "name": "Mike Johnson", "confidence": 0.9}
- "Thanks!" -> {"extracted": false, "name": null, "confidence": 0.1}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Extract the name from this message: "${message}"`);

    await logAiEvent(restaurantId, conversationId, 'name_extraction', message, result);

    return {
      extracted: Boolean(result.extracted),
      name: result.name || null,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'name_extraction', message, { error: error.message });

    return {
      extracted: false,
      name: null,
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Detect if a message indicates "done" (order placed confirmation).
 */
export async function detectDoneIntent(message, restaurantId, conversationId) {
  const systemPrompt = `You are analyzing if a customer's message indicates they have finished placing their order.

Determine if their response indicates "done" or order completion:
- DONE: Customer says "done", "finished", "ordered", "placed my order", "all set", "completed", or similar
- NOT_DONE: Customer is asking questions, unclear, or not indicating completion

Respond ONLY with valid JSON: {"done": true | false, "confidence": 0.0-1.0}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Does this indicate order completion? "${message}"`);

    await logAiEvent(restaurantId, conversationId, 'done_intent', message, result);

    return {
      done: Boolean(result.done),
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'done_intent', message, { error: error.message });

    return {
      done: false,
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Classify fulfillment choice (pickup vs delivery).
 * Called when customer responds to "Would you like pickup or delivery?"
 */
export async function classifyFulfillmentChoice(message, restaurantId, conversationId) {
  const systemPrompt = `You are a fulfillment choice classifier for a restaurant ordering system. The customer was asked if they want pickup or delivery.

Classify their response as:
- PICKUP: Customer wants pickup, takeout, carry-out, to-go, or will pick up the order
- DELIVERY: Customer wants delivery, to have it delivered, or brought to them
- UNCLEAR: The response doesn't clearly indicate pickup or delivery

Respond ONLY with valid JSON: {"choice": "PICKUP" | "DELIVERY" | "UNCLEAR", "confidence": 0.0-1.0}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Classify this response: "${message}"`);

    const validChoices = ['PICKUP', 'DELIVERY', 'UNCLEAR'];
    if (!validChoices.includes(result.choice)) {
      throw new Error(`Invalid choice: ${result.choice}`);
    }

    await logAiEvent(restaurantId, conversationId, 'fulfillment_choice', message, result);

    return {
      choice: result.choice,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'fulfillment_choice', message, { error: error.message });

    return {
      choice: 'UNCLEAR',
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Classify reorder intent.
 * Called when a returning customer is asked if they want to reorder their previous order.
 */
export async function classifyReorderIntent(message, orderSummary, restaurantId, conversationId) {
  const contextInfo = orderSummary ? `\nThe previous order was: ${orderSummary}` : '';

  const systemPrompt = `You are a reorder intent classifier for a restaurant ordering system. The customer was asked if they want to reorder their previous order.${contextInfo}

Classify their response as:
- REORDER: Customer confirms they want to reorder (yes, same thing, that sounds good, reorder, etc.)
- NEW_ORDER: Customer wants something different, a new order, or wants to change their order
- UNCLEAR: The response doesn't clearly indicate yes or no to reordering

Respond ONLY with valid JSON: {"intent": "REORDER" | "NEW_ORDER" | "UNCLEAR", "confidence": 0.0-1.0}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Classify this response: "${message}"`);

    const validIntents = ['REORDER', 'NEW_ORDER', 'UNCLEAR'];
    if (!validIntents.includes(result.intent)) {
      throw new Error(`Invalid intent: ${result.intent}`);
    }

    await logAiEvent(restaurantId, conversationId, 'reorder_intent', message, result);

    return {
      intent: result.intent,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'reorder_intent', message, { error: error.message });

    return {
      intent: 'UNCLEAR',
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Extract delivery address from a message.
 * Called when customer provides their delivery address.
 */
export async function extractDeliveryAddress(message, restaurantId, conversationId) {
  const systemPrompt = `You are a delivery address extractor for a restaurant ordering system. The customer was asked for their delivery address.

Extract the delivery address from their message. Parse it into components if possible.

Respond ONLY with valid JSON:
{
  "extracted": true | false,
  "address": "full address string" | null,
  "street": "street address" | null,
  "city": "city" | null,
  "state": "state" | null,
  "zip": "zip code" | null,
  "confidence": 0.0-1.0
}

Examples:
- "123 Main St, Austin TX 78701" -> {"extracted": true, "address": "123 Main St, Austin, TX 78701", "street": "123 Main St", "city": "Austin", "state": "TX", "zip": "78701", "confidence": 0.95}
- "deliver to 456 Oak Ave" -> {"extracted": true, "address": "456 Oak Ave", "street": "456 Oak Ave", "city": null, "state": null, "zip": null, "confidence": 0.7}
- "my house" -> {"extracted": false, "address": null, "street": null, "city": null, "state": null, "zip": null, "confidence": 0.1}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Extract the address from: "${message}"`);

    await logAiEvent(restaurantId, conversationId, 'address_extraction', message, result);

    return {
      extracted: Boolean(result.extracted),
      address: result.address || null,
      street: result.street || null,
      city: result.city || null,
      state: result.state || null,
      zip: result.zip || null,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'address_extraction', message, { error: error.message });

    return {
      extracted: false,
      address: null,
      street: null,
      city: null,
      state: null,
      zip: null,
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Supported languages for automatic detection and response.
 */
export const SUPPORTED_LANGUAGES = {
  en: 'English',
  es: 'Spanish',
  ar: 'Arabic',
  zh: 'Chinese',
};

function normalizePreserveTerms(terms) {
  if (!Array.isArray(terms)) return [];

  const seen = new Set();
  const normalized = [];

  for (const raw of terms) {
    if (typeof raw !== 'string') continue;
    const term = raw.trim();
    if (!term) continue;

    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(term);

    if (normalized.length >= 40) break;
  }

  return normalized;
}

/**
 * Detect the language of a customer message.
 * Supports: English, Spanish, Arabic, Chinese (common restaurant customer languages).
 *
 * @param {string} message - The customer's message
 * @param {string} restaurantId - Restaurant UUID
 * @param {string} conversationId - Conversation UUID
 * @returns {Promise<object>} Language detection result with code and name
 */
export async function detectLanguage(message, restaurantId, conversationId) {
  const systemPrompt = `You are a language detector. Detect the language of the customer's message.

Supported languages (use these exact codes):
- en: English
- es: Spanish
- ar: Arabic
- zh: Chinese (Mandarin, Cantonese, or any Chinese dialect)

If the message is in a different language, default to "en" (English).
If the message is ambiguous (e.g., numbers only, emojis, or single words that exist in multiple languages), default to "en".

Respond ONLY with valid JSON: {"language": "en" | "es" | "ar" | "zh", "confidence": 0.0-1.0}`;

  try {
    const result = await callOpenRouter(systemPrompt, `Detect the language of this message: "${message}"`);

    const validLanguages = ['en', 'es', 'ar', 'zh'];
    if (!validLanguages.includes(result.language)) {
      // Default to English for unsupported languages
      result.language = 'en';
    }

    await logAiEvent(restaurantId, conversationId, 'language_detection', message, result);

    return {
      language: result.language,
      languageName: SUPPORTED_LANGUAGES[result.language],
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'language_detection', message, { error: error.message });

    // Default to English on error
    return {
      language: 'en',
      languageName: 'English',
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Translate a message to the target language.
 * Used to respond to customers in their detected language.
 *
 * @param {string} message - The message to translate (in English)
 * @param {string} targetLanguage - Target language code (en, es, ar, zh)
 * @param {string} restaurantId - Restaurant UUID
 * @param {string} conversationId - Conversation UUID (optional)
 * @returns {Promise<object>} Translation result
 */
export async function translateMessage(message, targetLanguage, restaurantId, conversationId, options = {}) {
  // No translation needed for English
  if (targetLanguage === 'en') {
    return {
      translated: message,
      originalLanguage: 'en',
      targetLanguage: 'en',
      error: null,
    };
  }

  const languageNames = {
    es: 'Spanish',
    ar: 'Arabic',
    zh: 'Chinese (Simplified)',
  };

  const targetName = languageNames[targetLanguage] || 'English';
  const preserveTerms = normalizePreserveTerms(options?.preserveTerms);
  const preserveTermsBlock = preserveTerms.length > 0
    ? `- Never translate these exact terms (preserve spelling/case): ${preserveTerms.map((term) => `"${term}"`).join(', ')}`
    : '';

  const systemPrompt = `You are a professional translator for a restaurant ordering system. Translate the following message from English to ${targetName}.

Important guidelines:
- Keep the translation natural and conversational
- Preserve any restaurant names, food items, or proper nouns
- Keep menu item names and modifier names exactly as written
- Keep text in quotes exactly as written
- Keep URLs, currency values, and phone numbers unchanged
- If in doubt, keep the original term unchanged
- Do not transliterate proper nouns
- Keep formatting like line breaks and bullet points
- Do not add any extra text or explanations
- Translate only the instructional/surrounding language
- Return plain translated text only
- If the input already contains target-language fragments, keep them as-is
- Do not reorder list items
- Maintain the same tone (friendly, professional)
${preserveTermsBlock}

Respond ONLY with the translated text, nothing else.`;

  try {
    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL || 'anthropic/claude-3-haiku';

    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY not configured');
    }

    const response = await fetch(OPENROUTER_API, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.BASE_URL || 'http://localhost:3000',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message },
        ],
        temperature: 0.3,
        max_tokens: 500,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenRouter API error: ${errorText}`);
    }

    const data = await response.json();
    const translated = data.choices?.[0]?.message?.content?.trim();

    if (!translated) {
      throw new Error('Empty translation response');
    }

    await logAiEvent(restaurantId, conversationId, 'translation', message, {
      targetLanguage,
      translated,
    });

    return {
      translated,
      originalLanguage: 'en',
      targetLanguage,
      error: null,
    };
  } catch (error) {
    await logAiEvent(restaurantId, conversationId, 'translation', message, { error: error.message });

    // Return original message on error
    return {
      translated: message,
      originalLanguage: 'en',
      targetLanguage,
      error: error.message,
    };
  }
}

export default {
  classifyMessageIntent,
  classifyYesNo,
  detectPickupIntent,
  extractFullName,
  detectDoneIntent,
  classifyFulfillmentChoice,
  classifyReorderIntent,
  extractDeliveryAddress,
  detectLanguage,
  translateMessage,
  SUPPORTED_LANGUAGES,
};
