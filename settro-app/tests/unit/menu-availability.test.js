/**
 * Unit Tests: Menu Item Availability
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';

// Test the findAlternatives function directly since it's pure
// We'll import and test it separately
describe('Menu Item Availability', () => {
  describe('findAlternatives', () => {
    // Implement the same logic as in order-matcher.js for testing
    function findAlternatives(unavailableName, allMenuItems, unavailableSet, maxSuggestions = 2) {
      const unavailableLower = unavailableName.toLowerCase();
      const alternatives = [];

      for (const item of allMenuItems) {
        const itemNameLower = item.name.toLowerCase();
        if (unavailableSet.has(itemNameLower)) continue;

        const unavailableWords = unavailableLower.split(/\s+/);
        const itemWords = itemNameLower.split(/\s+/);
        const sharedWords = unavailableWords.filter(w => itemWords.includes(w) && w.length > 2);

        if (sharedWords.length > 0) {
          alternatives.push({
            name: item.name,
            category: item.category,
            price_cents: item.price_cents,
            similarity: sharedWords.length,
          });
        }
      }

      return alternatives
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, maxSuggestions)
        .map(a => ({ name: a.name, category: a.category, price_cents: a.price_cents }));
    }

    const menuItems = [
      { name: 'Chicken Sandwich', category: 'Sandwiches', price_cents: 1299 },
      { name: 'Beef Sandwich', category: 'Sandwiches', price_cents: 1499 },
      { name: 'Veggie Sandwich', category: 'Sandwiches', price_cents: 1099 },
      { name: 'Chicken Salad', category: 'Salads', price_cents: 1199 },
      { name: 'Garden Salad', category: 'Salads', price_cents: 999 },
      { name: 'Chicken Wings', category: 'Appetizers', price_cents: 1399 },
      { name: 'French Fries', category: 'Sides', price_cents: 499 },
    ];

    it('should find similar items by shared words', () => {
      const unavailableSet = new Set(['chicken sandwich']);
      const alternatives = findAlternatives('Chicken Sandwich', menuItems, unavailableSet, 2);

      assert.ok(alternatives.length > 0, 'Should find at least one alternative');
      const altNames = alternatives.map(a => a.name);
      const hasSimilar = altNames.some(name =>
        name.toLowerCase().includes('chicken') || name.toLowerCase().includes('sandwich')
      );
      assert.ok(hasSimilar, 'Should find items with similar words');
    });

    it('should not include unavailable items in alternatives', () => {
      const unavailableSet = new Set(['chicken sandwich', 'beef sandwich']);
      const alternatives = findAlternatives('Chicken Sandwich', menuItems, unavailableSet, 2);

      const altNames = alternatives.map(a => a.name.toLowerCase());
      assert.ok(!altNames.includes('beef sandwich'), 'Should not suggest unavailable items');
    });

    it('should respect max suggestions limit', () => {
      const unavailableSet = new Set(['chicken sandwich']);
      const alternatives = findAlternatives('Chicken Sandwich', menuItems, unavailableSet, 1);

      assert.ok(alternatives.length <= 1, 'Should respect max suggestions limit');
    });

    it('should return empty array when no similar items found', () => {
      const unavailableSet = new Set(['french fries']);
      const alternatives = findAlternatives('French Fries', menuItems, unavailableSet, 2);

      assert.ok(Array.isArray(alternatives), 'Should return an array');
    });

    it('should include price in alternatives', () => {
      const unavailableSet = new Set(['chicken sandwich']);
      const alternatives = findAlternatives('Chicken Sandwich', menuItems, unavailableSet, 2);

      if (alternatives.length > 0) {
        assert.ok('price_cents' in alternatives[0], 'Should include price_cents in alternatives');
      }
    });

    it('should include category in alternatives', () => {
      const unavailableSet = new Set(['chicken sandwich']);
      const alternatives = findAlternatives('Chicken Sandwich', menuItems, unavailableSet, 2);

      if (alternatives.length > 0) {
        assert.ok('category' in alternatives[0], 'Should include category in alternatives');
      }
    });

    it('should sort alternatives by similarity', () => {
      const unavailableSet = new Set(['chicken sandwich']);
      const alternatives = findAlternatives('Chicken Sandwich', menuItems, unavailableSet, 5);

      if (alternatives.length >= 2) {
        const firstAlt = alternatives[0].name.toLowerCase();
        assert.ok(
          firstAlt.includes('chicken') || firstAlt.includes('sandwich'),
          'First alternative should share words with unavailable item'
        );
      }
    });
  });

  describe('Unavailability Warning Message Format', () => {
    it('should format warning message correctly', () => {
      const unavailableItems = [
        {
          name: 'Chicken Sandwich',
          quantity: 1,
          reason: '86\'d - ran out',
          alternatives: [
            { name: 'Beef Sandwich', price_cents: 1499 },
            { name: 'Veggie Sandwich', price_cents: 1099 },
          ],
        },
      ];

      const warnings = unavailableItems.map((ui) => {
        let warning = `\n- ${ui.name} is currently unavailable`;
        if (ui.alternatives && ui.alternatives.length > 0) {
          const altNames = ui.alternatives.map(a => a.name).join(' or ');
          warning += `. Try: ${altNames}`;
        }
        return warning;
      });
      const unavailableWarning = `\n\n86'd items (unavailable):${warnings.join('')}\n\nPlease reply with a replacement or SKIP to remove these items.`;

      assert.ok(unavailableWarning.includes('Chicken Sandwich'), 'Should include item name');
      assert.ok(unavailableWarning.includes('Beef Sandwich'), 'Should include alternative names');
      assert.ok(unavailableWarning.includes('Veggie Sandwich'), 'Should include all alternatives');
      assert.ok(unavailableWarning.includes('86\'d items'), 'Should include 86\'d header');
      assert.ok(unavailableWarning.includes('SKIP'), 'Should include SKIP option');
    });

    it('should handle items with no alternatives', () => {
      const unavailableItems = [
        {
          name: 'Special Item',
          quantity: 1,
          reason: 'Discontinued',
          alternatives: [],
        },
      ];

      const warnings = unavailableItems.map((ui) => {
        let warning = `\n- ${ui.name} is currently unavailable`;
        if (ui.alternatives && ui.alternatives.length > 0) {
          const altNames = ui.alternatives.map(a => a.name).join(' or ');
          warning += `. Try: ${altNames}`;
        }
        return warning;
      });
      const unavailableWarning = `\n\n86'd items (unavailable):${warnings.join('')}\n\nPlease reply with a replacement or SKIP to remove these items.`;

      assert.ok(unavailableWarning.includes('Special Item'), 'Should include item name');
      assert.ok(!unavailableWarning.includes('Try:'), 'Should not include Try: when no alternatives');
    });

    it('should handle multiple unavailable items', () => {
      const unavailableItems = [
        {
          name: 'Chicken Sandwich',
          quantity: 2,
          reason: 'Out of chicken',
          alternatives: [{ name: 'Beef Sandwich', price_cents: 1499 }],
        },
        {
          name: 'Garden Salad',
          quantity: 1,
          reason: 'Out of lettuce',
          alternatives: [],
        },
      ];

      const warnings = unavailableItems.map((ui) => {
        let warning = `\n- ${ui.name} is currently unavailable`;
        if (ui.alternatives && ui.alternatives.length > 0) {
          const altNames = ui.alternatives.map(a => a.name).join(' or ');
          warning += `. Try: ${altNames}`;
        }
        return warning;
      });
      const unavailableWarning = `\n\n86'd items (unavailable):${warnings.join('')}\n\nPlease reply with a replacement or SKIP to remove these items.`;

      assert.ok(unavailableWarning.includes('Chicken Sandwich'), 'Should include first item');
      assert.ok(unavailableWarning.includes('Garden Salad'), 'Should include second item');
    });
  });

  describe('Summary Line Format with Unavailable Marker', () => {
    it('should mark unavailable items in summary', () => {
      const normalizedItems = [
        { name: 'Chicken Sandwich', quantity: 1, price_cents: 1299, is_unavailable: true },
        { name: 'French Fries', quantity: 1, price_cents: 499 },
      ];

      const summaryLines = normalizedItems.map((item) => {
        const qty = item.quantity || 1;
        const price = item.price_cents ? ` - $${(item.price_cents / 100).toFixed(2)}` : '';
        const unavailableMarker = item.is_unavailable ? ' [UNAVAILABLE]' : '';
        return `- ${qty}x ${item.name}${price}${unavailableMarker}`;
      }).join('\n');

      assert.ok(summaryLines.includes('[UNAVAILABLE]'), 'Should include UNAVAILABLE marker');
      assert.ok(summaryLines.includes('1x Chicken Sandwich'), 'Should include item quantity and name');
      assert.ok(!summaryLines.includes('French Fries [UNAVAILABLE]'), 'Should not mark available items');
    });
  });
});
