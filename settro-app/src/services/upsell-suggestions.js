/**
 * Upsell Suggestions Service
 *
 * Generates AI-powered upsell suggestions based on customer orders,
 * menu data, and order history. Learns from customer responses.
 */

import { query } from '../db/pool.js';
import { v4 as uuidv4 } from 'uuid';

const OPENROUTER_API = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Call OpenRouter API for upsell suggestions
 */
async function callOpenRouterForUpsell(systemPrompt, userPrompt) {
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
      temperature: 0.3,
      max_tokens: 500,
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
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error(`Invalid AI response format: ${content}`);
  }
}

/**
 * Log an upsell event for analytics
 */
async function logUpsellEvent(restaurantId, conversationId, eventType, payload) {
  const eventId = uuidv4();
  try {
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, type, payload)
      VALUES ($1, $2, $3, $4, $5)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      eventType,
      JSON.stringify(payload),
    ]);
  } catch (err) {
    console.error('Failed to log upsell event:', err);
  }
  return eventId;
}

/**
 * Fetch menu data for a restaurant
 */
async function getMenuData(restaurantId) {
  try {
    const result = await query(`
      SELECT menu_data, modifiers_data
      FROM restaurant_menu_cache
      WHERE restaurant_id = $1
      ORDER BY last_synced_at DESC NULLS LAST
      LIMIT 1
    `, [restaurantId]);

    if (result.rows.length === 0) {
      return null;
    }

    return result.rows[0].menu_data;
  } catch (err) {
    console.error('Error fetching menu data:', err);
    return null;
  }
}

/**
 * Get customer's order history for personalization
 */
async function getCustomerOrderHistory(contactId, restaurantId, limit = 10) {
  try {
    const result = await query(`
      SELECT
        o.id,
        o.cart_summary,
        o.total_cents,
        o.created_at,
        oi.item_name,
        oi.quantity,
        oi.menu_category
      FROM orders o
      LEFT JOIN order_items oi ON oi.order_id = o.id
      WHERE o.contact_id = $1
        AND o.restaurant_id = $2
        AND o.status = 'completed'
      ORDER BY o.created_at DESC
      LIMIT $3
    `, [contactId, restaurantId, limit]);

    // Group items by order
    const orders = new Map();
    for (const row of result.rows) {
      if (!orders.has(row.id)) {
        orders.set(row.id, {
          id: row.id,
          total_cents: row.total_cents,
          created_at: row.created_at,
          items: [],
        });
      }
      if (row.item_name) {
        orders.get(row.id).items.push({
          name: row.item_name,
          quantity: row.quantity,
          category: row.menu_category,
        });
      }
    }

    return Array.from(orders.values());
  } catch (err) {
    console.error('Error fetching order history:', err);
    return [];
  }
}

/**
 * Get active upsell rules for a restaurant
 */
async function getUpsellRules(restaurantId) {
  try {
    const result = await query(`
      SELECT *
      FROM upsell_rules
      WHERE restaurant_id = $1 AND is_active = TRUE
      ORDER BY priority DESC, acceptance_rate DESC
    `, [restaurantId]);

    return result.rows;
  } catch (err) {
    console.error('Error fetching upsell rules:', err);
    return [];
  }
}

/**
 * Find matching items from menu based on category
 */
function findItemsInCategory(menuData, category, excludeItems = [], maxItems = 3) {
  if (!menuData?.categories) return [];

  const normalizedCategory = category.toLowerCase();
  const normalizedExcludes = excludeItems.map(i => i.toLowerCase());
  const matches = [];

  for (const cat of menuData.categories) {
    const catName = (cat.name || '').toLowerCase();
    // Match category name with some flexibility
    if (catName.includes(normalizedCategory) || normalizedCategory.includes(catName)) {
      for (const item of (cat.items || [])) {
        const itemNameLower = item.name.toLowerCase();
        if (!normalizedExcludes.some(ex => itemNameLower.includes(ex) || ex.includes(itemNameLower))) {
          matches.push({
            name: item.name,
            price_cents: item.price_cents || item.price * 100,
            category: cat.name,
            description: item.description,
          });
        }
      }
    }
  }

  // Return up to maxItems, sorted by price (affordable options first)
  return matches
    .sort((a, b) => (a.price_cents || 0) - (b.price_cents || 0))
    .slice(0, maxItems);
}

/**
 * Get categories from the current order items
 */
function getOrderCategories(orderItems) {
  const categories = new Set();
  for (const item of orderItems) {
    if (item.category) {
      categories.add(item.category.toLowerCase());
    }
    // Infer category from item name if not specified
    const name = (item.name || '').toLowerCase();
    if (name.includes('wrap') || name.includes('sandwich') || name.includes('pita')) {
      categories.add('entrees');
    } else if (name.includes('salad')) {
      categories.add('salads');
    } else if (name.includes('plate') || name.includes('platter')) {
      categories.add('platters');
    }
  }
  return Array.from(categories);
}

