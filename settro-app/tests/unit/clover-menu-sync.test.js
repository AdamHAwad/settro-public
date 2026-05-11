/**
 * Unit Tests: Clover menu sync transformation
 *
 * Ensures Clover Platform API entities are transformed into Settro's `menu_data` shape
 * schema the rest of the app expects, including Clover IDs we need for ordering.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __cloverMenuTest } from '../../src/services/clover-menu-sync.js';

describe('Clover Menu Sync - Transformation', () => {
  it('should transform items with categories + modifier groups into menu_data with clover IDs', () => {
    const categories = [
      { id: 'CAT_1', name: 'Entrees' },
    ];

    const modifierGroups = [
      {
        id: 'MG_1',
        name: 'Spice',
        minRequired: 1,
        maxAllowed: 1,
        modifiers: {
          elements: [
            { id: 'MOD_MILD', name: 'Mild', price: 0 },
            { id: 'MOD_SPICY', name: 'Spicy', price: 50 },
          ],
        },
      },
    ];

    const items = [
      {
        id: 'ITEM_1',
        name: 'Wings',
        price: 1200,
        categories: { elements: [{ id: 'CAT_1' }] },
        modifierGroups: { elements: [{ id: 'MG_1' }] },
        // When stock quantity is the only signal and Clover returns zeros for everything,
        // we should NOT mark items as out of stock (inventory tracking not meaningful).
        itemStock: { quantity: 0 },
        available: true,
      },
    ];

    const menu = __cloverMenuTest.buildCloverMenuFromApi({ categories, items, modifierGroups });
    assert.strictEqual(menu.total_categories, 1);
    assert.strictEqual(menu.total_items, 1);

    const entree = menu.categories[0];
    assert.strictEqual(entree.name, 'Entrees');

    const wings = entree.items[0];
    assert.strictEqual(wings.name, 'Wings');
    assert.strictEqual(wings.category, 'Entrees');
    assert.strictEqual(wings.clover_item_id, 'ITEM_1');
    assert.strictEqual(wings.price_cents, 1200);
    assert.strictEqual(wings.out_of_stock, false);

    const spice = wings.modifiers.find((g) => g.clover_modifier_group_id === 'MG_1');
    assert.ok(spice);
    assert.strictEqual(spice.required, true);
    assert.strictEqual(spice.min_selections, 1);
    assert.strictEqual(spice.max_selections, 1);
    assert.ok(spice.options.some((o) => o.clover_modifier_id === 'MOD_SPICY'));
  });

  it('should treat stock quantity as meaningful only when at least one item has positive quantity', () => {
    const categories = [
      { id: 'CAT_1', name: 'Entrees' },
    ];

    const items = [
      {
        id: 'ITEM_1',
        name: 'Wings',
        price: 1200,
        categories: { elements: [{ id: 'CAT_1' }] },
        itemStock: { quantity: 0 },
        available: true,
      },
      {
        id: 'ITEM_2',
        name: 'Burger',
        price: 999,
        categories: { elements: [{ id: 'CAT_1' }] },
        itemStock: { quantity: 5 },
        available: true,
      },
    ];

    const menu = __cloverMenuTest.buildCloverMenuFromApi({ categories, items, modifierGroups: [] });
    assert.strictEqual(menu.total_items, 2);

    const entree = menu.categories[0];
    const wings = entree.items.find((it) => it.clover_item_id === 'ITEM_1');
    const burger = entree.items.find((it) => it.clover_item_id === 'ITEM_2');

    assert.ok(wings);
    assert.ok(burger);

    // Because we saw a positive quantity (Burger=5), treat Wings quantity=0 as out of stock.
    assert.strictEqual(wings.out_of_stock, true);
    assert.strictEqual(burger.out_of_stock, false);
  });
});
