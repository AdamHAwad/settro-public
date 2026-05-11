const DOMAIN_LABEL_REGEX = /^[a-z0-9-]+$/;

function sanitizeToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function collapseDomainLabel(value) {
  return sanitizeToken(value).replace(/-+/g, '-').slice(0, 63).replace(/^-+|-+$/g, '');
}

function compactLabel(value) {
  return collapseDomainLabel(value).replace(/-/g, '').slice(0, 63);
}

function pickBaseName(restaurant = {}) {
  return (
    restaurant.dba_name ||
    restaurant.legal_business_name ||
    restaurant.name ||
    'restaurant'
  );
}

function pickCity(restaurant = {}) {
  return collapseDomainLabel(restaurant.city || '');
}

function pickState(restaurant = {}) {
  return collapseDomainLabel(restaurant.state || '');
}

function unique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

export function parseSupportedTlds(raw = process.env.AGENCY_DOMAIN_SUPPORTED_TLDS || 'com,net') {
  const normalized = String(raw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean)
    .filter((entry) => ['com', 'net'].includes(entry));
  const list = unique(normalized);
  return list.length > 0 ? list : ['com', 'net'];
}

export function generateDomainStems(restaurant = {}) {
  const base = collapseDomainLabel(pickBaseName(restaurant));
  const city = pickCity(restaurant);
  const state = pickState(restaurant);
  const shortBase = base.split('-').slice(0, 2).join('-');

  const stems = unique([
    base,
    city ? `${base}-${city}` : null,
    state ? `${base}-${state}` : null,
    city ? compactLabel(`${base}-${city}`) : compactLabel(base),
    state ? compactLabel(`${base}-${state}`) : null,
    shortBase || null,
  ])
    .map((stem) => collapseDomainLabel(stem))
    .filter((stem) => stem && stem.length >= 3 && stem.length <= 63)
    .filter((stem) => DOMAIN_LABEL_REGEX.test(stem));

  return unique(stems).slice(0, 24);
}

export function generateDomainCandidates(restaurant = {}, tlds = parseSupportedTlds()) {
  const stems = generateDomainStems(restaurant);
  const candidates = [];
  for (const stem of stems) {
    for (const tld of tlds) {
      candidates.push({
        stem,
        tld,
        domain: `${stem}.${tld}`,
      });
    }
  }
  return candidates;
}

function lexicalSimilarity(source, target) {
  const a = String(source || '');
  const b = String(target || '');
  if (!a || !b) return 0;
  const max = Math.max(a.length, b.length);
  let matched = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    if (a[i] === b[i]) matched += 1;
  }
  return matched / max;
}

export function rankDomainCandidates({
  candidates = [],
  availabilityByDomain = {},
  priceByDomain = {},
  aiRankByDomain = {},
  maxPriceUsd = 12,
  restaurant = {},
}) {
  const base = collapseDomainLabel(pickBaseName(restaurant));
  const eligible = [];

  for (const candidate of candidates) {
    const domain = String(candidate?.domain || '').toLowerCase();
    if (!domain) continue;

    const available = Boolean(availabilityByDomain[domain]);
    if (!available) continue;

    const price = Number(priceByDomain[domain]);
    if (!Number.isFinite(price)) continue;
    if (price > maxPriceUsd) continue;

    const aiRank = Number(aiRankByDomain[domain] || 0);
    const lexical = lexicalSimilarity(base, candidate.stem);
    eligible.push({
      ...candidate,
      available: true,
      priceUsd: Number(price.toFixed(2)),
      aiRank: Number.isFinite(aiRank) ? aiRank : 0,
      lexicalScore: lexical,
    });
  }

  eligible.sort((a, b) => {
    if (a.priceUsd !== b.priceUsd) return a.priceUsd - b.priceUsd;
    if (b.aiRank !== a.aiRank) return b.aiRank - a.aiRank;
    if (b.lexicalScore !== a.lexicalScore) return b.lexicalScore - a.lexicalScore;
    return a.domain.localeCompare(b.domain);
  });

  return eligible;
}

export function chooseBestDomainCandidate(input) {
  const ranked = rankDomainCandidates(input);
  return ranked[0] || null;
}