/**
 * Check if an item type is already in the order
 */
function hasItemType(orderItems, type) {
  const typeLower = type.toLowerCase();
  return orderItems.some(item => {
    const name = (item.name || '').toLowerCase();
    return name.includes(typeLower);
  });
}

/**
 * Generate AI-powered upsell suggestions
 *
 * @param {Object} options
 * @param {string} options.restaurantId - Restaurant UUID
 * @param {string} options.contactId - Customer contact UUID
 * @param {string} options.conversationId - Conversation UUID
 * @param {Array} options.orderItems - Current order items (from cart_summary or normalized_items)
 * @param {number} options.orderTotal - Current order total in cents
 * @returns {Promise<Object>} Suggestions with message and items
 */
export async function generateUpsellSuggestions({
  restaurantId,
  contactId,
  conversationId,
  orderItems,
  orderTotal,
}) {
  // Get menu data and order history in parallel
  const [menuData, orderHistory, upsellRules] = await Promise.all([
    getMenuData(restaurantId),
    getCustomerOrderHistory(contactId, restaurantId),
    getUpsellRules(restaurantId),
  ]);

  if (!menuData) {
    await logUpsellEvent(restaurantId, conversationId, 'upsell_skipped', {
      reason: 'no_menu_data',
    });
    return { suggestions: [], message: null, skipped: true, reason: 'no_menu_data' };
  }

  // Get current order item names to exclude from suggestions
  const currentItemNames = orderItems.map(i => i.name || '');
  const orderCategories = getOrderCategories(orderItems);

  // Determine what's missing from a "complete meal"
  const hasDrink = hasItemType(orderItems, 'drink') || hasItemType(orderItems, 'soda') ||
                   hasItemType(orderItems, 'lemonade') || hasItemType(orderItems, 'tea') ||
                   hasItemType(orderItems, 'juice') || hasItemType(orderItems, 'water');
  const hasSide = hasItemType(orderItems, 'fries') || hasItemType(orderItems, 'side') ||
                  hasItemType(orderItems, 'hummus') || hasItemType(orderItems, 'rice') ||
                  hasItemType(orderItems, 'salad');
  const hasDessert = hasItemType(orderItems, 'dessert') || hasItemType(orderItems, 'baklava') ||
                     hasItemType(orderItems, 'cookie') || hasItemType(orderItems, 'cake');

  // Build context for AI
  const missingTypes = [];
  if (!hasDrink) missingTypes.push('drink');
  if (!hasSide) missingTypes.push('side');

  // If order is substantial, consider dessert
  if (!hasDessert && orderTotal > 1500) {
    missingTypes.push('dessert');
  }

  if (missingTypes.length === 0) {
    await logUpsellEvent(restaurantId, conversationId, 'upsell_skipped', {
      reason: 'order_complete',
      orderItems: currentItemNames,
    });
    return { suggestions: [], message: null, skipped: true, reason: 'order_complete' };
  }

  // Try rule-based suggestions first
  let suggestions = [];
  let matchedRule = null;

  for (const rule of upsellRules) {
    if (orderCategories.includes(rule.trigger_category.toLowerCase()) ||
        rule.trigger_category.toLowerCase() === 'any') {
      // Check if the suggested category matches what's missing
      const suggestedCat = rule.suggested_category.toLowerCase();
      if ((suggestedCat.includes('drink') && !hasDrink) ||
          (suggestedCat.includes('side') && !hasSide) ||
          (suggestedCat.includes('dessert') && !hasDessert)) {

        // Find items from the suggested category
        const categoryItems = findItemsInCategory(
          menuData,
          rule.suggested_category,
          currentItemNames,
          rule.max_suggestions
        );

        if (categoryItems.length > 0) {
          suggestions = categoryItems.map(item => ({
            ...item,
            reason: rule.suggestion_reason,
          }));
          matchedRule = rule;
          break;
        }
      }
    }
  }

  // Fall back to AI-generated suggestions if no rules matched
  if (suggestions.length === 0) {
    try {
      const aiSuggestions = await generateAISuggestions({
        orderItems,
        menuData,
        orderHistory,
        missingTypes,
        currentItemNames,
      });

      suggestions = aiSuggestions.items || [];
    } catch (err) {
      console.error('AI suggestion generation failed:', err);
      // Fall back to simple rule-based suggestions
      suggestions = generateSimpleSuggestions(menuData, missingTypes, currentItemNames);
    }
  }

  if (suggestions.length === 0) {
    await logUpsellEvent(restaurantId, conversationId, 'upsell_skipped', {
      reason: 'no_suitable_suggestions',
      missingTypes,
    });
    return { suggestions: [], message: null, skipped: true, reason: 'no_suitable_suggestions' };
  }

  // Generate a friendly message for the suggestions
  const message = generateUpsellMessage(suggestions, missingTypes, matchedRule);

  // Log the suggestion
  await logUpsellEvent(restaurantId, conversationId, 'upsell_generated', {
    suggestions,
    message,
    missingTypes,
    matchedRuleId: matchedRule?.id,
  });

  return {
    suggestions,
    message,
    skipped: false,
    missingTypes,
    matchedRuleId: matchedRule?.id,
  };
}

