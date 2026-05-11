/**
 * Unit Tests: Square menu sync transformation
 *
 * Ensures Square Catalog objects are transformed into Settro's `menu_data` shape
 * schema the rest of the app expects, including Square IDs we need for ordering.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __squareMenuTest } from '../../src/services/square-menu-sync.js';

describe('Square Menu Sync - Transformation', () => {
  it('should transform an ITEM with a single variation into a menu item with square_variation_id', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_1', categoryData: { name: 'Entrees' } },
      {
        type: 'ITEM',
        id: 'ITEM_1',
        itemData: {
          name: 'Burger',
          description: 'Tasty',
          categoryId: 'CAT_1',
          variations: [
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_1',
              itemVariationData: { name: 'Regular', priceMoney: { amount: BigInt(999), currency: 'USD' } },
            },
          ],
        },
      },
    ];

    const menu = __squareMenuTest.buildSquareMenuFromCatalog({ objects });
    assert.strictEqual(menu.total_categories, 1);
    assert.strictEqual(menu.total_items, 1);
    assert.strictEqual(menu.categories[0].name, 'Entrees');
    assert.strictEqual(menu.categories[0].items[0].name, 'Burger');
    assert.strictEqual(menu.categories[0].items[0].square_catalog_object_id, 'ITEM_1');
    assert.strictEqual(menu.categories[0].items[0].square_variation_id, 'VAR_1');
    assert.strictEqual(menu.categories[0].items[0].price_cents, 999);
  });

  it('should use reportingCategory/categories when categoryId is null', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_REPORT', categoryData: { name: 'Tenders' } },
      {
        type: 'ITEM',
        id: 'ITEM_TENDERS',
        itemData: {
          name: '3pc Fried Chungus Tenders',
          categoryId: null,
          reportingCategory: { id: 'CAT_REPORT', ordinal: BigInt(1) },
          categories: [{ id: 'CAT_REPORT', ordinal: BigInt(1) }],
          variations: [
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_TENDERS',
              itemVariationData: { name: 'Regular', priceMoney: { amount: BigInt(1150), currency: 'USD' } },
            },
          ],
        },
      },
    ];

    const menu = __squareMenuTest.buildSquareMenuFromCatalog({ objects });
    assert.strictEqual(menu.total_categories, 1);
    assert.strictEqual(menu.categories[0].name, 'Tenders');
    assert.strictEqual(menu.categories[0].items[0].category, 'Tenders');
  });

  it('should include a Variation modifier group when multiple variations exist', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_1', categoryData: { name: 'Coffee' } },
      {
        type: 'ITEM',
        id: 'ITEM_COFFEE',
        itemData: {
          name: 'Coffee',
          categoryId: 'CAT_1',
          variations: [
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_SMALL',
              itemVariationData: { name: 'Small', priceMoney: { amount: BigInt(350), currency: 'USD' } },
            },
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_LARGE',
              itemVariationData: { name: 'Large', priceMoney: { amount: BigInt(450), currency: 'USD' } },
            },
          ],
        },
      },
    ];

    const menu = __squareMenuTest.buildSquareMenuFromCatalog({ objects });
    const coffee = menu.categories[0].items[0];
    const variationGroup = coffee.modifiers.find((g) => g.name === 'Variation');
    assert.ok(variationGroup);
    assert.strictEqual(variationGroup.required, true);
    assert.strictEqual(variationGroup.min_selections, 1);
    assert.strictEqual(variationGroup.max_selections, 1);
    assert.ok(variationGroup.options.some((o) => o.name === 'Large' && o.square_variation_id === 'VAR_LARGE'));
  });

  it('should attach Square modifier lists and modifier IDs for item modifierListInfo', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_1', categoryData: { name: 'Entrees' } },
      {
        type: 'MODIFIER_LIST',
        id: 'ML_1',
        modifierListData: {
          name: 'Spice',
          selectionType: 'SINGLE',
          modifiers: [
            { id: 'MOD_MILD', modifierData: { name: 'Mild', priceMoney: { amount: BigInt(0), currency: 'USD' } } },
            { id: 'MOD_SPICY', modifierData: { name: 'Spicy', priceMoney: { amount: BigInt(0), currency: 'USD' } } },
          ],
        },
      },
      {
        type: 'ITEM',
        id: 'ITEM_1',
        itemData: {
          name: 'Wings',
          categoryId: 'CAT_1',
          modifierListInfo: [
            { modifierListId: 'ML_1', minSelectedModifiers: 1, maxSelectedModifiers: 1 },
          ],
          variations: [
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_1',
              itemVariationData: { name: 'Regular', priceMoney: { amount: BigInt(1199), currency: 'USD' } },
            },
          ],
        },
      },
    ];

    const menu = __squareMenuTest.buildSquareMenuFromCatalog({ objects });
    const wings = menu.categories[0].items[0];
    const spice = wings.modifiers.find((g) => g.square_modifier_list_id === 'ML_1');
    assert.ok(spice);
    assert.strictEqual(spice.required, true);
    assert.strictEqual(spice.min_selections, 1);
    assert.strictEqual(spice.max_selections, 1);
    assert.ok(spice.options.some((o) => o.square_modifier_id === 'MOD_SPICY'));
  });

  it('should honor list-level min/max selection limits when item-level values are unset (-1)', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_1', categoryData: { name: 'Entrees' } },
      {
        type: 'MODIFIER_LIST',
        id: 'ML_1',
        modifierListData: {
          name: 'Choose Protein',
          selectionType: 'MULTIPLE',
          minSelectedModifiers: BigInt(1),
          maxSelectedModifiers: BigInt(1),
          modifiers: [
            { id: 'MOD_CHICKEN', modifierData: { name: 'Chicken', priceMoney: { amount: BigInt(0), currency: 'USD' } } },
            { id: 'MOD_BEEF', modifierData: { name: 'Beef', priceMoney: { amount: BigInt(0), currency: 'USD' } } },
          ],
        },
      },
      {
        type: 'ITEM',
        id: 'ITEM_BOWL',
        itemData: {
          name: 'Rice Bowl',
          categoryId: 'CAT_1',
          modifierListInfo: [
            { modifierListId: 'ML_1', minSelectedModifiers: -1, maxSelectedModifiers: -1 },
          ],
          variations: [
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_1',
              itemVariationData: { name: 'Regular', priceMoney: { amount: BigInt(1299), currency: 'USD' } },
            },
          ],
        },
      },
    ];

    const menu = __squareMenuTest.buildSquareMenuFromCatalog({ objects });
    const bowl = menu.categories[0].items[0];
    const protein = bowl.modifiers.find((g) => g.square_modifier_list_id === 'ML_1');
    assert.ok(protein);
    assert.strictEqual(protein.required, true);
    assert.strictEqual(protein.min_selections, 1);
    assert.strictEqual(protein.max_selections, 1);
  });

  it('should parse numeric-string min/max values for robust hosted-menu selection behavior', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_1', categoryData: { name: 'Entrees' } },
      {
        type: 'MODIFIER_LIST',
        id: 'ML_1',
        modifierListData: {
          name: 'Spice',
          selectionType: 'MULTIPLE',
          modifiers: [
            { id: 'MOD_MILD', modifierData: { name: 'Mild', priceMoney: { amount: BigInt(0), currency: 'USD' } } },
            { id: 'MOD_HOT', modifierData: { name: 'Hot', priceMoney: { amount: BigInt(0), currency: 'USD' } } },
          ],
        },
      },
      {
        type: 'ITEM',
        id: 'ITEM_TACO',
        itemData: {
          name: 'Taco',
          categoryId: 'CAT_1',
          modifierListInfo: [
            { modifierListId: 'ML_1', minSelectedModifiers: '1', maxSelectedModifiers: '1' },
          ],
          variations: [
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_1',
              itemVariationData: { name: 'Regular', priceMoney: { amount: BigInt(1099), currency: 'USD' } },
            },
          ],
        },
      },
    ];

    const menu = __squareMenuTest.buildSquareMenuFromCatalog({ objects });
    const taco = menu.categories[0].items[0];
    const spice = taco.modifiers.find((g) => g.square_modifier_list_id === 'ML_1');
    assert.ok(spice);
    assert.strictEqual(spice.required, true);
    assert.strictEqual(spice.min_selections, 1);
    assert.strictEqual(spice.max_selections, 1);
  });

  it('should mark item out_of_stock only if all variations are out-of-stock', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_1', categoryData: { name: 'Coffee' } },
      {
        type: 'ITEM',
        id: 'ITEM_COFFEE',
        itemData: {
          name: 'Coffee',
          categoryId: 'CAT_1',
          variations: [
            { type: 'ITEM_VARIATION', id: 'VAR_A', itemVariationData: { name: 'Small', priceMoney: { amount: BigInt(300), currency: 'USD' } } },
            { type: 'ITEM_VARIATION', id: 'VAR_B', itemVariationData: { name: 'Large', priceMoney: { amount: BigInt(400), currency: 'USD' } } },
          ],
        },
      },
    ];

    const menuOneSoldOut = __squareMenuTest.buildSquareMenuFromCatalog({
      objects,
      inventoryOutOfStockByVariationId: new Map([['VAR_A', true], ['VAR_B', false]]),
    });
    assert.strictEqual(menuOneSoldOut.categories[0].items[0].out_of_stock, false);

    const menuAllSoldOut = __squareMenuTest.buildSquareMenuFromCatalog({
      objects,
      inventoryOutOfStockByVariationId: new Map([['VAR_A', true], ['VAR_B', true]]),
    });
    assert.strictEqual(menuAllSoldOut.categories[0].items[0].out_of_stock, true);
  });

  it('should treat Square locationOverrides.soldOut=true as out_of_stock for that location', () => {
    const objects = [
      { type: 'CATEGORY', id: 'CAT_1', categoryData: { name: 'Entrees' } },
      {
        type: 'ITEM',
        id: 'ITEM_1',
        itemData: {
          name: 'Burger',
          categoryId: 'CAT_1',
          variations: [
            {
              type: 'ITEM_VARIATION',
              id: 'VAR_1',
              itemVariationData: {
                name: 'Regular',
                priceMoney: { amount: BigInt(999), currency: 'USD' },
                locationOverrides: [{ locationId: 'LOC_1', soldOut: true }],
              },
            },
          ],
        },
      },
    ];

    const menu = __squareMenuTest.buildSquareMenuFromCatalog({
      objects,
      locationId: 'LOC_1',
      inventoryOutOfStockByVariationId: new Map([['VAR_1', false]]),
    });

    assert.strictEqual(menu.categories[0].items[0].out_of_stock, true);
  });
});
