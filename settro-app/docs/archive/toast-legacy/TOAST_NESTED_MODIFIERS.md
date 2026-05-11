# Toast Nested Modifiers - Implementation Guide

## Overview

Toast's menu items can have **nested modifiers** - sub-options that appear when selecting certain modifier options. For example, selecting "Hummus" in a Mezze Sampler reveals "Dip Options" with choices like "Traditional Hummus", "Garlic Hummus", etc.

## Key Discovery: Shared Nested Sections

**Critical Finding**: All options with nested modifiers in the same modifier section share the SAME nested section. For example:

- Hummus, Baba Ganoush, Labneh, Mama Ganoush, Muhammara, etc. ALL share the same "Dip Options" nested section
- Clicking the expand caret on Hummus reveals "Dip Options"
- Clicking the expand caret on Baba Ganoush does NOT add a new section - the same "Dip Options" is already visible
- The nested section content is identical for all parent options

This means for scraping, we only need to extract the nested section ONCE per modifier section, then apply it to all options with `hasNestedModifiers=True`.

---

## DOM Structure

### Identifying Options with Nested Modifiers

Options with nested modifiers have two indicators:

1. **`.hasModifiers` class** on the label element
2. **Expand caret** with data-testid pattern: `[data-testid="{optionId}-expand-caret"]`

```javascript
// Find all options with nested modifiers in a section
const labels = section.querySelectorAll('label.label');
labels.forEach(label => {
  const hasModifiersClass = label.querySelector('.hasModifiers') !== null;
  const optionContainer = label.closest('.option');
  const expandCaret = optionContainer?.querySelector('[data-testid$="-expand-caret"]');

  if (hasModifiersClass || expandCaret) {
    // This option has nested modifiers
    const optionId = label.getAttribute('data-testid')?.replace('-toggle-label', '') || '';
    // The caret testid is: `${optionId}-expand-caret`
  }
});
```

### The Expand Caret

```html
<!-- Example expand caret element -->
<button data-testid="c27da6ad-181a-4fde-9f74-d68eb2db3d37_cadcedd5-e722-4dcc-96cb-3f1b92f6060d-expand-caret">
  <svg><!-- chevron icon --></svg>
</button>
```

The `optionId` is extracted from the label's `data-testid` by removing `-toggle-label` suffix.

---

## Interaction Patterns

### Opening Nested Modifiers

```javascript
// Playwright/automation code
const optionId = 'c27da6ad-181a-4fde-9f74-d68eb2db3d37_cadcedd5-e722-4dcc-96cb-3f1b92f6060d';
const expandCaret = page.locator(`[data-testid="${optionId}-expand-caret"]`);

// Get baseline section count before clicking
const baselineCount = await page.evaluate(() =>
  document.querySelectorAll('.modSection[data-testid="selection-list"]').length
);

// Click to expand
await expandCaret.click({ force: true });
await page.waitForTimeout(500);

// Check if new section appeared
const afterClickCount = await page.evaluate(() =>
  document.querySelectorAll('.modSection[data-testid="selection-list"]').length
);

if (afterClickCount > baselineCount) {
  // New section appeared - extract it
}
```

### Important: Collapse Behavior

**The collapse toggle does NOT work reliably!**

After clicking the expand caret:
- Section count: 2 → 3 (section appears)
- Click caret again to "collapse"
- Section count: 3 → 3 (section STAYS visible)

This means you cannot collapse and re-expand different options in sequence. Once expanded, the nested section stays visible.

### Selecting a Nested Modifier Option

The nested section appears as a regular `.modSection[data-testid="selection-list"]` with:
- Radio buttons (for exclusive sections like "Dip Options" where you pick one)
- Checkboxes (for multi-select nested sections)

```javascript
// Select a nested modifier option
const nestedLabel = page.locator('.modSection[data-testid="selection-list"]')
  .filter({ hasText: 'Dip Options' })
  .locator('label.label')
  .filter({ hasText: 'Traditional Hummus' });

await nestedLabel.click();
```

---

## Extraction Strategy for Scraper

### Current Implementation (menu_scraper_api.py)

```python
async def extract_nested_modifiers_for_options(dom_modifiers):
    """
    For each modifier section that has options with nested modifiers:
    1. Group all options with hasNestedModifiers by their parent section
    2. Expand the FIRST option to extract the shared nested section
    3. Apply the extracted section to ALL options with hasNestedModifiers
    """

    # Group by parent section
    nested_by_section = {}  # section_idx -> list of options

    for section_idx, section in enumerate(dom_modifiers['modifierSections']):
        for opt_idx, option in enumerate(section.get('options', [])):
            if option.get('hasNestedModifiers'):
                nested_by_section.setdefault(section_idx, []).append({
                    'optionIdx': opt_idx,
                    'optionId': option.get('optionId'),
                    'optionName': option.get('name')
                })

    # For each section, extract once and apply to all
    for section_idx, options_list in nested_by_section.items():
        # Get baseline count
        baseline_count = await page.evaluate("""
            () => document.querySelectorAll('.modSection[data-testid="selection-list"]').length
        """)

        # Try first option with valid ID
        for opt_info in options_list:
            expand_caret = page.locator(f'[data-testid="{opt_info["optionId"]}-expand-caret"]')
            if await expand_caret.count() > 0:
                await expand_caret.click(force=True)
                await asyncio.sleep(0.5)

                # Check for new sections
                after_count = await page.evaluate(...)
                if after_count > baseline_count:
                    # Extract the new sections
                    shared_nested_sections = await page.evaluate("""
                        (baselineCount) => {
                            const allSections = document.querySelectorAll('.modSection[data-testid="selection-list"]');
                            const newSections = [];
                            for (let i = baselineCount; i < allSections.length; i++) {
                                // Extract section data...
                            }
                            return newSections;
                        }
                    """, baseline_count)
                    break

        # Apply to ALL options with hasNestedModifiers
        if shared_nested_sections:
            for opt_info in options_list:
                section['options'][opt_info['optionIdx']]['nestedModifiers'] = shared_nested_sections
```

