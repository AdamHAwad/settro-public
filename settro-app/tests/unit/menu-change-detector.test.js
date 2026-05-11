/**
 * Unit Tests: Menu Change Detector Service
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  detectMenuChanges,
  formatPrice,
  generateDiffSummary,
} from '../../src/services/menu-change-detector.js';

describe('Menu Change Detector Service', () => {
  describe('detectMenuChanges', () => {
    it('should return empty changes when both menus are null', () => {
      const changes = detectMenuChanges(null, null);

      assert.strictEqual(changes.hasSignificantChanges, false);
      assert.strictEqual(changes.newItems.length, 0);
      assert.strictEqual(changes.removedItems.length, 0);
      assert.strictEqual(changes.priceIncreases.length, 0);
      assert.strictEqual(changes.priceDecreases.length, 0);
    });

    it('should return empty changes when old menu is null', () => {
      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const changes = detectMenuChanges(null, newMenu);

      assert.strictEqual(changes.hasSignificantChanges, false);
    });

    it('should detect new items', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [
              { name: 'Fries', price_cents: 500 },
              { name: 'Onion Rings', price_cents: 600 },
            ],
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu);

      assert.strictEqual(changes.hasSignificantChanges, true);
      assert.strictEqual(changes.newItems.length, 1);
      assert.strictEqual(changes.newItems[0].name, 'Onion Rings');
      assert.strictEqual(changes.newItems[0].price_cents, 600);
      assert.strictEqual(changes.newItems[0].category, 'Appetizers');
    });

    it('should detect removed items', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [
              { name: 'Fries', price_cents: 500 },
              { name: 'Onion Rings', price_cents: 600 },
            ],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu);

      assert.strictEqual(changes.hasSignificantChanges, true);
      assert.strictEqual(changes.removedItems.length, 1);
      assert.strictEqual(changes.removedItems[0].name, 'Onion Rings');
    });

    it('should detect price increases above threshold', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 600 }], // 20% increase
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu, 10);

      assert.strictEqual(changes.hasSignificantChanges, true);
      assert.strictEqual(changes.priceIncreases.length, 1);
      assert.strictEqual(changes.priceIncreases[0].name, 'Fries');
      assert.strictEqual(changes.priceIncreases[0].old_price_cents, 500);
      assert.strictEqual(changes.priceIncreases[0].new_price_cents, 600);
      assert.strictEqual(changes.priceIncreases[0].change_percent, 20);
    });

    it('should detect price decreases above threshold', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 600 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }], // ~17% decrease
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu, 10);

      assert.strictEqual(changes.hasSignificantChanges, true);
      assert.strictEqual(changes.priceDecreases.length, 1);
      assert.strictEqual(changes.priceDecreases[0].name, 'Fries');
      assert.ok(changes.priceDecreases[0].change_percent < 0);
    });

    it('should ignore price changes below threshold', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 520 }], // 4% increase
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu, 10);

      assert.strictEqual(changes.hasSignificantChanges, false);
      assert.strictEqual(changes.priceIncreases.length, 0);
      assert.strictEqual(changes.priceDecreases.length, 0);
    });

    it('should respect custom price threshold', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 520 }], // 4% increase
          },
        ],
      };

      // With 3% threshold, this should be detected
      const changes = detectMenuChanges(oldMenu, newMenu, 3);

      assert.strictEqual(changes.hasSignificantChanges, true);
      assert.strictEqual(changes.priceIncreases.length, 1);
    });

    it('should handle case-insensitive item name matching', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'French Fries', price_cents: 500 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'french fries', price_cents: 600 }],
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu);

      // Should detect as price change, not new/removed item
      assert.strictEqual(changes.newItems.length, 0);
      assert.strictEqual(changes.removedItems.length, 0);
      assert.strictEqual(changes.priceIncreases.length, 1);
    });

    it('should handle multiple categories', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
          {
            name: 'Entrees',
            items: [{ name: 'Burger', price_cents: 1200 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [
              { name: 'Fries', price_cents: 500 },
              { name: 'Nachos', price_cents: 800 },
            ],
          },
          {
            name: 'Entrees',
            items: [{ name: 'Burger', price_cents: 1400 }], // Price increase
          },
          {
            name: 'Desserts',
            items: [{ name: 'Ice Cream', price_cents: 400 }],
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu, 10);

      assert.strictEqual(changes.hasSignificantChanges, true);
      assert.strictEqual(changes.newItems.length, 2); // Nachos and Ice Cream
      assert.strictEqual(changes.priceIncreases.length, 1); // Burger
    });

    it('should skip items with null prices for price comparison', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: null }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu);

      // Should not detect price change when old price is null
      assert.strictEqual(changes.priceIncreases.length, 0);
      assert.strictEqual(changes.priceDecreases.length, 0);
    });

    it('should handle priceCents property (alternative format)', () => {
      const oldMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', priceCents: 500 }],
          },
        ],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', priceCents: 600 }],
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu, 10);

      assert.strictEqual(changes.priceIncreases.length, 1);
    });

    it('should handle empty categories array', () => {
      const oldMenu = { categories: [] };
      const newMenu = { categories: [] };

      const changes = detectMenuChanges(oldMenu, newMenu);

      assert.strictEqual(changes.hasSignificantChanges, false);
    });

    it('should handle missing items array in category', () => {
      const oldMenu = {
        categories: [{ name: 'Appetizers' }],
      };

      const newMenu = {
        categories: [
          {
            name: 'Appetizers',
            items: [{ name: 'Fries', price_cents: 500 }],
          },
        ],
      };

      const changes = detectMenuChanges(oldMenu, newMenu);

      assert.strictEqual(changes.newItems.length, 1);
    });
  });

  describe('formatPrice', () => {
    it('should format cents to dollars', () => {
      assert.strictEqual(formatPrice(500), '$5.00');
      assert.strictEqual(formatPrice(1299), '$12.99');
      assert.strictEqual(formatPrice(99), '$0.99');
    });

    it('should return N/A for null', () => {
      assert.strictEqual(formatPrice(null), 'N/A');
    });

    it('should return N/A for undefined', () => {
      assert.strictEqual(formatPrice(undefined), 'N/A');
    });

    it('should handle zero', () => {
      assert.strictEqual(formatPrice(0), '$0.00');
    });
  });

  describe('generateDiffSummary', () => {
    it('should generate summary for new items', () => {
      const changes = {
        newItems: [{ name: 'Fries', price_cents: 500, category: 'Appetizers' }],
        removedItems: [],
        priceIncreases: [],
        priceDecreases: [],
        hasSignificantChanges: true,
      };

      const summary = generateDiffSummary(changes);

      assert.ok(summary.includes('NEW ITEMS (1)'));
      assert.ok(summary.includes('+ Fries'));
      assert.ok(summary.includes('$5.00'));
      assert.ok(summary.includes('Appetizers'));
    });

    it('should generate summary for removed items', () => {
      const changes = {
        newItems: [],
        removedItems: [{ name: 'Onion Rings', price_cents: 600, category: 'Appetizers' }],
        priceIncreases: [],
        priceDecreases: [],
        hasSignificantChanges: true,
      };

      const summary = generateDiffSummary(changes);

      assert.ok(summary.includes('REMOVED ITEMS (1)'));
      assert.ok(summary.includes('- Onion Rings'));
    });

    it('should generate summary for price changes', () => {
      const changes = {
        newItems: [],
        removedItems: [],
        priceIncreases: [{
          name: 'Burger',
          category: 'Entrees',
          old_price_cents: 1000,
          new_price_cents: 1200,
          change_percent: 20,
        }],
        priceDecreases: [{
          name: 'Fries',
          category: 'Appetizers',
          old_price_cents: 600,
          new_price_cents: 500,
          change_percent: -16.7,
        }],
        hasSignificantChanges: true,
      };

      const summary = generateDiffSummary(changes);

      assert.ok(summary.includes('PRICE INCREASES (1)'));
      assert.ok(summary.includes('Burger'));
      assert.ok(summary.includes('$10.00'));
      assert.ok(summary.includes('$12.00'));
      assert.ok(summary.includes('+20%'));

      assert.ok(summary.includes('PRICE DECREASES (1)'));
      assert.ok(summary.includes('Fries'));
    });

    it('should return "no changes" message when empty', () => {
      const changes = {
        newItems: [],
        removedItems: [],
        priceIncreases: [],
        priceDecreases: [],
        hasSignificantChanges: false,
      };

      const summary = generateDiffSummary(changes);

      assert.strictEqual(summary, 'No significant menu changes detected.');
    });

    it('should handle items without prices', () => {
      const changes = {
        newItems: [{ name: 'Market Price Fish', price_cents: null, category: 'Specials' }],
        removedItems: [],
        priceIncreases: [],
        priceDecreases: [],
        hasSignificantChanges: true,
      };

      const summary = generateDiffSummary(changes);

      assert.ok(summary.includes('Market Price Fish'));
      // Should not include price or include N/A
    });
  });
});
