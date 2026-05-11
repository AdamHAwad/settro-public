import { describe, it } from 'node:test';
import assert from 'node:assert';

import {
  __modifierConflictTest,
  formatConflictWarning,
} from '../../src/services/modifier-conflict-detector.js';

describe('Modifier conflict detector - menu rules', () => {
  const sampleMenu = {
    categories: [
      {
        name: 'Entrees',
        items: [
          {
            name: 'Fried Chungus Bites Box',
            square_catalog_object_id: 'SQ_ITEM_1',
            modifiers: [
              {
                name: 'Spice',
                min_selections: 2,
                max_selections: 2,
                options: [
                  { name: 'Mild' },
                  { name: 'Medium' },
                  { name: 'Hot' },
                ],
              },
            ],
          },
          {
            name: 'Taco Plate',
            square_catalog_object_id: 'SQ_ITEM_2',
            modifiers: [
              {
                name: 'Protein',
                min_selections: 1,
                max_selections: 1,
                options: [
                  { name: 'Chicken' },
                  { name: 'Beef' },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it('accepts valid multi-select choices when group max allows more than one', () => {
    const index = __modifierConflictTest.buildMenuModifierIndex(sampleMenu);
    const menuEntry = __modifierConflictTest.findMenuEntryForItem(
      { name: 'Fried Chungus Bites Box', square_catalog_object_id: 'SQ_ITEM_1' },
      index,
    );
    const result = __modifierConflictTest.detectMenuSelectionConflicts(['Mild', 'Medium'], menuEntry);

    assert.strictEqual(result.conflicts.length, 0);
  });

  it('flags too-many selections when max is exceeded', () => {
    const index = __modifierConflictTest.buildMenuModifierIndex(sampleMenu);
    const menuEntry = __modifierConflictTest.findMenuEntryForItem(
      { name: 'Taco Plate', square_catalog_object_id: 'SQ_ITEM_2' },
      index,
    );
    const result = __modifierConflictTest.detectMenuSelectionConflicts(['Chicken', 'Beef'], menuEntry);

    assert.strictEqual(result.conflicts.length, 1);
    assert.strictEqual(result.conflicts[0].type, 'too_many_in_group');
    assert.strictEqual(result.conflicts[0].group, 'Protein');
    assert.strictEqual(result.conflicts[0].maxSelections, 1);
  });

  it('flags too-few selections when min is not met', () => {
    const index = __modifierConflictTest.buildMenuModifierIndex(sampleMenu);
    const menuEntry = __modifierConflictTest.findMenuEntryForItem(
      { name: 'Fried Chungus Bites Box', square_catalog_object_id: 'SQ_ITEM_1' },
      index,
    );
    const result = __modifierConflictTest.detectMenuSelectionConflicts(['Mild'], menuEntry);

    assert.strictEqual(result.conflicts.length, 1);
    assert.strictEqual(result.conflicts[0].type, 'too_few_in_group');
    assert.strictEqual(result.conflicts[0].group, 'Spice');
    assert.strictEqual(result.conflicts[0].minSelections, 2);
  });

  it('keeps conflict warning wording simple and professional', () => {
    const warning = formatConflictWarning([
      {
        itemName: 'Taco Plate',
        quantity: 1,
        conflicts: [
          {
            type: 'too_many_in_group',
            group: 'Protein',
            maxSelections: 1,
            selectedOptions: ['Chicken', 'Beef'],
          },
        ],
      },
    ]);

    assert.ok(warning.includes('One quick menu fix'));
    assert.ok(warning.includes('pick up to 1'));
    assert.ok(warning.includes('Please text your choice'));
  });
});
