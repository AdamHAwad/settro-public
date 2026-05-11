/**
 * Special Instructions Parser
 *
 * Parses natural language special instructions and extracts structured modifiers.
 * Handles complex instructions like "no onions on the kebab, extra garlic sauce, make it spicy"
 * and properly formats them as modifiers and notes.
 */

/**
 * Keywords that indicate a new modifier is starting (used to prevent greedy matching).
 */
const MODIFIER_KEYWORDS = [
  'no', 'without', 'hold', 'remove', 'leave', 'skip',
  'extra', 'more', 'double', 'add', 'with', 'lots', 'lot', 'heavy',
  'light', 'less', 'easy', 'just',
  'on', 'side',
  'make', 'spicy', 'mild', 'not', 'medium', 'hot',
  'well', 'rare', 'crispy', 'grilled', 'fried', 'toasted', 'warm', 'warmed',
  'cut', 'diced', 'sliced', 'chopped',
];

/**
 * Build a negative lookahead pattern to stop before modifier keywords.
 */
const KEYWORD_BOUNDARY = `(?=\\s+(?:${MODIFIER_KEYWORDS.join('|')})|$|[,;])`;

/**
 * Common modifier patterns and their normalized forms.
 * Maps various natural language expressions to standardized modifiers.
 * Uses non-greedy matching with keyword boundaries to avoid capturing too much.
 */
/**
 * Lookahead pattern to stop capturing before modifier keywords or item references.
 * Matches: end of string, comma/semicolon, or space followed by keyword.
 */
const STOP_PATTERN = '(?=\\s+(?:no|without|hold|remove|extra|more|double|add|light|less|easy|make|on\\s+(?:the\\s+)?(?:side|\\w+)|for\\s+(?:the\\s+)?\\w+)|[,;]|$)';

