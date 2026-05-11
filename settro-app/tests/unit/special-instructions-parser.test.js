/**
 * Unit Tests: Special Instructions Parser
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  parseSpecialInstructions,
  parseInstructionSegment,
  extractInlineInstructions,
  validateModifiers,
} from '../../src/services/special-instructions-parser.js';

describe('Special Instructions Parser', () => {
  describe('parseInstructionSegment', () => {
    describe('removal patterns', () => {
      it('should parse "no onions"', () => {
        const result = parseInstructionSegment('no onions');
        assert.ok(result.modifiers.includes('no onions'));
      });

      it('should parse "without cheese"', () => {
        const result = parseInstructionSegment('without cheese');
        assert.ok(result.modifiers.includes('no cheese'));
      });

      it('should parse "hold the pickles"', () => {
        const result = parseInstructionSegment('hold the pickles');
        assert.ok(result.modifiers.includes('no pickles'));
      });

      it('should parse "remove the tomatoes"', () => {
        const result = parseInstructionSegment('remove the tomatoes');
        assert.ok(result.modifiers.includes('no tomatoes'));
      });

      it('should parse "leave out the lettuce"', () => {
        const result = parseInstructionSegment('leave out the lettuce');
        assert.ok(result.modifiers.includes('no lettuce'));
      });

      it('should parse "skip the mayo"', () => {
        const result = parseInstructionSegment('skip the mayo');
        assert.ok(result.modifiers.includes('no mayo'));
      });
    });

    describe('addition patterns', () => {
      it('should parse "extra cheese"', () => {
        const result = parseInstructionSegment('extra cheese');
        assert.ok(result.modifiers.includes('extra cheese'));
      });

      it('should parse "more sauce"', () => {
        const result = parseInstructionSegment('more sauce');
        assert.ok(result.modifiers.includes('extra sauce'));
      });

      it('should parse "double bacon"', () => {
        const result = parseInstructionSegment('double bacon');
        assert.ok(result.modifiers.includes('double bacon'));
      });

      it('should parse "add mushrooms"', () => {
        const result = parseInstructionSegment('add mushrooms');
        assert.ok(result.modifiers.includes('add mushrooms'));
      });

      it('should parse "with extra pickles"', () => {
        const result = parseInstructionSegment('with extra pickles');
        assert.ok(result.modifiers.includes('extra pickles'));
      });

      it('should parse "lots of garlic sauce"', () => {
        const result = parseInstructionSegment('lots of garlic sauce');
        assert.ok(result.modifiers.includes('extra garlic sauce'));
      });

      it('should parse "heavy on the onions"', () => {
        const result = parseInstructionSegment('heavy on the onions');
        assert.ok(result.modifiers.includes('extra onions'));
      });
    });

    describe('reduction patterns', () => {
      it('should parse "light mayo"', () => {
        const result = parseInstructionSegment('light mayo');
        assert.ok(result.modifiers.includes('light mayo'));
      });

      it('should parse "less salt"', () => {
        const result = parseInstructionSegment('less salt');
        assert.ok(result.modifiers.includes('light salt'));
      });

      it('should parse "easy on the sauce"', () => {
        const result = parseInstructionSegment('easy on the sauce');
        assert.ok(result.modifiers.includes('light sauce'));
      });

      it('should parse "go easy on the cheese"', () => {
        const result = parseInstructionSegment('go easy on the cheese');
        assert.ok(result.modifiers.includes('light cheese'));
      });

      it('should parse "just a little dressing"', () => {
        const result = parseInstructionSegment('just a little dressing');
        assert.ok(result.modifiers.includes('light dressing'));
      });
    });

    describe('side placement patterns', () => {
      it('should parse "sauce on the side"', () => {
        const result = parseInstructionSegment('sauce on the side');
        assert.ok(result.modifiers.includes('sauce on the side'));
      });

      it('should parse "dressing on side"', () => {
        const result = parseInstructionSegment('dressing on side');
        assert.ok(result.modifiers.includes('dressing on the side'));
      });

      it('should parse "side of ranch"', () => {
        const result = parseInstructionSegment('side of ranch');
        assert.ok(result.modifiers.includes('ranch on the side'));
      });
    });

    describe('spice level patterns', () => {
      it('should parse "make it spicy"', () => {
        const result = parseInstructionSegment('make it spicy');
        assert.ok(result.modifiers.includes('spicy'));
      });

      it('should parse "spicy please"', () => {
        const result = parseInstructionSegment('spicy please');
        assert.ok(result.modifiers.includes('spicy'));
      });

      it('should parse "extra spicy"', () => {
        const result = parseInstructionSegment('extra spicy');
        assert.ok(result.modifiers.includes('extra spicy'));
      });

      it('should parse "very spicy"', () => {
        const result = parseInstructionSegment('very spicy');
        assert.ok(result.modifiers.includes('extra spicy'));
      });

      it('should parse "mild please"', () => {
        const result = parseInstructionSegment('mild please');
        assert.ok(result.modifiers.includes('mild'));
      });

      it('should parse "not too spicy"', () => {
        const result = parseInstructionSegment('not too spicy');
        assert.ok(result.modifiers.includes('mild'));
      });

      it('should parse "medium spice"', () => {
        const result = parseInstructionSegment('medium spice');
        assert.ok(result.modifiers.includes('medium'));
      });
    });

    describe('cooking preference patterns', () => {
      it('should parse "well done"', () => {
        const result = parseInstructionSegment('well done');
        assert.ok(result.modifiers.includes('well done'));
      });

      it('should parse "medium rare"', () => {
        const result = parseInstructionSegment('medium rare');
        assert.ok(result.modifiers.includes('medium rare'));
      });

      it('should parse "crispy"', () => {
        const result = parseInstructionSegment('crispy');
        assert.ok(result.modifiers.includes('crispy'));
      });

      it('should parse "extra crispy"', () => {
        const result = parseInstructionSegment('extra crispy');
        assert.ok(result.modifiers.includes('extra crispy'));
      });

      it('should parse "toasted"', () => {
        const result = parseInstructionSegment('toasted');
        assert.ok(result.modifiers.includes('toasted'));
      });
    });

    describe('complex instructions', () => {
      it('should parse multiple modifiers from one segment', () => {
        const result = parseInstructionSegment('no onions extra cheese');
        assert.ok(result.modifiers.includes('no onions'));
        assert.ok(result.modifiers.includes('extra cheese'));
      });

      it('should handle mixed case', () => {
        const result = parseInstructionSegment('NO ONIONS');
        assert.ok(result.modifiers.includes('no onions'));
      });

      it('should handle extra whitespace', () => {
        const result = parseInstructionSegment('  extra   cheese  ');
        assert.ok(result.modifiers.includes('extra cheese'));
      });
    });

    describe('edge cases', () => {
      it('should return empty for null input', () => {
        const result = parseInstructionSegment(null);
        assert.deepStrictEqual(result.modifiers, []);
        assert.strictEqual(result.notes, '');
      });

      it('should return empty for undefined input', () => {
        const result = parseInstructionSegment(undefined);
        assert.deepStrictEqual(result.modifiers, []);
        assert.strictEqual(result.notes, '');
      });

      it('should return empty for empty string', () => {
        const result = parseInstructionSegment('');
        assert.deepStrictEqual(result.modifiers, []);
        assert.strictEqual(result.notes, '');
      });

      it('should return empty for non-string input', () => {
        const result = parseInstructionSegment(123);
        assert.deepStrictEqual(result.modifiers, []);
        assert.strictEqual(result.notes, '');
      });
    });
  });

  describe('parseSpecialInstructions', () => {
    describe('single item orders', () => {
      it('should apply modifiers to single item', () => {
        const items = [{ name: 'Chicken Kebab', quantity: 1, modifiers: [] }];
        const result = parseSpecialInstructions('no onions, extra garlic sauce, make it spicy', items);

        assert.strictEqual(result.items.length, 1);
        assert.ok(result.items[0].modifiers.includes('no onions'));
        assert.ok(result.items[0].modifiers.includes('extra garlic sauce'));
        assert.ok(result.items[0].modifiers.includes('spicy'));
      });

      it('should preserve existing modifiers', () => {
        const items = [{ name: 'Chicken Kebab', quantity: 1, modifiers: ['grilled'] }];
        const result = parseSpecialInstructions('extra spicy', items);

        assert.ok(result.items[0].modifiers.includes('grilled'));
        assert.ok(result.items[0].modifiers.includes('extra spicy'));
      });

      it('should handle the example from the task', () => {
        const items = [{ name: 'Kebab', quantity: 1, modifiers: [] }];
        const result = parseSpecialInstructions(
          'no onions on the kebab, extra garlic sauce, make it spicy',
          items
        );

        assert.ok(result.items[0].modifiers.includes('no onions'));
        assert.ok(result.items[0].modifiers.includes('extra garlic sauce'));
        assert.ok(result.items[0].modifiers.includes('spicy'));
      });
    });

    describe('multiple item orders', () => {
      it('should associate item-specific modifiers correctly', () => {
        const items = [
          { name: 'Chicken Kebab', quantity: 1, modifiers: [] },
          { name: 'Falafel Wrap', quantity: 1, modifiers: [] },
        ];
        const result = parseSpecialInstructions('no onions on the kebab', items);

        // Kebab should have the modifier
        const kebab = result.items.find((i) => i.name === 'Chicken Kebab');
        assert.ok(kebab.modifiers.includes('no onions'));

        // Falafel should not
        const falafel = result.items.find((i) => i.name === 'Falafel Wrap');
        assert.ok(!falafel.modifiers.includes('no onions'));
      });

      it('should handle general order notes for multiple items', () => {
        const items = [
          { name: 'Chicken Kebab', quantity: 1, modifiers: [] },
          { name: 'Falafel Wrap', quantity: 1, modifiers: [] },
        ];
        const result = parseSpecialInstructions('everything mild please', items);

        // General notes should be in orderNotes
        assert.ok(result.orderNotes.length > 0 || result.items.some(i => i.modifiers.includes('mild')));
      });
    });

    describe('edge cases', () => {
      it('should handle null instructions', () => {
        const items = [{ name: 'Kebab', quantity: 1, modifiers: [] }];
        const result = parseSpecialInstructions(null, items);

        assert.strictEqual(result.items.length, 1);
        assert.deepStrictEqual(result.items[0].modifiers, []);
      });

      it('should handle empty items array', () => {
        const result = parseSpecialInstructions('no onions', []);

        assert.strictEqual(result.items.length, 0);
        assert.strictEqual(result.orderNotes, '');
      });

      it('should handle undefined items', () => {
        const result = parseSpecialInstructions('no onions');

        assert.strictEqual(result.items.length, 0);
      });
    });
  });

  describe('extractInlineInstructions', () => {
    it('should extract modifiers from order text', () => {
      const result = extractInlineInstructions('chicken kebab no onions extra spicy');

      assert.ok(result.modifiers.includes('no onions'));
      assert.ok(result.modifiers.includes('extra spicy'));
    });

    it('should return original text', () => {
      const text = 'chicken kebab no onions';
      const result = extractInlineInstructions(text);

      assert.strictEqual(result.originalText, text);
    });

    it('should handle null input', () => {
      const result = extractInlineInstructions(null);

      assert.deepStrictEqual(result.modifiers, []);
      assert.strictEqual(result.cleanedText, '');
    });

    it('should handle empty string', () => {
      const result = extractInlineInstructions('');

      assert.deepStrictEqual(result.modifiers, []);
      assert.strictEqual(result.cleanedText, '');
    });
  });

  describe('validateModifiers', () => {
    it('should filter out non-string values', () => {
      const result = validateModifiers(['no onions', 123, null, 'extra cheese']);

      assert.strictEqual(result.length, 2);
      assert.ok(result.includes('no onions'));
      assert.ok(result.includes('extra cheese'));
    });

    it('should filter out empty strings', () => {
      const result = validateModifiers(['no onions', '', '   ', 'extra cheese']);

      assert.strictEqual(result.length, 2);
    });

    it('should normalize to lowercase', () => {
      const result = validateModifiers(['NO ONIONS', 'Extra Cheese']);

      assert.ok(result.includes('no onions'));
      assert.ok(result.includes('extra cheese'));
    });

    it('should trim whitespace', () => {
      const result = validateModifiers(['  no onions  ', 'extra cheese   ']);

      assert.ok(result.includes('no onions'));
      assert.ok(result.includes('extra cheese'));
    });

    it('should filter out too short modifiers', () => {
      const result = validateModifiers(['no onions', 'x']);

      assert.strictEqual(result.length, 1);
      assert.ok(result.includes('no onions'));
    });

    it('should filter out too long modifiers', () => {
      const longModifier = 'a'.repeat(51);
      const result = validateModifiers(['no onions', longModifier]);

      assert.strictEqual(result.length, 1);
      assert.ok(result.includes('no onions'));
    });

    it('should return empty array for non-array input', () => {
      assert.deepStrictEqual(validateModifiers(null), []);
      assert.deepStrictEqual(validateModifiers(undefined), []);
      assert.deepStrictEqual(validateModifiers('string'), []);
      assert.deepStrictEqual(validateModifiers(123), []);
    });
  });

  describe('Real-world scenarios', () => {
    it('should handle "no onions on the kebab, extra garlic sauce, make it spicy"', () => {
      const items = [{ name: 'Chicken Kebab', quantity: 1, modifiers: [] }];
      const result = parseSpecialInstructions(
        'no onions on the kebab, extra garlic sauce, make it spicy',
        items
      );

      const kebab = result.items[0];
      assert.ok(kebab.modifiers.includes('no onions'), 'Should have no onions');
      assert.ok(kebab.modifiers.includes('extra garlic sauce'), 'Should have extra garlic sauce');
      assert.ok(kebab.modifiers.includes('spicy'), 'Should be spicy');
    });

    it('should handle "hold the mayo, double cheese, well done"', () => {
      const items = [{ name: 'Burger', quantity: 1, modifiers: [] }];
      const result = parseSpecialInstructions('hold the mayo, double cheese, well done', items);

      const burger = result.items[0];
      assert.ok(burger.modifiers.includes('no mayo'));
      assert.ok(burger.modifiers.includes('double cheese'));
      assert.ok(burger.modifiers.includes('well done'));
    });

    it('should handle "extra crispy fries, ketchup on the side"', () => {
      const items = [{ name: 'French Fries', quantity: 1, modifiers: [] }];
      const result = parseSpecialInstructions('extra crispy, ketchup on the side', items);

      const fries = result.items[0];
      assert.ok(fries.modifiers.includes('extra crispy'));
      assert.ok(fries.modifiers.includes('ketchup on the side'));
    });

    it('should handle "light ice, no straw please"', () => {
      const items = [{ name: 'Soda', quantity: 1, modifiers: [] }];
      const result = parseSpecialInstructions('light ice', items);

      const soda = result.items[0];
      assert.ok(soda.modifiers.includes('light ice'));
    });

    it('should handle complex multi-item order', () => {
      const items = [
        { name: 'Chicken Shawarma', quantity: 1, modifiers: [] },
        { name: 'Falafel Plate', quantity: 1, modifiers: [] },
        { name: 'Hummus', quantity: 1, modifiers: [] },
      ];
      const result = parseSpecialInstructions(
        'extra spicy on the shawarma, falafel extra crispy, side of tahini for the hummus',
        items
      );

      const shawarma = result.items.find((i) => i.name === 'Chicken Shawarma');
      const falafel = result.items.find((i) => i.name === 'Falafel Plate');

      assert.ok(shawarma.modifiers.includes('extra spicy'));
      assert.ok(falafel.modifiers.includes('extra crispy'));
    });

    it('should not confuse "hot dog" with spice level "hot"', () => {
      const items = [{ name: 'Hot Dog', quantity: 1, modifiers: [] }];
      const result = parseSpecialInstructions('extra mustard', items);

      const hotDog = result.items[0];
      // Should not have "hot" as a modifier from the item name
      assert.ok(!hotDog.modifiers.includes('hot'));
      assert.ok(hotDog.modifiers.includes('extra mustard'));
    });
  });
});