/**
 * Generate AI-powered suggestions using the language model
 */
async function generateAISuggestions({
  orderItems,
  menuData,
  orderHistory,
  missingTypes,
  currentItemNames,
}) {
  const systemPrompt = `You are a helpful restaurant assistant suggesting complementary items. Your goal is to enhance the customer's meal experience, not to push sales. Be genuine and helpful.

Rules:
- Only suggest items that genuinely complement the order
- Suggest 1-2 items maximum
- Keep suggestions affordable and practical
- Consider the customer's ordering history if provided
- Be concise in your reasoning`;

  // Extract menu items for context (limit to keep prompt short)
  const menuContext = [];
  if (menuData?.categories) {
    for (const cat of menuData.categories) {
      const catName = cat.name || '';
      // Focus on drinks, sides, and desserts
      if (catName.toLowerCase().includes('drink') ||
          catName.toLowerCase().includes('beverage') ||
          catName.toLowerCase().includes('side') ||
          catName.toLowerCase().includes('dessert') ||
          catName.toLowerCase().includes('appetizer')) {
        for (const item of (cat.items || []).slice(0, 5)) {
          menuContext.push({
            name: item.name,
            category: catName,
            price: item.price_cents ? `$${(item.price_cents / 100).toFixed(2)}` : 'N/A',
          });
        }
      }
    }
  }

  // Build order history context
  const historyContext = orderHistory.slice(0, 3).map(o => ({
    items: o.items.map(i => i.name).join(', '),
    date: new Date(o.created_at).toLocaleDateString(),
  }));

  const userPrompt = `Current order items:
${JSON.stringify(orderItems.map(i => i.name), null, 2)}

Missing from typical meal: ${missingTypes.join(', ')}

Available menu items to suggest from:
${JSON.stringify(menuContext, null, 2)}

${historyContext.length > 0 ? `Customer's recent orders:\n${JSON.stringify(historyContext, null, 2)}` : 'No order history available.'}

Items to exclude (already in order): ${currentItemNames.join(', ')}

Return JSON only:
{
  "items": [
    {
      "name": "exact menu item name",
      "category": "category name",
      "price_cents": 599,
      "reason": "pairs_well" | "complete_meal" | "customer_favorite" | "popular_combo"
    }
  ],
  "reasoning": "brief explanation of why these items complement the order"
}`;

  return await callOpenRouterForUpsell(systemPrompt, userPrompt);
}

/**
 * Generate simple rule-based suggestions as fallback
 */
function generateSimpleSuggestions(menuData, missingTypes, excludeItems) {
  const suggestions = [];

  for (const type of missingTypes.slice(0, 2)) {
    let category = '';
    switch (type) {
      case 'drink':
        category = 'drinks';
        break;
      case 'side':
        category = 'sides';
        break;
      case 'dessert':
        category = 'desserts';
        break;
    }

    const items = findItemsInCategory(menuData, category, excludeItems, 1);
    if (items.length > 0) {
      suggestions.push({
        ...items[0],
        reason: 'complete_meal',
      });
    }
  }

  return suggestions;
}

/**
 * Generate a friendly upsell message
 */
function generateUpsellMessage(suggestions, missingTypes, matchedRule) {
  if (matchedRule?.suggestion_message) {
    return matchedRule.suggestion_message;
  }

  if (suggestions.length === 0) {
    return null;
  }

  const firstSuggestion = suggestions[0];
  const price = firstSuggestion.price_cents
    ? ` ($${(firstSuggestion.price_cents / 100).toFixed(2)})`
    : '';

  // Craft a natural-sounding message
  if (missingTypes.includes('drink')) {
    if (firstSuggestion.name.toLowerCase().includes('lemonade')) {
      return `Would you like to add a drink? We recommend our Fresh Lemonade${price}.`;
    }
    return `Would you like to add a drink? Our ${firstSuggestion.name}${price} pairs great with your order.`;
  }

  if (missingTypes.includes('side')) {
    return `Complete your meal with a side? Try our ${firstSuggestion.name}${price}.`;
  }

  if (missingTypes.includes('dessert')) {
    return `Save room for dessert? Our ${firstSuggestion.name}${price} is a customer favorite.`;
  }

  // Generic message
  if (suggestions.length === 1) {
    return `Would you like to add ${firstSuggestion.name}${price} to your order?`;
  }

  const names = suggestions.map(s => s.name).join(' or ');
  return `Would you like to add ${names} to complete your order?`;
}

/**
 * Record an upsell suggestion in the database
 */
export async function recordUpsellSuggestion({
  restaurantId,
  orderId,
  contactId,
  conversationId,
  suggestions,
  message,
  matchedRuleId,
}) {
  const historyId = uuidv4();
  const potentialValue = suggestions.reduce((sum, s) => sum + (s.price_cents || 0), 0);

  try {
    await query(`
      INSERT INTO upsell_history (
        id, restaurant_id, order_id, contact_id, conversation_id,
        suggested_items, suggestion_message, upsell_rule_id, potential_value_cents
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [
      historyId,
      restaurantId,
      orderId,
      contactId,
      conversationId,
      JSON.stringify(suggestions),
      message,
      matchedRuleId || null,
      potentialValue,
    ]);

    // Update order to mark that upsell was suggested
    await query(`
      UPDATE orders
      SET upsell_suggested = TRUE, upsell_suggestion_id = $1, updated_at = NOW()
      WHERE id = $2
    `, [historyId, orderId]);

    return historyId;
  } catch (err) {
    console.error('Error recording upsell suggestion:', err);
    return null;
  }
}