---

## For run_ordering_agent Implementation

When implementing nested modifier selection in the ordering agent:

### Step 1: Check if Selected Option Has Nested Modifiers

```python
# After selecting an option (e.g., "Hummus")
option_has_nested = option.get('has_nested_modifiers') or option.get('nested_modifiers')
```

### Step 2: Expand the Nested Section

```python
if option_has_nested:
    # Get the optionId from the label
    option_label = page.locator('label.label').filter(has_text=option_name)
    option_id = await option_label.get_attribute('data-testid')
    option_id = option_id.replace('-toggle-label', '')

    # Click expand caret
    expand_caret = page.locator(f'[data-testid="{option_id}-expand-caret"]')
    if await expand_caret.count() > 0:
        await expand_caret.click(force=True)
        await asyncio.sleep(0.5)
```

### Step 3: Select Nested Option

```python
# Find the nested section (it will be the last .modSection after expanding)
nested_section = page.locator('.modSection[data-testid="selection-list"]').last()

# Select the desired nested option
nested_option_label = nested_section.locator('label.label').filter(has_text=nested_option_name)
await nested_option_label.click()
```

### Step 4: Do NOT Try to Collapse

Since collapse doesn't work reliably, just proceed with the order. The nested section will remain visible but won't affect the order submission.

---

## Data Model

### In menu_data (Supabase storage)

```json
{
  "modifiers": [
    {
      "name": "Small Mezze Sampler (3)",
      "required": true,
      "options": [
        {
          "name": "Hummus",
          "price_cents": 0,
          "has_nested_modifiers": true,
          "nested_modifiers": [
            {
              "name": "Dip Options",
              "required": false,
              "options": [
                { "name": "do NOT include pita", "price_cents": 0 },
                { "name": "Cucumber instead of pita", "price_cents": 150 },
                { "name": "Carrot Instead of pita", "price_cents": 150 }
              ]
            }
          ]
        },
        {
          "name": "Baba Ganoush",
          "price_cents": 0,
          "has_nested_modifiers": true,
          "nested_modifiers": [
            // Same "Dip Options" section as Hummus
          ]
        }
        // ... all dips have the same nested_modifiers
      ]
    }
  ]
}
```

### In Frontend State (MenuPage.tsx)

```typescript
// Nested modifiers use composite keys: "ParentOption::NestedSectionName"
selectedModifiers: {
  "Small Mezze Sampler (3)": ["Hummus", "Baba Ganoush", "Labneh"],
  "Hummus::Dip Options": ["Traditional Hummus"],
  "Baba Ganoush::Dip Options": ["Carrot Instead of pita"],
  "Labneh::Dip Options": ["do NOT include pita"]
}
```

---

## Common Selectors Reference

| Element | Selector |
|---------|----------|
| Modifier sections | `.modSection[data-testid="selection-list"]` |
| Section title | `.modSectionTitle` |
| Section subtitle | `.modSectionSubtitle` |
| Option labels | `label.label` |
| Option checkbox/radio | `label.label input` |
| Has nested indicator | `label.label .hasModifiers` |
| Expand caret | `[data-testid="{optionId}-expand-caret"]` |
| Option ID from label | `label.getAttribute('data-testid').replace('-toggle-label', '')` |

---

## Test Restaurant

**Example Cafe**: https://order.toasttab.com/online/example-cafe

### Items with Nested Modifiers

1. **"Small Mezze Sampler (3)" and "Large Mezze Sampler (5)"**
   - Dip options (Hummus, Baba Ganoush, Labneh, etc.) have nested "Dip Options" section
   - All dips share the same "Dip Options" nested section

2. **"Half Rice Plate" and "Full Rice Plate"**
   - "Proteins" section: Falafel has nested "Sauce Options"
   - "Sides" section: Hummus, Baba Ganoush, etc. have nested "Dip Options"
   - **Edge Case**: "Sauce Options" appears as both a top-level section AND Falafel's nested modifier

---

## Troubleshooting

### "Nested section not appearing after click"

1. Check if the expand caret exists: `await expand_caret.count() > 0`
2. Use `force: true` on click to bypass any overlays
3. Wait 500ms after clicking for DOM update
4. Verify baseline count was captured BEFORE clicking

### "All options show hasNestedModifiers but only first has data"

This is expected! All options share the same nested section. The scraper extracts it once and applies to all.

### "Collapse not working"

This is a known Toast UI behavior. The nested section stays visible after expanding. Don't rely on collapse for sequential operations.

### "Nested section already visible as top-level section"

**Edge Case Discovered (Jan 2026)**: Some items have nested modifiers where the nested section is ALSO displayed as a top-level section.

**Example**: "Half Rice Plate"
- Has 3 sections initially: "Half Rice Plate Proteins", "Half Rice Plate Sides", "Sauce Options"
- Falafel (in Proteins) has `hasNestedModifiers=true` with nested section "Sauce Options"
- But "Sauce Options" is already visible! Clicking Falafel's expand caret doesn't add a new section.

**Solution**: The scraper now handles this by:
1. Checking if section count increased (normal case)
2. If count unchanged, looking for sections that DON'T start with the item name prefix
3. These "orphan" sections (like "Sauce Options" when item is "Half Rice Plate Proteins") are identified as the nested modifiers

**Code Reference**: `extract_nested_modifiers_for_options()` in `menu_scraper_api.py` around line 948-993