const MODIFIER_PATTERNS = [
  // Removal patterns - capture ingredient until next keyword or end
  { pattern: new RegExp(`\\bno\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'removal', format: (match) => `no ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bwithout\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'removal', format: (match) => `no ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bhold\\s+(?:the\\s+)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'removal', format: (match) => `no ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bremove\\s+(?:the\\s+)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'removal', format: (match) => `no ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bleave\\s+(?:out|off)\\s+(?:the\\s+)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'removal', format: (match) => `no ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bskip\\s+(?:the\\s+)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'removal', format: (match) => `no ${match[1].trim().toLowerCase()}` },

  // Spice level patterns (before general extra pattern to catch "extra spicy" first)
  { pattern: /\bmake\s+it\s+spicy\b/gi, type: 'spice', format: () => 'spicy' },
  { pattern: /\bspicy\s+please\b/gi, type: 'spice', format: () => 'spicy' },
  { pattern: /\bextra\s+spicy\b/gi, type: 'spice', format: () => 'extra spicy' },
  { pattern: /\bvery\s+spicy\b/gi, type: 'spice', format: () => 'extra spicy' },
  { pattern: /\bsuper\s+spicy\b/gi, type: 'spice', format: () => 'extra spicy' },
  { pattern: /\bmild\s*(?:please)?\b/gi, type: 'spice', format: () => 'mild' },
  { pattern: /\bnot\s+(?:too\s+)?spicy\b/gi, type: 'spice', format: () => 'mild' },
  { pattern: /\bmedium\s+spic(?:y|e)\b/gi, type: 'spice', format: () => 'medium' },
  { pattern: /\bmedium\s+heat\b/gi, type: 'spice', format: () => 'medium' },
  { pattern: /\bhot\b(?!\s+dog)/gi, type: 'spice', format: () => 'hot' },

  // Cooking preference patterns (before general extra pattern to catch "extra crispy" first)
  { pattern: /\bextra\s+crispy\b/gi, type: 'cooking', format: () => 'extra crispy' },
  { pattern: /\bwell\s+done\b/gi, type: 'cooking', format: () => 'well done' },
  { pattern: /\bmedium\s+rare\b/gi, type: 'cooking', format: () => 'medium rare' },
  { pattern: /\bmedium\s+well\b/gi, type: 'cooking', format: () => 'medium well' },
  { pattern: /\brare\b/gi, type: 'cooking', format: () => 'rare' },
  { pattern: /\bcrispy\b/gi, type: 'cooking', format: () => 'crispy' },
  { pattern: /\bgrilled\b/gi, type: 'cooking', format: () => 'grilled' },
  { pattern: /\bfried\b/gi, type: 'cooking', format: () => 'fried' },
  { pattern: /\btoasted\b/gi, type: 'cooking', format: () => 'toasted' },
  { pattern: /\bwarmed?\b/gi, type: 'cooking', format: () => 'warmed' },

  // Addition/extra patterns - capture ingredient until next keyword or end
  { pattern: new RegExp(`\\bextra\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'addition', format: (match) => `extra ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bmore\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'addition', format: (match) => `extra ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bdouble\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'addition', format: (match) => `double ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\badd\\s+(?:some\\s+)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'addition', format: (match) => `add ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bwith\\s+extra\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'addition', format: (match) => `extra ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\blots?\\s+of\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'addition', format: (match) => `extra ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bheavy\\s+(?:on\\s+(?:the\\s+)?)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'addition', format: (match) => `extra ${match[1].trim().toLowerCase()}` },

  // Light/less patterns
  { pattern: new RegExp(`\\blight\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'reduction', format: (match) => `light ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bless\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'reduction', format: (match) => `light ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\beasy\\s+(?:on\\s+(?:the\\s+)?)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'reduction', format: (match) => `light ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bgo\\s+easy\\s+on\\s+(?:the\\s+)?([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'reduction', format: (match) => `light ${match[1].trim().toLowerCase()}` },
  { pattern: new RegExp(`\\bjust\\s+a\\s+little\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'reduction', format: (match) => `light ${match[1].trim().toLowerCase()}` },

  // Side placement patterns
  { pattern: /\b([\w\s]+?)\s+on\s+(?:the\s+)?side\b/gi, type: 'placement', format: (match) => `${match[1].trim().toLowerCase()} on the side` },
  { pattern: new RegExp(`\\bside\\s+of\\s+([\\w\\s]+?)${STOP_PATTERN}`, 'gi'), type: 'placement', format: (match) => `${match[1].trim().toLowerCase()} on the side` },

  // Cut/size patterns
  { pattern: /\bcut\s+in\s+half\b/gi, type: 'preparation', format: () => 'cut in half' },
  { pattern: /\bdiced\b/gi, type: 'preparation', format: () => 'diced' },
  { pattern: /\bsliced\b/gi, type: 'preparation', format: () => 'sliced' },
  { pattern: /\bchopped\b/gi, type: 'preparation', format: () => 'chopped' },
];

/**
 * Common ingredient words that should be extracted from natural language.
 */
const COMMON_INGREDIENTS = new Set([
  // Vegetables
  'onion', 'onions', 'tomato', 'tomatoes', 'lettuce', 'pickle', 'pickles',
  'cucumber', 'cucumbers', 'pepper', 'peppers', 'jalapeno', 'jalapenos',
  'mushroom', 'mushrooms', 'olive', 'olives', 'spinach', 'cabbage',
  // Dairy
  'cheese', 'mayo', 'mayonnaise', 'sour cream', 'cream cheese', 'butter',
  // Sauces
  'sauce', 'ketchup', 'mustard', 'ranch', 'bbq', 'hot sauce', 'garlic sauce',
  'tahini', 'hummus', 'tzatziki', 'aioli', 'sriracha', 'salsa',
  // Proteins
  'bacon', 'ham', 'chicken', 'beef', 'lamb', 'pork', 'shrimp', 'fish',
  // Others
  'salt', 'pepper', 'ice', 'dressing', 'croutons', 'bread', 'bun',
]);

/**
 * Parse a single instruction segment and extract modifiers.
 *
 * @param {string} instruction - The instruction text to parse
 * @returns {object} Object containing modifiers array and any remaining notes
 */
export function parseInstructionSegment(instruction) {
  if (!instruction || typeof instruction !== 'string') {
    return { modifiers: [], notes: '' };
  }

  const modifiers = [];
  let remainingText = instruction.trim();
  const usedRanges = [];

  // Apply each pattern to extract modifiers
  for (const { pattern, format } of MODIFIER_PATTERNS) {
    // Reset lastIndex for global patterns
    pattern.lastIndex = 0;

    let match;
    while ((match = pattern.exec(instruction)) !== null) {
      const startIdx = match.index;
      const endIdx = startIdx + match[0].length;

      // Check if this range overlaps with already used ranges
      const overlaps = usedRanges.some(
        ([usedStart, usedEnd]) =>
          (startIdx >= usedStart && startIdx < usedEnd) ||
          (endIdx > usedStart && endIdx <= usedEnd)
      );

      if (!overlaps) {
        const modifier = format(match);
        if (modifier && !modifiers.includes(modifier)) {
          modifiers.push(modifier);
          usedRanges.push([startIdx, endIdx]);
        }
      }
    }
  }

  // Remove extracted modifiers from remaining text to get notes
  let notes = instruction;
  // Sort ranges by start index descending to remove from end first
  usedRanges.sort((a, b) => b[0] - a[0]);
  for (const [start, end] of usedRanges) {
    notes = notes.slice(0, start) + notes.slice(end);
  }

  // Clean up the notes
  notes = notes
    .replace(/[,;]+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    // Remove item reference patterns like "on the kebab", "for the burger"
    .replace(/\b(?:on|for)\s+(?:the\s+)?\w+\s*$/gi, '')
    .replace(/^\s*(?:on|for)\s+(?:the\s+)?\w+\s*/gi, '')
    .replace(/^\s*(and|also|please|thanks|thank you)\s*/gi, '')
    .replace(/\s*(and|also|please|thanks|thank you)\s*$/gi, '')
    .trim();

  // If notes is just common filler words, clear it
  if (/^(and|also|please|thanks|thank you|the|a|an|on|for)$/i.test(notes)) {
    notes = '';
  }

  return { modifiers, notes };
}

/**
 * Parse natural language special instructions and associate them with items.
 * Handles instructions like:
 * - "no onions on the kebab, extra garlic sauce, make it spicy"
 * - "kebab with extra spicy, hold the onions"
 * - "make the falafel crispy, sauce on the side"
 *
 * @param {string} instructionsText - Raw special instructions text
 * @param {object[]} normalizedItems - Array of already-matched menu items
 * @returns {object} Object with updated items and any general order notes
 */
export function parseSpecialInstructions(instructionsText, normalizedItems = []) {
  if (!instructionsText || typeof instructionsText !== 'string') {
    return {
      items: normalizedItems,
      orderNotes: '',
    };
  }

  // Split instructions by common delimiters
  const segments = instructionsText
    .split(/[,;]|\band\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const generalModifiers = [];
  const generalNotes = [];
  const itemModifierMap = new Map();

  // Initialize modifier map for each item
  for (const item of normalizedItems) {
    itemModifierMap.set(item.name.toLowerCase(), {
      item,
      additionalModifiers: [],
    });
  }

  // Process each segment
  for (const segment of segments) {
    // Check if this segment references a specific item
    const itemRef = findItemReference(segment, normalizedItems);

    // Parse the instruction
    const { modifiers, notes } = parseInstructionSegment(segment);

    if (itemRef) {
      // Associate with specific item
      const itemEntry = itemModifierMap.get(itemRef.name.toLowerCase());
      if (itemEntry) {
        itemEntry.additionalModifiers.push(...modifiers);
        if (notes) {
          // Add to item notes if significant
          if (!itemEntry.additionalNotes) {
            itemEntry.additionalNotes = [];
          }
          itemEntry.additionalNotes.push(notes);
        }
      }
    } else {
      // General instruction - apply to all items or as order note
      generalModifiers.push(...modifiers);
      if (notes) {
        generalNotes.push(notes);
      }
    }
  }

  // Build updated items array
  const updatedItems = normalizedItems.map((item) => {
    const itemEntry = itemModifierMap.get(item.name.toLowerCase());
    const existingModifiers = item.modifiers || [];
    const additionalModifiers = itemEntry ? itemEntry.additionalModifiers : [];
    const additionalNotes = itemEntry ? itemEntry.additionalNotes || [] : [];

    // If there's only one item, apply general modifiers to it
    const applicableGeneralModifiers =
      normalizedItems.length === 1 ? generalModifiers : [];

    // Merge modifiers, avoiding duplicates
    const allModifiers = [
      ...existingModifiers,
      ...additionalModifiers,
      ...applicableGeneralModifiers,
    ];
    const uniqueModifiers = deduplicateModifiers(allModifiers);

    // Build notes
    const existingNotes = item.notes || '';
    const newNotes = [...additionalNotes];
    if (normalizedItems.length === 1 && generalNotes.length > 0) {
      newNotes.push(...generalNotes);
    }
    const combinedNotes = [existingNotes, ...newNotes]
      .filter((n) => n)
      .join('; ')
      .trim();

    return {
      ...item,
      modifiers: uniqueModifiers,
      notes: combinedNotes || item.notes || '',
    };
  });

  // Determine order-level notes (only if multiple items)
  const orderNotes =
    normalizedItems.length > 1
      ? [...generalModifiers.map(formatModifierAsNote), ...generalNotes]
          .filter((n) => n)
          .join('; ')
      : '';

  return {
    items: updatedItems,
    orderNotes,
  };
}

/**
 * Find which item (if any) is referenced in an instruction segment.
 *
 * @param {string} segment - Instruction segment to check
 * @param {object[]} items - Array of menu items
 * @returns {object|null} The referenced item or null
 */
function findItemReference(segment, items) {
  const segmentLower = segment.toLowerCase();

  // Check for "on the <item>" or "for the <item>" patterns
  const onTheMatch = segmentLower.match(/(?:on|for|with)\s+(?:the\s+)?(\w+(?:\s+\w+)*)/);
  if (onTheMatch) {
    const refText = onTheMatch[1];
    for (const item of items) {
      const itemNameLower = item.name.toLowerCase();
      // Check if the reference matches part of the item name
      if (
        itemNameLower.includes(refText) ||
        refText.includes(itemNameLower.split(' ')[0])
      ) {
        return item;
      }
    }
  }

  // Check if item name appears directly in segment
  for (const item of items) {
    const itemNameLower = item.name.toLowerCase();
    const itemWords = itemNameLower.split(' ');

    // Check for main identifying word (usually first significant word)
    for (const word of itemWords) {
      if (word.length > 3 && segmentLower.includes(word)) {
        return item;
      }
    }
  }

  return null;
}

/**
 * Remove duplicate modifiers, keeping the most specific version.
 *
 * @param {string[]} modifiers - Array of modifier strings
 * @returns {string[]} Deduplicated modifiers
 */
function deduplicateModifiers(modifiers) {
  const seen = new Map();

  for (const mod of modifiers) {
    const normalized = mod.toLowerCase().trim();

    // Extract the base ingredient/subject
    const baseMatch = normalized.match(/(?:no|extra|light|double|add)\s+(.+)/);
    const base = baseMatch ? baseMatch[1] : normalized;

    // If we've seen this base, keep the more specific one
    if (seen.has(base)) {
      const existing = seen.get(base);
      // Keep the longer/more specific modifier
      if (mod.length > existing.length) {
        seen.set(base, mod);
      }
    } else {
      seen.set(base, mod);
    }
  }

  return Array.from(seen.values());
}

/**
 * Format a modifier as a readable note.
 *
 * @param {string} modifier - Modifier string
 * @returns {string} Formatted note
 */
function formatModifierAsNote(modifier) {
  return modifier.charAt(0).toUpperCase() + modifier.slice(1);
}

/**
 * Extract special instructions from order text that aren't part of item names.
 * This is useful when the order text contains inline modifiers.
 *
 * @param {string} orderText - Full order text
 * @returns {object} Extracted modifiers and remaining order text
 */
export function extractInlineInstructions(orderText) {
  if (!orderText || typeof orderText !== 'string') {
    return { modifiers: [], cleanedText: '', originalText: '' };
  }

  const { modifiers, notes } = parseInstructionSegment(orderText);

  return {
    modifiers,
    cleanedText: notes,
    originalText: orderText,
  };
}

/**
 * Validate and normalize a list of modifiers.
 * Removes invalid entries and normalizes formatting.
 *
 * @param {string[]} modifiers - Array of modifier strings
 * @returns {string[]} Validated and normalized modifiers
 */
export function validateModifiers(modifiers) {
  if (!Array.isArray(modifiers)) {
    return [];
  }

  return modifiers
    .filter((m) => typeof m === 'string' && m.trim().length > 0)
    .map((m) => m.trim().toLowerCase())
    .filter((m) => m.length >= 2 && m.length <= 50);
}

export default {
  parseSpecialInstructions,
  parseInstructionSegment,
  extractInlineInstructions,
  validateModifiers,
  MODIFIER_PATTERNS,
  COMMON_INGREDIENTS,
};
