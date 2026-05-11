/**
 * Unit Tests: Order Matcher Service - Fuzzy Matching
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  levenshteinDistance,
  similarityScore,
  normalizeText,
  fuzzyMatchMenuItems,
  findBestMatch,
  buildEffectiveUnavailableItems,
} from '../../src/services/order-matcher.js';

describe('Order Matcher - Fuzzy Matching', () => {
  describe('levenshteinDistance', () => {
    it('should return 0 for identical strings', () => {
      assert.strictEqual(levenshteinDistance('chicken', 'chicken'), 0);
    });

    it('should return correct distance for single character difference', () => {
      assert.strictEqual(levenshteinDistance('cat', 'bat'), 1);
    });

    it('should return correct distance for multiple differences', () => {
      assert.strictEqual(levenshteinDistance('kitten', 'sitting'), 3);
    });

    it('should handle empty strings', () => {
      assert.strictEqual(levenshteinDistance('', 'abc'), 3);
      assert.strictEqual(levenshteinDistance('abc', ''), 3);
      assert.strictEqual(levenshteinDistance('', ''), 0);
    });

    it('should handle null/undefined', () => {
      assert.strictEqual(levenshteinDistance(null, 'abc'), 3);
      assert.strictEqual(levenshteinDistance('abc', null), 3);
    });

    it('should be case-sensitive', () => {
      assert.strictEqual(levenshteinDistance('ABC', 'abc'), 3);
    });
  });

  describe('similarityScore', () => {
    it('should return 1 for identical strings', () => {
      assert.strictEqual(similarityScore('chicken', 'chicken'), 1);
    });

    it('should return 0 for completely different strings', () => {
      const score = similarityScore('abc', 'xyz');
      assert.ok(score < 0.5);
    });

    it('should return high score for similar strings', () => {
      const score = similarityScore('chicken', 'chickn');
      assert.ok(score > 0.8);
    });

    it('should handle empty strings', () => {
      assert.strictEqual(similarityScore('', 'abc'), 0);
      assert.strictEqual(similarityScore('abc', ''), 0);
    });

    it('should return 0 for null/undefined', () => {
      assert.strictEqual(similarityScore(null, 'abc'), 0);
      assert.strictEqual(similarityScore('abc', null), 0);
    });
  });

  describe('normalizeText', () => {
    it('should lowercase text', () => {
      assert.strictEqual(normalizeText('CHICKEN KEBAB'), 'chicken kebab');
    });

    it('should expand "chix" to "chicken"', () => {
      assert.strictEqual(normalizeText('chix kebab'), 'chicken kebab');
    });

    it('should expand "chkn" to "chicken"', () => {
      assert.strictEqual(normalizeText('chkn wrap'), 'chicken wrap');
    });

    it('should expand "veg" to "vegetable"', () => {
      assert.strictEqual(normalizeText('veg platter'), 'vegetable platter');
    });

    it('should expand "veggie" to "vegetable"', () => {
      assert.strictEqual(normalizeText('veggie burger'), 'vegetable burger');
    });

    it('should expand "lg" to "large"', () => {
      assert.strictEqual(normalizeText('lg fries'), 'large fries');
    });

    it('should expand "sm" to "small"', () => {
      assert.strictEqual(normalizeText('sm drink'), 'small drink');
    });

    it('should expand "bbq" to "barbecue"', () => {
      assert.strictEqual(normalizeText('bbq wings'), 'barbecue wings');
    });

    it('should remove punctuation', () => {
      assert.strictEqual(normalizeText('chicken, kebab!'), 'chicken kebab');
    });

    it('should collapse multiple spaces', () => {
      assert.strictEqual(normalizeText('chicken   kebab'), 'chicken kebab');
    });

    it('should handle empty/null input', () => {
      assert.strictEqual(normalizeText(''), '');
      assert.strictEqual(normalizeText(null), '');
      assert.strictEqual(normalizeText(undefined), '');
    });

    it('should handle multiple abbreviations', () => {
      assert.strictEqual(normalizeText('lg chix wrap'), 'large chicken wrap');
    });
  });

  describe('fuzzyMatchMenuItems', () => {
    const menuItems = [
      { name: 'Chicken Kebab', price_cents: 1299 },
      { name: 'Falafel Pita Wrap', price_cents: 999 },
      { name: 'Beef Shawarma', price_cents: 1499 },
      { name: 'Vegetable Platter', price_cents: 1199 },
      { name: 'Grilled Chicken Salad', price_cents: 1099 },
      { name: 'Lamb Gyro', price_cents: 1399 },
      { name: 'Hummus Plate', price_cents: 799 },
    ];

    it('should match "chix kebab" to "Chicken Kebab"', () => {
      const matches = fuzzyMatchMenuItems('chix kebab', menuItems);
      assert.ok(matches.length > 0);
      assert.strictEqual(matches[0].item.name, 'Chicken Kebab');
    });

    it('should match "falafel wrap" to "Falafel Pita Wrap"', () => {
      const matches = fuzzyMatchMenuItems('falafel wrap', menuItems);
      assert.ok(matches.length > 0);
      assert.strictEqual(matches[0].item.name, 'Falafel Pita Wrap');
    });

    it('should match misspelled "chickin kebab"', () => {
      const matches = fuzzyMatchMenuItems('chickin kebab', menuItems);
      assert.ok(matches.length > 0);
      assert.strictEqual(matches[0].item.name, 'Chicken Kebab');
    });

    it('should match partial names like "shawarma"', () => {
      const matches = fuzzyMatchMenuItems('shawarma', menuItems);
      assert.ok(matches.length > 0);
      assert.strictEqual(matches[0].item.name, 'Beef Shawarma');
    });

    it('should match "veg platter" to "Vegetable Platter"', () => {
      const matches = fuzzyMatchMenuItems('veg platter', menuItems);
      assert.ok(matches.length > 0);
      assert.strictEqual(matches[0].item.name, 'Vegetable Platter');
    });

    it('should match "gyro" to "Lamb Gyro"', () => {
      const matches = fuzzyMatchMenuItems('gyro', menuItems);
      assert.ok(matches.length > 0);
      assert.strictEqual(matches[0].item.name, 'Lamb Gyro');
    });

    it('should respect maxResults option', () => {
      const matches = fuzzyMatchMenuItems('chicken', menuItems, { maxResults: 2 });
      assert.ok(matches.length <= 2);
    });

    it('should respect threshold option', () => {
      const lowThreshold = fuzzyMatchMenuItems('xyz', menuItems, { threshold: 0.1 });
      const highThreshold = fuzzyMatchMenuItems('xyz', menuItems, { threshold: 0.9 });
      assert.ok(lowThreshold.length >= highThreshold.length);
    });

    it('should return empty array for empty query', () => {
      const matches = fuzzyMatchMenuItems('', menuItems);
      assert.strictEqual(matches.length, 0);
    });

    it('should return empty array for null/undefined menu', () => {
      const matches = fuzzyMatchMenuItems('chicken', null);
      assert.strictEqual(matches.length, 0);
    });

    it('should include score in results', () => {
      const matches = fuzzyMatchMenuItems('chicken kebab', menuItems);
      assert.ok(matches.length > 0);
      assert.ok(typeof matches[0].score === 'number');
      assert.ok(matches[0].score >= 0 && matches[0].score <= 1);
    });

    it('should sort results by score descending', () => {
      const matches = fuzzyMatchMenuItems('chicken', menuItems);
      for (let i = 1; i < matches.length; i++) {
        assert.ok(matches[i - 1].score >= matches[i].score);
      }
    });

    it('should handle items without name property', () => {
      const itemsWithMissing = [
        { name: 'Chicken Kebab' },
        { price_cents: 999 },
        { name: 'Beef Shawarma' },
      ];
      const matches = fuzzyMatchMenuItems('chicken', itemsWithMissing);
      assert.ok(matches.length > 0);
    });
  });

  describe('findBestMatch', () => {
    const menuItems = [
      { name: 'Chicken Kebab', price_cents: 1299 },
      { name: 'Falafel Pita Wrap', price_cents: 999 },
      { name: 'Beef Shawarma', price_cents: 1499 },
    ];

    it('should return the best match for a query', () => {
      const match = findBestMatch('chix kebab', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Chicken Kebab');
    });

    it('should return null for no match above threshold', () => {
      const match = findBestMatch('pizza', menuItems, 0.9);
      assert.strictEqual(match, null);
    });

    it('should include score in result', () => {
      const match = findBestMatch('falafel wrap', menuItems);
      assert.ok(match !== null);
      assert.ok(typeof match.score === 'number');
    });

    it('should return null for empty query', () => {
      const match = findBestMatch('', menuItems);
      assert.strictEqual(match, null);
    });
  });

  describe('Real-world order scenarios', () => {
    const menuItems = [
      { name: 'Chicken Kebab Plate', price_cents: 1499 },
      { name: 'Falafel Pita Wrap', price_cents: 999 },
      { name: 'Beef Shawarma Wrap', price_cents: 1299 },
      { name: 'Grilled Chicken Salad', price_cents: 1099 },
      { name: 'Large French Fries', price_cents: 499 },
      { name: 'Small Hummus', price_cents: 399 },
      { name: 'Extra Pita Bread', price_cents: 199 },
      { name: 'BBQ Chicken Wings', price_cents: 1199 },
    ];

    it('should match "chkn kebab plate" to "Chicken Kebab Plate"', () => {
      const match = findBestMatch('chkn kebab plate', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Chicken Kebab Plate');
    });

    it('should match "lg fries" to "Large French Fries"', () => {
      const match = findBestMatch('lg fries', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Large French Fries');
    });

    it('should match "sm hummus" to "Small Hummus"', () => {
      const match = findBestMatch('sm hummus', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Small Hummus');
    });

    it('should match "bbq wings" to "BBQ Chicken Wings"', () => {
      const match = findBestMatch('bbq wings', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'BBQ Chicken Wings');
    });

    it('should match "xtra pita" to "Extra Pita Bread"', () => {
      const match = findBestMatch('xtra pita', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Extra Pita Bread');
    });

    it('should match "grld chicken salad" to "Grilled Chicken Salad"', () => {
      const match = findBestMatch('grld chicken salad', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Grilled Chicken Salad');
    });

    it('should match "beef shwarma" (common misspelling) to "Beef Shawarma Wrap"', () => {
      const match = findBestMatch('beef shwarma', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Beef Shawarma Wrap');
    });

    it('should match "falafle pita" (typo) to "Falafel Pita Wrap"', () => {
      const match = findBestMatch('falafle pita', menuItems);
      assert.ok(match !== null);
      assert.strictEqual(match.item.name, 'Falafel Pita Wrap');
    });
  });

  describe('buildEffectiveUnavailableItems', () => {
    it('should include auto out-of-stock items from menu cache', () => {
      const menuData = {
        categories: [
          {
            name: 'Appetizers',
            items: [
              { name: 'Falafel', out_of_stock: true },
              { name: 'Hummus', out_of_stock: false },
            ],
          },
        ],
      };

      const unavailable = buildEffectiveUnavailableItems({
        menuData,
      });

      assert.strictEqual(unavailable.get('falafel'), 'Out of stock on POS');
      assert.strictEqual(unavailable.has('hummus'), false);
    });
  });
});
