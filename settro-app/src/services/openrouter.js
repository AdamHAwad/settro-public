/**
 * OpenRouter AI Client
 *
 * Provides integration with OpenRouter API for AI-powered content generation.
 * Used for website scraping, copy generation, and brand analysis.
 */

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || 'openai/gpt-4.1';

/**
 * Generate a completion using OpenRouter
 *
 * @param {string} systemPrompt - The system prompt to set context
 * @param {string} userPrompt - The user message/prompt
 * @param {Object} options - Additional options
 * @param {number} options.temperature - Temperature for response (default 0.7)
 * @param {number} options.maxTokens - Max tokens to generate (default 2000)
 * @param {string} options.model - Model to use (default from env or gpt-4.1)
 * @returns {Promise<string>} The generated content
 */
export async function generateCompletion(systemPrompt, userPrompt, options = {}) {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY environment variable is not set');
  }

  const response = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.BASE_URL || 'https://settro.com',
      'X-Title': 'Settro Website Generator',
    },
    body: JSON.stringify({
      model: options.model || DEFAULT_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens || 2000,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`OpenRouter API error: ${response.status} - ${error}`);
  }

  const data = await response.json();

  if (!data.choices || !data.choices[0] || !data.choices[0].message) {
    throw new Error('Invalid response from OpenRouter API');
  }

  return data.choices[0].message.content;
}

/**
 * Generate a JSON completion (parses response as JSON)
 *
 * @param {string} systemPrompt - The system prompt
 * @param {string} userPrompt - The user prompt
 * @param {Object} options - Additional options
 * @returns {Promise<Object>} Parsed JSON response
 */
export async function generateJSONCompletion(systemPrompt, userPrompt, options = {}) {
  const enhancedSystemPrompt = `${systemPrompt}

IMPORTANT: You must respond with valid JSON only. No markdown, no explanations, just the JSON object.`;

  const content = await generateCompletion(enhancedSystemPrompt, userPrompt, {
    ...options,
    temperature: options.temperature ?? 0.3, // Lower temperature for JSON
  });

  // Try to extract JSON from response (in case of markdown code blocks)
  let jsonString = content.trim();

  // Remove markdown code blocks if present
  if (jsonString.startsWith('```json')) {
    jsonString = jsonString.slice(7);
  } else if (jsonString.startsWith('```')) {
    jsonString = jsonString.slice(3);
  }

  if (jsonString.endsWith('```')) {
    jsonString = jsonString.slice(0, -3);
  }

  jsonString = jsonString.trim();

  try {
    return JSON.parse(jsonString);
  } catch (e) {
    console.error('Failed to parse JSON response:', content);
    throw new Error(`Failed to parse AI response as JSON: ${e.message}`);
  }
}

export default {
  generateCompletion,
  generateJSONCompletion,
};
