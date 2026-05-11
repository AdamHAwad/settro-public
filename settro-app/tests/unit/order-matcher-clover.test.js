/**
 * Unit Tests: Clover order matching helpers
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __cloverTest } from '../../src/services/order-matcher.js';

describe('Order Matcher - Clover', () => {
  it('should attach clover_item_id and autofill required modifiers deterministically', () => {
    const menuData = {
      categories: [
        {
          name: 'Entrees',
          items: [
            {
              name: 'Wings',
              category: 'Entrees',
              price_cents: 1200,
              clover_item_id: 'ITEM_1',
              modifiers: [
                {
                  name: 'Spice',
                  required: true,
                  min_selections: 1,
                  max_selections: 1,
                  clover_modifier_group_id: 'MG_1',
                  options: [
                    { name: 'Mild', price_cents: 0, clover_modifier_id: 'MOD_MILD' },
                    { name: 'Spicy', price_cents: 50, clover_modifier_id: 'MOD_SPICY' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const flattened = __cloverTest.flattenCloverMenu(menuData);

    let normalized = [
      { name: 'Wings', quantity: 1, modifiers: [] },
    ];

    normalized = __cloverTest.applyCloverIdsToNormalizedItems(
      normalized,
      flattened.itemsForPrompt,
      flattened.metaByNameLower,
    );

    normalized = __cloverTest.fillMissingRequiredCloverModifiers(
      normalized,
      flattened.metaByNameLower,
      'wings',
    );

    assert.strictEqual(normalized[0].clover_item_id, 'ITEM_1');
    assert.ok(Array.isArray(normalized[0].clover_modifiers));
    assert.ok(normalized[0].clover_modifiers.some((m) => m.clover_modifier_id === 'MOD_MILD'));
    assert.ok(Array.isArray(normalized[0].modifiers));
    assert.ok(normalized[0].modifiers.includes('Mild'));
  });

  it('should fuzzy-match item names that include a size prefix (e.g. "Medium ...") and still attach ids', () => {
    const menuData = {
      categories: [
        {
          name: 'Kids',
          items: [
            {
              name: 'Chungus Kids Meal',
              category: 'Kids',
              price_cents: 900,
              clover_item_id: 'ITEM_KIDS',
              modifiers: [
                {
                  name: 'Size',
                  required: true,
                  min_selections: 1,
                  max_selections: 1,
                  clover_modifier_group_id: 'MG_SIZE',
                  options: [
                    { name: 'Small', price_cents: 0, clover_modifier_id: 'MOD_SM' },
                    { name: 'Medium', price_cents: 100, clover_modifier_id: 'MOD_MD' },
                    { name: 'Large', price_cents: 200, clover_modifier_id: 'MOD_LG' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const flattened = __cloverTest.flattenCloverMenu(menuData);

    let normalized = [
      { name: 'Medium Chungus Kids Meal', quantity: 1, modifiers: [] },
    ];

    normalized = __cloverTest.applyCloverIdsToNormalizedItems(
      normalized,
      flattened.itemsForPrompt,
      flattened.metaByNameLower,
    );

    normalized = __cloverTest.fillMissingRequiredCloverModifiers(
      normalized,
      flattened.metaByNameLower,
      'medium chungus kids meal',
    );

    assert.strictEqual(normalized[0].clover_item_id, 'ITEM_KIDS');
    assert.ok(Array.isArray(normalized[0].clover_modifiers));
    assert.ok(normalized[0].clover_modifiers.some((m) => m.clover_modifier_id === 'MOD_MD'));
    assert.ok(Array.isArray(normalized[0].modifiers));
    assert.ok(normalized[0].modifiers.includes('Medium'));
  });
});
