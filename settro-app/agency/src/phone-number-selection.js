function digits(value) {
  return String(value || "").replace(/\D/g, "");
}

export function normalizeUsForwardNumber(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const normalizedDigits = digits(raw);
  if (normalizedDigits.length === 10) return `+1${normalizedDigits}`;
  if (normalizedDigits.length === 11 && normalizedDigits.startsWith("1")) {
    return `+${normalizedDigits}`;
  }
  return null;
}

export function parseAreaCode(value) {
  const normalized = normalizeUsForwardNumber(value);
  if (!normalized) return null;
  const localTenDigit = digits(normalized).slice(-10);
  if (localTenDigit.length !== 10) return null;
  return localTenDigit.slice(0, 3);
}

export function digitSimilarityScore(targetRaw, candidateRaw) {
  const target = digits(targetRaw).slice(-10);
  const candidate = digits(candidateRaw).slice(-10);
  if (!target || !candidate) return 0;

  const len = Math.min(target.length, candidate.length);
  let score = 0;
  for (let i = 1; i <= len; i += 1) {
    if (target[target.length - i] === candidate[candidate.length - i]) {
      score += i <= 4 ? 4 : 1;
    }
  }
  return score;
}

function buildScoreBreakdown(targetRaw, candidateRaw) {
  const target = digits(targetRaw).slice(-10);
  const candidate = digits(candidateRaw).slice(-10);

  if (target.length !== 10 || candidate.length !== 10) {
    return {
      total: 0,
      area_code_match: 0,
      prefix_match: 0,
      trailing_digit_similarity: 0,
    };
  }

  const areaCodeMatch = target.slice(0, 3) === candidate.slice(0, 3) ? 18 : 0;
  const prefixMatch = target.slice(0, 6) === candidate.slice(0, 6) ? 12 : 0;
  const trailingDigitSimilarity = digitSimilarityScore(target, candidate);

  return {
    total: areaCodeMatch + prefixMatch + trailingDigitSimilarity,
    area_code_match: areaCodeMatch,
    prefix_match: prefixMatch,
    trailing_digit_similarity: trailingDigitSimilarity,
  };
}

export function rankPhoneNumberCandidates(targetForwardNumber, candidates = []) {
  return (Array.isArray(candidates) ? candidates : [])
    .map((number) => {
      const breakdown = buildScoreBreakdown(targetForwardNumber, number?.phone_number);
      return {
        number,
        score: breakdown.total,
        score_breakdown: breakdown,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.number?.phone_number || "").localeCompare(
        String(b.number?.phone_number || "")
      );
    });
}

