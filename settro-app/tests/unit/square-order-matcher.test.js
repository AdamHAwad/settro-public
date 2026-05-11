/**
 * Unit Tests: Square order matching enrichment
 *
 * These tests focus on the deterministic post-processing we do for Square:
 * - flattening menu cache into LLM prompt inputs + metadata maps
 * - attaching Square catalog IDs onto normalized items
 * - filling required Square modifiers when the LLM omitted them
 *
 * This intentionally avoids DB/OpenRouter mocks and validates the pure logic.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __squareTest, normalizeCountNamedItemQuantities } from '../../src/services/order-matcher.js';

function buildSquareMenuDataFixture() {
  return {
    categories: [
      {
        name: 'Entrees',
        items: [
          {
            name: '3pc Fried Chungus Tenders',
            description: 'Crispy tenders',
            category: 'Entrees',
            price_cents: 1150,
            square_catalog_object_id: 'ITEM_TENDERS',
            square_variation_id: 'VAR_TENDERS_REG',
            modifiers: [
              {
                name: 'Spice Level',
                required: true,
                min_selections: 1,
                max_selections: 1,
                square_modifier_list_id: 'ML_SPICE',
                options: [
                  { name: 'Regular', price_cents: 0, square_modifier_id: 'MOD_REGULAR' },
                  { name: 'Mild', price_cents: 0, square_modifier_id: 'MOD_MILD' },
                  { name: 'Spicy', price_cents: 0, square_modifier_id: 'MOD_SPICY' },
                ],
              },
              {
                name: 'Sauce',
                required: false,
                min_selections: 0,
                max_selections: 1,
                square_modifier_list_id: 'ML_SAUCE',
                options: [
                  { name: 'Ranch', price_cents: 0, square_modifier_id: 'MOD_RANCH' },
                ],
              },
            ],
          },
        ],
      },
      {
        name: 'Coffee',
        items: [
          {
            name: 'Ugly Duck Coffee',
            description: 'Hot coffee',
            category: 'Coffee',
            price_cents: 350,
            square_catalog_object_id: 'ITEM_COFFEE',
            square_variation_id: 'VAR_COFFEE_SMALL', // default
            modifiers: [
              // Square sync represents variations as a required modifier group with option-level variation IDs.
              {
                name: 'Variation',
                required: true,
                min_selections: 1,
                max_selections: 1,
                square_modifier_list_id: null,
                options: [
                  { name: 'Small', price_cents: 350, square_modifier_id: null, square_variation_id: 'VAR_COFFEE_SMALL' },
                  { name: 'Large', price_cents: 450, square_modifier_id: null, square_variation_id: 'VAR_COFFEE_LARGE' },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

describe('Square Order Matcher - Menu Flattening + Enrichment', () => {
  describe('flattenSquareMenu', () => {
    it('should build prompt items and metadata maps for modifiers and variations', () => {
      const menuData = buildSquareMenuDataFixture();
      const { itemsForPrompt, metaByNameLower } = __squareTest.flattenSquareMenu(menuData);

      assert.strictEqual(itemsForPrompt.length, 2);
      assert.ok(metaByNameLower.has('3pc fried chungus tenders'));
      assert.ok(metaByNameLower.has('ugly duck coffee'));

      const tendersMeta = metaByNameLower.get('3pc fried chungus tenders');
      assert.strictEqual(tendersMeta.square_catalog_object_id, 'ITEM_TENDERS');
      assert.strictEqual(tendersMeta.square_variation_id, 'VAR_TENDERS_REG');

      // Modifier option IDs are indexed by option name (case-insensitive).
      const spicyOpt = tendersMeta.modifierOptionsByNameLower.get('spicy');
      assert.strictEqual(spicyOpt.square_modifier_id, 'MOD_SPICY');

      // Variation options are indexed separately and can override square_variation_id.
      const coffeeMeta = metaByNameLower.get('ugly duck coffee');
      const largeVar = coffeeMeta.variationOptionsByNameLower.get('large');
      assert.strictEqual(largeVar.square_variation_id, 'VAR_COFFEE_LARGE');
    });
  });

  describe('applySquareIdsToNormalizedItems', () => {
    it('should fuzzy-map item names and attach Square IDs', () => {
      const menuData = buildSquareMenuDataFixture();
      const flat = __squareTest.flattenSquareMenu(menuData);

      const normalized = [
        { name: 'fried chungu tender', quantity: 1, modifiers: [] },
      ];

      const out = __squareTest.applySquareIdsToNormalizedItems(
        normalized,
        flat.itemsForPrompt,
        flat.metaByNameLower,
      );

      assert.strictEqual(out.length, 1);
      assert.strictEqual(out[0].name, '3pc Fried Chungus Tenders');
      assert.strictEqual(out[0].square_catalog_object_id, 'ITEM_TENDERS');
      assert.strictEqual(out[0].square_variation_id, 'VAR_TENDERS_REG');
      assert.ok(out[0].matched_from); // original query preserved
    });

    it('should attach Square modifier IDs and list IDs based on modifier names', () => {
      const menuData = buildSquareMenuDataFixture();
      const flat = __squareTest.flattenSquareMenu(menuData);

      const normalized = [
        { name: '3pc Fried Chungus Tenders', quantity: 1, modifiers: ['Spicy', 'Ranch'] },
      ];

      const out = __squareTest.applySquareIdsToNormalizedItems(
        normalized,
        flat.itemsForPrompt,
        flat.metaByNameLower,
      );

      assert.strictEqual(out.length, 1);
      assert.ok(Array.isArray(out[0].square_modifiers));
      const ids = out[0].square_modifiers.map((m) => m.square_modifier_id).sort();
      assert.deepStrictEqual(ids, ['MOD_RANCH', 'MOD_SPICY']);

      const spicy = out[0].square_modifiers.find((m) => m.square_modifier_id === 'MOD_SPICY');
      assert.strictEqual(spicy.square_modifier_list_id, 'ML_SPICE');
    });

    it('should override square_variation_id when a variation option name was selected', () => {
      const menuData = buildSquareMenuDataFixture();
      const flat = __squareTest.flattenSquareMenu(menuData);

      const normalized = [
        { name: 'Ugly Duck Coffee', quantity: 1, modifiers: ['Large'] },
      ];

      const out = __squareTest.applySquareIdsToNormalizedItems(
        normalized,
        flat.itemsForPrompt,
        flat.metaByNameLower,
      );

      assert.strictEqual(out[0].square_catalog_object_id, 'ITEM_COFFEE');
      assert.strictEqual(out[0].square_variation_id, 'VAR_COFFEE_LARGE');
      // Variation options are not Square modifiers (no square_modifier_id).
      assert.ok(!out[0].square_modifiers || out[0].square_modifiers.length === 0);
    });
  });

  describe('fillMissingRequiredSquareModifiers', () => {
    it('should choose a required modifier based on order text token overlap', () => {
      const menuData = buildSquareMenuDataFixture();
      const flat = __squareTest.flattenSquareMenu(menuData);

      const normalized = [
        { name: '3pc Fried Chungus Tenders', quantity: 1, modifiers: [] },
      ];

      const out = __squareTest.fillMissingRequiredSquareModifiers(
        normalized,
        flat.metaByNameLower,
        'fried chungus tenders spicy',
      );

      assert.strictEqual(out.length, 1);
      assert.ok(out[0].modifiers.includes('Spicy'));
      assert.ok(Array.isArray(out[0].square_modifiers));
      assert.strictEqual(out[0].square_modifiers[0].square_modifier_id, 'MOD_SPICY');
      assert.strictEqual(out[0].square_modifiers[0].square_modifier_list_id, 'ML_SPICE');
    });

    it('should default to "Regular" when required modifier was omitted and not specified', () => {
      const menuData = buildSquareMenuDataFixture();
      const flat = __squareTest.flattenSquareMenu(menuData);

      const normalized = [
        { name: '3pc Fried Chungus Tenders', quantity: 1, modifiers: [] },
      ];

      const out = __squareTest.fillMissingRequiredSquareModifiers(
        normalized,
        flat.metaByNameLower,
        'fried chungus tenders',
      );

      assert.ok(out[0].modifiers.includes('Regular'));
      assert.ok(Array.isArray(out[0].square_modifiers));
      assert.strictEqual(out[0].square_modifiers[0].square_modifier_id, 'MOD_REGULAR');
    });

    it('should not add additional required modifiers when already satisfied', () => {
      const menuData = buildSquareMenuDataFixture();
      const flat = __squareTest.flattenSquareMenu(menuData);

      const normalized = [
        { name: '3pc Fried Chungus Tenders', quantity: 1, modifiers: ['Mild'] },
      ];

      const withIds = __squareTest.applySquareIdsToNormalizedItems(
        normalized,
        flat.itemsForPrompt,
        flat.metaByNameLower,
      );

      const out = __squareTest.fillMissingRequiredSquareModifiers(
        withIds,
        flat.metaByNameLower,
        'fried chungus tenders mild',
      );

      const spiceMods = (out[0].square_modifiers || []).filter((m) => m.square_modifier_list_id === 'ML_SPICE');
      assert.strictEqual(spiceMods.length, 1);
      assert.ok(out[0].modifiers.includes('Mild'));
    });
  });

  describe('normalizeCountNamedItemQuantities', () => {
    it('should normalize "3 tenders" -> 1x "3pc ..." (treat count as size, not quantity)', () => {
      const items = [
        {
          name: '3pc Fried Chungus Tenders',
          quantity: 3,
          matched_from: '3 tenders',
          modifiers: [],
        },
      ];

      const out = normalizeCountNamedItemQuantities(items, '3 tenders and a bites box');
      assert.strictEqual(out[0].quantity, 1);
    });

    it('should not normalize when customer explicitly uses a multiplier (e.g. "3x 3pc")', () => {
      const items = [
        {
          name: '3pc Fried Chungus Tenders',
          quantity: 3,
          matched_from: '3x 3pc tenders',
          modifiers: [],
        },
      ];

      const out = normalizeCountNamedItemQuantities(items, '3x 3pc tenders');
      assert.strictEqual(out[0].quantity, 3);
    });

    it('should normalize leading-count food names like "12 Wings" when the LLM returns quantity=12', () => {
      const items = [
        {
          name: '12 Wings',
          quantity: 12,
          matched_from: '12 wings',
          modifiers: [],
        },
      ];

      const out = normalizeCountNamedItemQuantities(items, '12 wings');
      assert.strictEqual(out[0].quantity, 1);
    });
  });
});
