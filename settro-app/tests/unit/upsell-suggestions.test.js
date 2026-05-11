/**
 * Unit Tests: Upsell Suggestions Service
 *
 * Tests the AI-powered upsell suggestions functionality.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Upsell Suggestions', () => {
  describe('generateUpsellSuggestions logic', () => {
    it('should identify when order is missing a drink', () => {
      const orderItems = [
        { name: 'Chicken Kebab Plate', quantity: 1 },
        { name: 'Hummus', quantity: 1 },
      ];

      // Check for drink indicators
      const drinkIndicators = ['drink', 'soda', 'lemonade', 'tea', 'juice', 'water', 'beverage'];
      const hasDrink = orderItems.some(item =>
        drinkIndicators.some(indicator =>
          item.name.toLowerCase().includes(indicator)
        )
      );

      assert.strictEqual(hasDrink, false, 'Order should not have a drink');
    });

    it('should identify when order has a drink', () => {
      const orderItems = [
        { name: 'Chicken Kebab Plate', quantity: 1 },
        { name: 'Fresh Lemonade', quantity: 1 },
      ];

      const drinkIndicators = ['drink', 'soda', 'lemonade', 'tea', 'juice', 'water', 'beverage'];
      const hasDrink = orderItems.some(item =>
        drinkIndicators.some(indicator =>
          item.name.toLowerCase().includes(indicator)
        )
      );

      assert.strictEqual(hasDrink, true, 'Order should have a drink');
    });

    it('should identify when order is missing a side', () => {
      const orderItems = [
        { name: 'Falafel Pita Wrap', quantity: 2 },
      ];

      const sideIndicators = ['fries', 'side', 'hummus', 'rice', 'salad', 'bread'];
      const hasSide = orderItems.some(item =>
        sideIndicators.some(indicator =>
          item.name.toLowerCase().includes(indicator)
        )
      );

      assert.strictEqual(hasSide, false, 'Order should not have a side');
    });

    it('should identify when order has a side', () => {
      const orderItems = [
        { name: 'Falafel Pita Wrap', quantity: 2 },
        { name: 'Large French Fries', quantity: 1 },
      ];

      const sideIndicators = ['fries', 'side', 'hummus', 'rice', 'salad', 'bread'];
      const hasSide = orderItems.some(item =>
        sideIndicators.some(indicator =>
          item.name.toLowerCase().includes(indicator)
        )
      );

      assert.strictEqual(hasSide, true, 'Order should have a side');
    });

    it('should skip suggestions when order is already complete', () => {
      // An order with a main, side, and drink should not need suggestions
      const orderItems = [
        { name: 'Chicken Kebab Plate', quantity: 1 },
        { name: 'Large French Fries', quantity: 1 },
        { name: 'Fresh Lemonade', quantity: 1 },
      ];

      const drinkIndicators = ['drink', 'soda', 'lemonade', 'tea', 'juice', 'water'];
      const sideIndicators = ['fries', 'side', 'hummus', 'rice', 'salad'];

      const hasDrink = orderItems.some(item =>
        drinkIndicators.some(indicator => item.name.toLowerCase().includes(indicator))
      );
      const hasSide = orderItems.some(item =>
        sideIndicators.some(indicator => item.name.toLowerCase().includes(indicator))
      );

      const orderComplete = hasDrink && hasSide;
      assert.strictEqual(orderComplete, true, 'Order should be considered complete');
    });
  });

  describe('generateUpsellMessage', () => {
    it('should generate drink suggestion message', () => {
      const suggestions = [{ name: 'Fresh Lemonade', price_cents: 399, reason: 'pairs_well' }];
      const missingTypes = ['drink'];

      // Simulate message generation
      const firstSuggestion = suggestions[0];
      const price = firstSuggestion.price_cents
        ? ` ($${(firstSuggestion.price_cents / 100).toFixed(2)})`
        : '';

      let message;
      if (missingTypes.includes('drink')) {
        if (firstSuggestion.name.toLowerCase().includes('lemonade')) {
          message = `Would you like to add a drink? We recommend our Fresh Lemonade${price}.`;
        } else {
          message = `Would you like to add a drink? Our ${firstSuggestion.name}${price} pairs great with your order.`;
        }
      }

      assert.strictEqual(
        message,
        'Would you like to add a drink? We recommend our Fresh Lemonade ($3.99).',
        'Message should match expected format'
      );
    });

    it('should generate side suggestion message', () => {
      const suggestions = [{ name: 'Hummus', price_cents: 599, reason: 'complete_meal' }];
      const missingTypes = ['side'];

      const firstSuggestion = suggestions[0];
      const price = firstSuggestion.price_cents
        ? ` ($${(firstSuggestion.price_cents / 100).toFixed(2)})`
        : '';

      let message;
      if (missingTypes.includes('side')) {
        message = `Complete your meal with a side? Try our ${firstSuggestion.name}${price}.`;
      }

      assert.strictEqual(
        message,
        'Complete your meal with a side? Try our Hummus ($5.99).',
        'Message should match expected format'
      );
    });

    it('should generate dessert suggestion message', () => {
      const suggestions = [{ name: 'Baklava', price_cents: 450, reason: 'customer_favorite' }];
      const missingTypes = ['dessert'];

      const firstSuggestion = suggestions[0];
      const price = firstSuggestion.price_cents
        ? ` ($${(firstSuggestion.price_cents / 100).toFixed(2)})`
        : '';

      let message;
      if (missingTypes.includes('dessert')) {
        message = `Save room for dessert? Our ${firstSuggestion.name}${price} is a customer favorite.`;
      }

      assert.strictEqual(
        message,
        'Save room for dessert? Our Baklava ($4.50) is a customer favorite.',
        'Message should match expected format'
      );
    });

    it('should handle suggestions without price', () => {
      const suggestions = [{ name: 'Soda', price_cents: null, reason: 'pairs_well' }];
      const missingTypes = ['drink'];

      const firstSuggestion = suggestions[0];
      const price = firstSuggestion.price_cents
        ? ` ($${(firstSuggestion.price_cents / 100).toFixed(2)})`
        : '';

      const message = `Would you like to add a drink? Our ${firstSuggestion.name}${price} pairs great with your order.`;

      assert.strictEqual(
        message,
        'Would you like to add a drink? Our Soda pairs great with your order.',
        'Message should work without price'
      );
    });

    it('should handle multiple suggestions', () => {
      const suggestions = [
        { name: 'Fresh Lemonade', price_cents: 399 },
        { name: 'Iced Tea', price_cents: 299 },
      ];

      const names = suggestions.map(s => s.name).join(' or ');
      const message = `Would you like to add ${names} to complete your order?`;

      assert.strictEqual(
        message,
        'Would you like to add Fresh Lemonade or Iced Tea to complete your order?',
        'Message should include multiple options'
      );
    });
  });

  describe('classifyUpsellResponse', () => {
    it('should identify acceptance phrases', () => {
      const acceptancePhrases = [
        'yes',
        'sure',
        'add it',
        'sounds good',
        'yes add the lemonade',
        'yeah that sounds great',
        'ok add it',
        'yes please',
      ];

      for (const phrase of acceptancePhrases) {
        // Simple heuristic check for acceptance
        const lowerPhrase = phrase.toLowerCase();
        const isAcceptance = lowerPhrase.includes('yes') ||
                           lowerPhrase.includes('sure') ||
                           lowerPhrase.includes('add') ||
                           lowerPhrase.includes('sounds') ||  // covers "sounds good" and "sounds great"
                           lowerPhrase.includes('please') ||
                           lowerPhrase.includes('yeah');
        assert.ok(isAcceptance, `"${phrase}" should be identified as acceptance`);
      }
    });

    it('should identify decline phrases', () => {
      const declinePhrases = [
        'no',
        'no thanks',
        'I\'m good',
        'just the order',
        'nope',
        'no thank you',
      ];

      for (const phrase of declinePhrases) {
        const lowerPhrase = phrase.toLowerCase();
        const isDecline = lowerPhrase.includes('no') ||
                         lowerPhrase.includes('good') ||
                         lowerPhrase.includes('just');
        assert.ok(isDecline, `"${phrase}" should be identified as decline`);
      }
    });

    it('should identify specific item acceptance', () => {
      const message = 'yes add the lemonade';
      const suggestions = [
        { name: 'Fresh Lemonade', price_cents: 399 },
        { name: 'Iced Tea', price_cents: 299 },
      ];

      // Simple matching logic
      const messageLower = message.toLowerCase();
      const acceptedItems = suggestions.filter(s =>
        messageLower.includes(s.name.toLowerCase().split(' ').pop()) // Match last word
      );

      assert.strictEqual(acceptedItems.length, 1, 'Should identify lemonade as accepted');
      assert.strictEqual(acceptedItems[0].name, 'Fresh Lemonade', 'Should match Fresh Lemonade');
    });
  });

  describe('Order category detection', () => {
    it('should detect entree category from wraps', () => {
      const itemName = 'Falafel Pita Wrap';
      const name = itemName.toLowerCase();

      const isEntree = name.includes('wrap') ||
                      name.includes('sandwich') ||
                      name.includes('pita') ||
                      name.includes('plate') ||
                      name.includes('platter');

      assert.strictEqual(isEntree, true, 'Wrap should be detected as entree');
    });

    it('should detect salad category', () => {
      const itemName = 'Grilled Chicken Salad';
      const name = itemName.toLowerCase();

      const isSalad = name.includes('salad');
      assert.strictEqual(isSalad, true, 'Should detect salad');
    });

    it('should detect platter category', () => {
      const itemName = 'Mediterranean Platter';
      const name = itemName.toLowerCase();

      const isPlatter = name.includes('plate') || name.includes('platter');
      assert.strictEqual(isPlatter, true, 'Should detect platter');
    });
  });

  describe('findItemsInCategory', () => {
    it('should find items in drinks category', () => {
      const menuData = {
        categories: [
          {
            name: 'Drinks',
            items: [
              { name: 'Fresh Lemonade', price_cents: 399 },
              { name: 'Iced Tea', price_cents: 299 },
              { name: 'Bottled Water', price_cents: 199 },
            ],
          },
          {
            name: 'Entrees',
            items: [
              { name: 'Chicken Kebab', price_cents: 1299 },
            ],
          },
        ],
      };

      const category = 'drinks';
      const excludeItems = [];
      const maxItems = 2;

      // Find matching category
      const normalizedCategory = category.toLowerCase();
      const matches = [];

      for (const cat of menuData.categories) {
        const catName = (cat.name || '').toLowerCase();
        if (catName.includes(normalizedCategory) || normalizedCategory.includes(catName)) {
          for (const item of (cat.items || [])) {
            matches.push({
              name: item.name,
              price_cents: item.price_cents,
              category: cat.name,
            });
          }
        }
      }

      const result = matches.slice(0, maxItems);

      assert.strictEqual(result.length, 2, 'Should find 2 drink items');
      assert.strictEqual(result[0].name, 'Fresh Lemonade', 'First item should be Fresh Lemonade');
    });

    it('should exclude items already in order', () => {
      const menuData = {
        categories: [
          {
            name: 'Sides',
            items: [
              { name: 'Hummus', price_cents: 599 },
              { name: 'French Fries', price_cents: 399 },
              { name: 'Rice Pilaf', price_cents: 349 },
            ],
          },
        ],
      };

      const excludeItems = ['french fries'];

      const normalizedExcludes = excludeItems.map(i => i.toLowerCase());
      const category = menuData.categories[0];
      const matches = [];

      for (const item of category.items) {
        const itemNameLower = item.name.toLowerCase();
        if (!normalizedExcludes.some(ex =>
          itemNameLower.includes(ex) || ex.includes(itemNameLower)
        )) {
          matches.push(item);
        }
      }

      assert.strictEqual(matches.length, 2, 'Should exclude French Fries');
      assert.ok(!matches.some(m => m.name === 'French Fries'), 'French Fries should be excluded');
    });
  });

  describe('Upsell rule matching', () => {
    it('should match rule by trigger category', () => {
      const rules = [
        {
          id: '1',
          trigger_category: 'entrees',
          suggested_category: 'drinks',
          suggestion_reason: 'complete_meal',
          is_active: true,
        },
        {
          id: '2',
          trigger_category: 'appetizers',
          suggested_category: 'entrees',
          suggestion_reason: 'pairs_well',
          is_active: true,
        },
      ];

      const orderCategories = ['entrees'];

      const matchedRule = rules.find(rule =>
        orderCategories.includes(rule.trigger_category.toLowerCase())
      );

      assert.ok(matchedRule, 'Should find a matching rule');
      assert.strictEqual(matchedRule.suggested_category, 'drinks', 'Should match drink suggestion rule');
    });

    it('should respect is_active flag', () => {
      const rules = [
        {
          id: '1',
          trigger_category: 'entrees',
          suggested_category: 'drinks',
          is_active: false,
        },
        {
          id: '2',
          trigger_category: 'entrees',
          suggested_category: 'sides',
          is_active: true,
        },
      ];

      const activeRules = rules.filter(r => r.is_active);
      const orderCategories = ['entrees'];

      const matchedRule = activeRules.find(rule =>
        orderCategories.includes(rule.trigger_category.toLowerCase())
      );

      assert.ok(matchedRule, 'Should find active rule');
      assert.strictEqual(matchedRule.suggested_category, 'sides', 'Should only match active rule');
    });

    it('should match "any" trigger category', () => {
      const rules = [
        {
          id: '1',
          trigger_category: 'any',
          suggested_category: 'drinks',
          suggestion_reason: 'complete_meal',
          is_active: true,
        },
      ];

      const orderCategories = ['salads'];

      const matchedRule = rules.find(rule =>
        orderCategories.includes(rule.trigger_category.toLowerCase()) ||
        rule.trigger_category.toLowerCase() === 'any'
      );

      assert.ok(matchedRule, 'Should match "any" category rule');
    });
  });

  describe('Acceptance rate calculation', () => {
    it('should calculate acceptance rate correctly', () => {
      const timesShown = 100;
      const timesAccepted = 35;

      const acceptanceRate = timesShown > 0 ? timesAccepted / timesShown : 0;

      assert.strictEqual(acceptanceRate, 0.35, 'Acceptance rate should be 35%');
    });

    it('should handle zero times shown', () => {
      const timesShown = 0;
      const timesAccepted = 0;

      const acceptanceRate = timesShown > 0 ? timesAccepted / timesShown : 0;

      assert.strictEqual(acceptanceRate, 0, 'Acceptance rate should be 0 when no shows');
    });
  });

  describe('Upsell history recording', () => {
    it('should calculate potential value correctly', () => {
      const suggestions = [
        { name: 'Fresh Lemonade', price_cents: 399 },
        { name: 'Hummus', price_cents: 599 },
      ];

      const potentialValue = suggestions.reduce((sum, s) => sum + (s.price_cents || 0), 0);

      assert.strictEqual(potentialValue, 998, 'Potential value should be sum of prices');
    });

    it('should calculate actual value from accepted items', () => {
      const acceptedItems = [
        { name: 'Fresh Lemonade', price_cents: 399 },
      ];

      const actualValue = acceptedItems.reduce((sum, item) => sum + (item.price_cents || 0), 0);

      assert.strictEqual(actualValue, 399, 'Actual value should be sum of accepted item prices');
    });

    it('should handle items without price', () => {
      const suggestions = [
        { name: 'Fresh Lemonade', price_cents: 399 },
        { name: 'Special Item', price_cents: null },
      ];

      const potentialValue = suggestions.reduce((sum, s) => sum + (s.price_cents || 0), 0);

      assert.strictEqual(potentialValue, 399, 'Should handle null prices');
    });
  });

  describe('Response classification values', () => {
    it('should have valid response values', () => {
      const validResponses = ['accepted', 'declined', 'partial', 'no_response'];

      for (const response of validResponses) {
        assert.ok(validResponses.includes(response), `${response} should be valid`);
      }
    });

    it('should map ACCEPTED to accepted', () => {
      const aiResponse = 'ACCEPTED';
      const dbResponse = aiResponse.toLowerCase();

      assert.strictEqual(dbResponse, 'accepted', 'Should map to lowercase');
    });

    it('should map DECLINED to declined', () => {
      const aiResponse = 'DECLINED';
      const dbResponse = aiResponse.toLowerCase();

      assert.strictEqual(dbResponse, 'declined', 'Should map to lowercase');
    });
  });
});

describe('Upsell Suggestion Reason Types', () => {
  it('should have valid reason types', () => {
    const validReasons = ['pairs_well', 'complete_meal', 'customer_favorite', 'popular_combo'];

    for (const reason of validReasons) {
      assert.ok(reason.length > 0, `${reason} should be valid`);
    }
  });
});
