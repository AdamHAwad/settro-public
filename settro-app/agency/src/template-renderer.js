const CONDITIONAL_BLOCK_REGEX = /\{\{#if\s+([A-Za-z0-9_]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g;
const VARIABLE_REGEX = /\{\{([A-Za-z0-9_]+)\}\}/g;
const ANY_TEMPLATE_TOKEN_REGEX = /\{\{[^}]+\}\}/g;

function normalizeValue(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

export function escapeHtml(value) {
  return normalizeValue(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isTruthyTemplateValue(value) {
  const normalized = normalizeValue(value).trim();
  if (!normalized) return false;
  if (normalized === '#') return false;
  if (normalized.toLowerCase() === 'null') return false;
  if (normalized.toLowerCase() === 'undefined') return false;
  return true;
}

export function renderTemplate(template, data = {}) {
  const input = normalizeValue(template);
  if (!input) return '';

  const withConditionals = input.replace(CONDITIONAL_BLOCK_REGEX, (_match, variableName, content) => {
    const value = data?.[variableName];
    if (!isTruthyTemplateValue(value)) return '';
    return renderTemplate(content, data);
  });

  return withConditionals.replace(VARIABLE_REGEX, (_match, variableName) => {
    return escapeHtml(data?.[variableName] ?? '');
  });
}

export function findUnresolvedTemplateTokens(html) {
  const tokens = String(html || '').match(ANY_TEMPLATE_TOKEN_REGEX) || [];
  return Array.from(new Set(tokens));
}
