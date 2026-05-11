/**
 * Unit Tests: Modifier Conflict Detector
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';

// Test the conflict detection functions directly
// Reimplementing the logic here to test without DB dependencies
describe('Modifier Conflict Detector', () => {
  // Default conflict rules (same as in the service)
  const DEFAULT_CONFLICT_RULES = [
    { group: 'cheese', modifiers: ['no cheese', 'extra cheese', 'light cheese', 'double cheese'] },
    { group: 'onions', modifiers: ['no onions', 'extra onions', 'grilled onions', 'raw onions'] },
    { group: 'lettuce', modifiers: ['no lettuce', 'extra lettuce', 'light lettuce'] },
    { group: 'tomato', modifiers: ['no tomato', 'extra tomato', 'light tomato', 'no tomatoes', 'extra tomatoes'] },
    { group: 'pickles', modifiers: ['no pickles', 'extra pickles', 'light pickles'] },
    { group: 'mayo', modifiers: ['no mayo', 'extra mayo', 'light mayo', 'no mayonnaise', 'extra mayonnaise'] },
    { group: 'sauce', modifiers: ['no sauce', 'extra sauce', 'light sauce', 'sauce on the side'] },
    { group: 'spice', modifiers: ['mild', 'medium', 'hot', 'extra hot', 'no spice', 'extra spicy'] },
    { group: 'ice', modifiers: ['no ice', 'extra ice', 'light ice'] },
    { group: 'salt', modifiers: ['no salt', 'extra salt', 'light salt', 'unsalted'] },
  ];

  function normalizeModifier(modifier) {
    return modifier.toLowerCase().trim().replace(/\s+/g, ' ');
  }

  function buildConflictMap(conflictRules) {
    const conflictMap = new Map();

    for (const rule of conflictRules) {
      const normalizedModifiers = rule.modifiers.map(normalizeModifier);
      for (const mod of normalizedModifiers) {
        conflictMap.set(mod, {
          group: rule.group,
          conflictsWith: normalizedModifiers.filter(m => m !== mod),
        });
      }
    }

    return conflictMap;
  }

  function detectItemConflicts(modifiers, conflictRules) {
    if (!modifiers || modifiers.length < 2) {
      return [];
    }

    const conflictMap = buildConflictMap(conflictRules);
    const normalizedModifiers = modifiers.map(normalizeModifier);
    const conflicts = [];

    for (let i = 0; i < normalizedModifiers.length; i++) {
      const mod1 = normalizedModifiers[i];
      const mod1Info = conflictMap.get(mod1);

      if (!mod1Info) continue;

      for (let j = i + 1; j < normalizedModifiers.length; j++) {
        const mod2 = normalizedModifiers[j];

        if (mod1Info.conflictsWith.includes(mod2)) {
          conflicts.push({
            group: mod1Info.group,
            modifier1: modifiers[i],
            modifier2: modifiers[j],
            message: `"${modifiers[i]}" and "${modifiers[j]}" conflict - please choose one`,
          });
        }
      }
    }

    return conflicts;
  }

  function detectOrderConflicts(normalizedItems, conflictRules) {
    if (!normalizedItems || normalizedItems.length === 0) {
      return { conflicts: [], hasConflicts: false };
    }

    const allConflicts = [];

    for (const item of normalizedItems) {
      if (!item.modifiers || item.modifiers.length === 0) {
        continue;
      }

      const itemConflicts = detectItemConflicts(item.modifiers, conflictRules);

      if (itemConflicts.length > 0) {
        allConflicts.push({
          itemName: item.name,
          quantity: item.quantity || 1,
          conflicts: itemConflicts,
        });
      }
    }

    return {
      conflicts: allConflicts,
      hasConflicts: allConflicts.length > 0,
    };
  }

  function formatConflictWarning(conflictItems) {
    if (!conflictItems || conflictItems.length === 0) {
      return '';
    }

    const warnings = conflictItems.map(item => {
      const conflictMessages = item.conflicts.map(c => `  • ${c.message}`).join('\n');
      return `${item.itemName}:\n${conflictMessages}`;
    });

    return `\n\nModifier conflicts detected:\n${warnings.join('\n\n')}\n\nPlease reply with your preferred choice for each conflict.`;
  }

  describe('detectItemConflicts', () => {
    it('should detect cheese conflicts', () => {
      const modifiers = ['no cheese', 'extra cheese'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 1);
      assert.strictEqual(conflicts[0].group, 'cheese');
      assert.strictEqual(conflicts[0].modifier1, 'no cheese');
      assert.strictEqual(conflicts[0].modifier2, 'extra cheese');
    });

    it('should detect onion conflicts', () => {
      const modifiers = ['no onions', 'grilled onions'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 1);
      assert.strictEqual(conflicts[0].group, 'onions');
    });

    it('should detect multiple conflicts in same item', () => {
      const modifiers = ['no cheese', 'extra cheese', 'no onions', 'extra onions'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 2);
      const groups = conflicts.map(c => c.group);
      assert.ok(groups.includes('cheese'), 'Should include cheese conflict');
      assert.ok(groups.includes('onions'), 'Should include onions conflict');
    });

    it('should not detect conflicts for non-conflicting modifiers', () => {
      const modifiers = ['no cheese', 'extra onions', 'mild'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 0);
    });

    it('should not detect conflicts for single modifier', () => {
      const modifiers = ['no cheese'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 0);
    });

    it('should not detect conflicts for empty modifiers', () => {
      const conflicts = detectItemConflicts([], DEFAULT_CONFLICT_RULES);
      assert.strictEqual(conflicts.length, 0);
    });

    it('should not detect conflicts for null modifiers', () => {
      const conflicts = detectItemConflicts(null, DEFAULT_CONFLICT_RULES);
      assert.strictEqual(conflicts.length, 0);
    });

    it('should handle case-insensitive matching', () => {
      const modifiers = ['No Cheese', 'EXTRA CHEESE'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 1);
      assert.strictEqual(conflicts[0].group, 'cheese');
    });

    it('should handle extra whitespace', () => {
      const modifiers = ['no  cheese', 'extra cheese'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 1);
    });

    it('should not flag unknown modifiers', () => {
      const modifiers = ['extra bacon', 'no bacon', 'add mushrooms'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 0);
    });

    it('should detect spice level conflicts', () => {
      const modifiers = ['mild', 'extra hot'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 1);
      assert.strictEqual(conflicts[0].group, 'spice');
    });

    it('should detect three-way conflicts as multiple pairs', () => {
      const modifiers = ['no cheese', 'extra cheese', 'light cheese'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      // Should find 3 conflicts: no-extra, no-light, extra-light
      assert.strictEqual(conflicts.length, 3);
    });
  });

  describe('detectOrderConflicts', () => {
    it('should detect conflicts in single item', () => {
      const items = [
        { name: 'Cheeseburger', quantity: 1, modifiers: ['no cheese', 'extra cheese'] },
      ];
      const result = detectOrderConflicts(items, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(result.hasConflicts, true);
      assert.strictEqual(result.conflicts.length, 1);
      assert.strictEqual(result.conflicts[0].itemName, 'Cheeseburger');
    });

    it('should detect conflicts in multiple items', () => {
      const items = [
        { name: 'Cheeseburger', quantity: 1, modifiers: ['no cheese', 'extra cheese'] },
        { name: 'Hot Dog', quantity: 1, modifiers: ['no onions', 'grilled onions'] },
      ];
      const result = detectOrderConflicts(items, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(result.hasConflicts, true);
      assert.strictEqual(result.conflicts.length, 2);
    });

    it('should not flag items without conflicts', () => {
      const items = [
        { name: 'Cheeseburger', quantity: 1, modifiers: ['no cheese', 'extra onions'] },
        { name: 'Hot Dog', quantity: 1, modifiers: ['extra pickles'] },
      ];
      const result = detectOrderConflicts(items, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(result.hasConflicts, false);
      assert.strictEqual(result.conflicts.length, 0);
    });

    it('should handle items without modifiers', () => {
      const items = [
        { name: 'Fries', quantity: 1 },
        { name: 'Soda', quantity: 1, modifiers: [] },
      ];
      const result = detectOrderConflicts(items, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(result.hasConflicts, false);
      assert.strictEqual(result.conflicts.length, 0);
    });

    it('should handle empty order', () => {
      const result = detectOrderConflicts([], DEFAULT_CONFLICT_RULES);

      assert.strictEqual(result.hasConflicts, false);
      assert.strictEqual(result.conflicts.length, 0);
    });

    it('should include quantity in conflict result', () => {
      const items = [
        { name: 'Cheeseburger', quantity: 2, modifiers: ['no cheese', 'extra cheese'] },
      ];
      const result = detectOrderConflicts(items, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(result.conflicts[0].quantity, 2);
    });

    it('should default quantity to 1 if not specified', () => {
      const items = [
        { name: 'Cheeseburger', modifiers: ['no cheese', 'extra cheese'] },
      ];
      const result = detectOrderConflicts(items, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(result.conflicts[0].quantity, 1);
    });
  });

  describe('formatConflictWarning', () => {
    it('should format single conflict correctly', () => {
      const conflictItems = [
        {
          itemName: 'Cheeseburger',
          quantity: 1,
          conflicts: [
            {
              group: 'cheese',
              modifier1: 'no cheese',
              modifier2: 'extra cheese',
              message: '"no cheese" and "extra cheese" conflict - please choose one',
            },
          ],
        },
      ];
      const warning = formatConflictWarning(conflictItems);

      assert.ok(warning.includes('Modifier conflicts detected'), 'Should include header');
      assert.ok(warning.includes('Cheeseburger'), 'Should include item name');
      assert.ok(warning.includes('"no cheese" and "extra cheese"'), 'Should include conflict details');
      assert.ok(warning.includes('please choose one'), 'Should include instruction');
      assert.ok(warning.includes('Please reply with your preferred choice'), 'Should include call to action');
    });

    it('should format multiple conflicts correctly', () => {
      const conflictItems = [
        {
          itemName: 'Cheeseburger',
          quantity: 1,
          conflicts: [
            { group: 'cheese', modifier1: 'no cheese', modifier2: 'extra cheese', message: '"no cheese" and "extra cheese" conflict - please choose one' },
          ],
        },
        {
          itemName: 'Hot Dog',
          quantity: 1,
          conflicts: [
            { group: 'onions', modifier1: 'no onions', modifier2: 'grilled onions', message: '"no onions" and "grilled onions" conflict - please choose one' },
          ],
        },
      ];
      const warning = formatConflictWarning(conflictItems);

      assert.ok(warning.includes('Cheeseburger'), 'Should include first item');
      assert.ok(warning.includes('Hot Dog'), 'Should include second item');
    });

    it('should return empty string for no conflicts', () => {
      const warning = formatConflictWarning([]);
      assert.strictEqual(warning, '');
    });

    it('should return empty string for null input', () => {
      const warning = formatConflictWarning(null);
      assert.strictEqual(warning, '');
    });

    it('should format multiple conflicts in same item', () => {
      const conflictItems = [
        {
          itemName: 'Loaded Burger',
          quantity: 1,
          conflicts: [
            { group: 'cheese', modifier1: 'no cheese', modifier2: 'extra cheese', message: '"no cheese" and "extra cheese" conflict - please choose one' },
            { group: 'onions', modifier1: 'no onions', modifier2: 'extra onions', message: '"no onions" and "extra onions" conflict - please choose one' },
          ],
        },
      ];
      const warning = formatConflictWarning(conflictItems);

      assert.ok(warning.includes('cheese'), 'Should include cheese conflict');
      assert.ok(warning.includes('onions'), 'Should include onions conflict');
    });
  });

  describe('Custom Conflict Rules', () => {
    it('should support custom conflict rules', () => {
      const customRules = [
        { group: 'protein', modifiers: ['chicken', 'beef', 'tofu', 'shrimp'] },
        { group: 'size', modifiers: ['small', 'medium', 'large'] },
      ];

      const modifiers = ['chicken', 'beef'];
      const conflicts = detectItemConflicts(modifiers, customRules);

      assert.strictEqual(conflicts.length, 1);
      assert.strictEqual(conflicts[0].group, 'protein');
    });

    it('should not conflict with default rules when using custom rules', () => {
      const customRules = [
        { group: 'protein', modifiers: ['chicken', 'beef'] },
      ];

      // These would conflict with default rules but not custom rules
      const modifiers = ['no cheese', 'extra cheese'];
      const conflicts = detectItemConflicts(modifiers, customRules);

      assert.strictEqual(conflicts.length, 0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle modifier with leading/trailing whitespace', () => {
      const modifiers = [' no cheese ', 'extra cheese'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts.length, 1);
    });

    it('should handle mixed case in conflict groups', () => {
      const customRules = [
        { group: 'CHEESE', modifiers: ['NO CHEESE', 'EXTRA CHEESE'] },
      ];

      const modifiers = ['no cheese', 'extra cheese'];
      const conflicts = detectItemConflicts(modifiers, customRules);

      assert.strictEqual(conflicts.length, 1);
    });

    it('should preserve original modifier case in conflict message', () => {
      const modifiers = ['No Cheese', 'EXTRA CHEESE'];
      const conflicts = detectItemConflicts(modifiers, DEFAULT_CONFLICT_RULES);

      assert.strictEqual(conflicts[0].modifier1, 'No Cheese');
      assert.strictEqual(conflicts[0].modifier2, 'EXTRA CHEESE');
    });
  });
});