/**
 * Record customer's response to upsell suggestion
 */
export async function recordUpsellResponse({
  suggestionId,
  response,
  acceptedItems = [],
  responseMessage = null,
}) {
  if (!suggestionId) return;

  const actualValue = acceptedItems.reduce((sum, item) => sum + (item.price_cents || 0), 0);

  try {
    await query(`
      UPDATE upsell_history
      SET
        response = $1,
        accepted_items = $2,
        response_message = $3,
        actual_value_cents = $4,
        responded_at = NOW()
      WHERE id = $5
    `, [
      response,
      acceptedItems.length > 0 ? JSON.stringify(acceptedItems) : null,
      responseMessage,
      actualValue,
      suggestionId,
    ]);

    // If items were accepted, update the order
    if (acceptedItems.length > 0) {
      const result = await query(`
        SELECT order_id FROM upsell_history WHERE id = $1
      `, [suggestionId]);

      if (result.rows.length > 0) {
        await query(`
          UPDATE orders
          SET upsell_items_added = $1, updated_at = NOW()
          WHERE id = $2
        `, [JSON.stringify(acceptedItems), result.rows[0].order_id]);
      }
    }
  } catch (err) {
    console.error('Error recording upsell response:', err);
  }
}

/**
 * Classify customer's response to upsell suggestion
 */
export async function classifyUpsellResponse(message, suggestions, restaurantId, conversationId) {
  const systemPrompt = `You are analyzing a customer's response to an upsell suggestion. The customer was offered additional items for their order.

Classify the response as:
- ACCEPTED: Customer wants to add one or more suggested items (yes, sure, add it, sounds good, etc.)
- DECLINED: Customer declines the suggestion (no thanks, I'm good, no, just the original order)
- UNCLEAR: Response doesn't clearly indicate acceptance or decline

If ACCEPTED, identify which items they want from the suggestions list.

Respond ONLY with valid JSON: {"response": "ACCEPTED" | "DECLINED" | "UNCLEAR", "confidence": 0.0-1.0, "accepted_items": ["item name"] | []}`;

  const suggestionNames = suggestions.map(s => s.name).join(', ');

  try {
    const response = await fetch(OPENROUTER_API, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.BASE_URL || 'http://localhost:3000',
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || 'anthropic/claude-3-haiku',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Suggested items: ${suggestionNames}\n\nCustomer response: "${message}"` },
        ],
        temperature: 0.1,
        max_tokens: 150,
      }),
    });

    if (!response.ok) {
      throw new Error('API error');
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content?.trim();

    const result = JSON.parse(content.match(/\{[\s\S]*\}/)?.[0] || '{}');

    await logUpsellEvent(restaurantId, conversationId, 'upsell_response_classified', {
      message,
      result,
      suggestions: suggestionNames,
    });

    return {
      response: result.response || 'UNCLEAR',
      confidence: result.confidence || 0.5,
      acceptedItems: result.accepted_items || [],
      error: null,
    };
  } catch (err) {
    console.error('Error classifying upsell response:', err);
    return {
      response: 'UNCLEAR',
      confidence: 0,
      acceptedItems: [],
      error: err.message,
    };
  }
}

export default {
  generateUpsellSuggestions,
  recordUpsellSuggestion,
  recordUpsellResponse,
  classifyUpsellResponse,
};
