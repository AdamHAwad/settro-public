export type AddressSuggestionOption = {
  value: string;
  label: string;
  keywords: string[];
};

type UsStateOption = {
  code: string;
  name: string;
};

type CountryOption = {
  code: string;
  name: string;
};

type UsCityOption = {
  city: string;
  state: string;
};

type InternationalCityOption = {
  city: string;
  country: string;
};

const US_STATES: UsStateOption[] = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
  { code: "DC", name: "District of Columbia" },
];

const COUNTRIES: CountryOption[] = [
  { code: "US", name: "United States" },
  { code: "CA", name: "Canada" },
  { code: "MX", name: "Mexico" },
  { code: "GB", name: "United Kingdom" },
  { code: "IE", name: "Ireland" },
  { code: "AU", name: "Australia" },
  { code: "NZ", name: "New Zealand" },
  { code: "FR", name: "France" },
  { code: "DE", name: "Germany" },
  { code: "IT", name: "Italy" },
  { code: "ES", name: "Spain" },
  { code: "PT", name: "Portugal" },
  { code: "NL", name: "Netherlands" },
  { code: "BE", name: "Belgium" },
  { code: "CH", name: "Switzerland" },
  { code: "AT", name: "Austria" },
  { code: "SE", name: "Sweden" },
  { code: "NO", name: "Norway" },
  { code: "DK", name: "Denmark" },
  { code: "FI", name: "Finland" },
  { code: "PL", name: "Poland" },
  { code: "CZ", name: "Czech Republic" },
  { code: "HU", name: "Hungary" },
  { code: "RO", name: "Romania" },
  { code: "GR", name: "Greece" },
  { code: "TR", name: "Turkey" },
  { code: "IL", name: "Israel" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "SA", name: "Saudi Arabia" },
  { code: "QA", name: "Qatar" },
  { code: "KW", name: "Kuwait" },
  { code: "OM", name: "Oman" },
  { code: "IN", name: "India" },
  { code: "PK", name: "Pakistan" },
  { code: "BD", name: "Bangladesh" },
  { code: "LK", name: "Sri Lanka" },
  { code: "NP", name: "Nepal" },
  { code: "CN", name: "China" },
  { code: "JP", name: "Japan" },
  { code: "KR", name: "South Korea" },
  { code: "SG", name: "Singapore" },
  { code: "MY", name: "Malaysia" },
  { code: "TH", name: "Thailand" },
  { code: "VN", name: "Vietnam" },
  { code: "PH", name: "Philippines" },
  { code: "ID", name: "Indonesia" },
  { code: "HK", name: "Hong Kong" },
  { code: "TW", name: "Taiwan" },
  { code: "BR", name: "Brazil" },
  { code: "AR", name: "Argentina" },
  { code: "CL", name: "Chile" },
  { code: "CO", name: "Colombia" },
  { code: "PE", name: "Peru" },
  { code: "UY", name: "Uruguay" },
  { code: "ZA", name: "South Africa" },
  { code: "EG", name: "Egypt" },
  { code: "NG", name: "Nigeria" },
  { code: "KE", name: "Kenya" },
  { code: "MA", name: "Morocco" },
];

const US_CITIES: UsCityOption[] = [
  { city: "New York", state: "NY" },
  { city: "Buffalo", state: "NY" },
  { city: "Rochester", state: "NY" },
  { city: "Syracuse", state: "NY" },
  { city: "Albany", state: "NY" },
  { city: "Los Angeles", state: "CA" },
  { city: "San Diego", state: "CA" },
  { city: "San Jose", state: "CA" },
  { city: "San Francisco", state: "CA" },
  { city: "Sacramento", state: "CA" },
  { city: "Fresno", state: "CA" },
  { city: "Houston", state: "TX" },
  { city: "Dallas", state: "TX" },
  { city: "Austin", state: "TX" },
  { city: "San Antonio", state: "TX" },
  { city: "Fort Worth", state: "TX" },
  { city: "El Paso", state: "TX" },
  { city: "Miami", state: "FL" },
  { city: "Orlando", state: "FL" },
  { city: "Tampa", state: "FL" },
  { city: "Jacksonville", state: "FL" },
  { city: "Fort Lauderdale", state: "FL" },
  { city: "Tallahassee", state: "FL" },
  { city: "Chicago", state: "IL" },
  { city: "Springfield", state: "IL" },
  { city: "Phoenix", state: "AZ" },
  { city: "Tucson", state: "AZ" },
  { city: "Mesa", state: "AZ" },
  { city: "Philadelphia", state: "PA" },
  { city: "Pittsburgh", state: "PA" },
  { city: "Harrisburg", state: "PA" },
  { city: "Columbus", state: "OH" },
  { city: "Cleveland", state: "OH" },
  { city: "Cincinnati", state: "OH" },
  { city: "Toledo", state: "OH" },
  { city: "Indianapolis", state: "IN" },
  { city: "Detroit", state: "MI" },
  { city: "Grand Rapids", state: "MI" },
  { city: "Lansing", state: "MI" },
  { city: "Charlotte", state: "NC" },
  { city: "Raleigh", state: "NC" },
  { city: "Greensboro", state: "NC" },
  { city: "Nashville", state: "TN" },
  { city: "Memphis", state: "TN" },
  { city: "Louisville", state: "KY" },
  { city: "Lexington", state: "KY" },
  { city: "Seattle", state: "WA" },
  { city: "Spokane", state: "WA" },
  { city: "Tacoma", state: "WA" },
  { city: "Portland", state: "OR" },
  { city: "Salem", state: "OR" },
  { city: "Denver", state: "CO" },
  { city: "Colorado Springs", state: "CO" },
  { city: "Boston", state: "MA" },
  { city: "Worcester", state: "MA" },
  { city: "Baltimore", state: "MD" },
  { city: "Annapolis", state: "MD" },
  { city: "Washington", state: "DC" },
  { city: "Atlanta", state: "GA" },
  { city: "Savannah", state: "GA" },
  { city: "Minneapolis", state: "MN" },
  { city: "Saint Paul", state: "MN" },
  { city: "Kansas City", state: "MO" },
  { city: "St. Louis", state: "MO" },
  { city: "Jefferson City", state: "MO" },
  { city: "New Orleans", state: "LA" },
  { city: "Baton Rouge", state: "LA" },
  { city: "Las Vegas", state: "NV" },
  { city: "Reno", state: "NV" },
  { city: "Salt Lake City", state: "UT" },
  { city: "Boise", state: "ID" },
  { city: "Omaha", state: "NE" },
  { city: "Lincoln", state: "NE" },
  { city: "Des Moines", state: "IA" },
  { city: "Madison", state: "WI" },
  { city: "Milwaukee", state: "WI" },
  { city: "Newark", state: "NJ" },
  { city: "Jersey City", state: "NJ" },
  { city: "Trenton", state: "NJ" },
  { city: "Hartford", state: "CT" },
  { city: "New Haven", state: "CT" },
  { city: "Providence", state: "RI" },
  { city: "Manchester", state: "NH" },
  { city: "Burlington", state: "VT" },
  { city: "Portland", state: "ME" },
  { city: "Richmond", state: "VA" },
  { city: "Virginia Beach", state: "VA" },
  { city: "Charleston", state: "SC" },
  { city: "Columbia", state: "SC" },
  { city: "Birmingham", state: "AL" },
  { city: "Montgomery", state: "AL" },
  { city: "Jackson", state: "MS" },
  { city: "Oklahoma City", state: "OK" },
  { city: "Tulsa", state: "OK" },
  { city: "Wichita", state: "KS" },
  { city: "Little Rock", state: "AR" },
  { city: "Fargo", state: "ND" },
  { city: "Sioux Falls", state: "SD" },
  { city: "Cheyenne", state: "WY" },
  { city: "Helena", state: "MT" },
  { city: "Anchorage", state: "AK" },
  { city: "Honolulu", state: "HI" },
];

const INTERNATIONAL_CITIES: InternationalCityOption[] = [
  { city: "Toronto", country: "CA" },
  { city: "Vancouver", country: "CA" },
  { city: "Montreal", country: "CA" },
  { city: "Mexico City", country: "MX" },
  { city: "London", country: "GB" },
  { city: "Dublin", country: "IE" },
  { city: "Paris", country: "FR" },
  { city: "Berlin", country: "DE" },
  { city: "Madrid", country: "ES" },
  { city: "Rome", country: "IT" },
  { city: "Amsterdam", country: "NL" },
  { city: "Zurich", country: "CH" },
  { city: "Stockholm", country: "SE" },
  { city: "Oslo", country: "NO" },
  { city: "Copenhagen", country: "DK" },
  { city: "Warsaw", country: "PL" },
  { city: "Prague", country: "CZ" },
  { city: "Istanbul", country: "TR" },
  { city: "Dubai", country: "AE" },
  { city: "Tel Aviv", country: "IL" },
  { city: "Mumbai", country: "IN" },
  { city: "Delhi", country: "IN" },
  { city: "Bengaluru", country: "IN" },
  { city: "Singapore", country: "SG" },
  { city: "Tokyo", country: "JP" },
  { city: "Seoul", country: "KR" },
  { city: "Bangkok", country: "TH" },
  { city: "Manila", country: "PH" },
  { city: "Sydney", country: "AU" },
  { city: "Melbourne", country: "AU" },
  { city: "Auckland", country: "NZ" },
  { city: "Sao Paulo", country: "BR" },
  { city: "Rio de Janeiro", country: "BR" },
  { city: "Buenos Aires", country: "AR" },
  { city: "Santiago", country: "CL" },
  { city: "Bogota", country: "CO" },
  { city: "Lima", country: "PE" },
  { city: "Johannesburg", country: "ZA" },
  { city: "Cape Town", country: "ZA" },
  { city: "Cairo", country: "EG" },
];

const normalizeLookupKey = (value: string) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const US_STATE_CODE_SET = new Set(US_STATES.map((state) => state.code));
const US_STATE_NAME_TO_CODE = new Map(
  US_STATES.map((state) => [normalizeLookupKey(state.name), state.code]),
);
const COUNTRY_CODE_SET = new Set(COUNTRIES.map((country) => country.code));
const COUNTRY_NAME_TO_CODE = new Map(
  COUNTRIES.map((country) => [normalizeLookupKey(country.name), country.code]),
);

const buildKeywords = (...values: string[]) =>
  values
    .map((value) => normalizeLookupKey(value))
    .filter(Boolean);

const US_STATE_SUGGESTIONS: AddressSuggestionOption[] = US_STATES.map((state) => ({
  value: state.code,
  label: `${state.code} - ${state.name}`,
  keywords: buildKeywords(state.code, state.name),
}));

const COUNTRY_SUGGESTIONS: AddressSuggestionOption[] = COUNTRIES.map((country) => ({
  value: country.code,
  label: `${country.code} - ${country.name}`,
  keywords: buildKeywords(country.code, country.name),
}));

const toUsCitySuggestion = (entry: UsCityOption): AddressSuggestionOption => ({
  value: entry.city,
  label: `${entry.city}, ${entry.state}`,
  keywords: buildKeywords(entry.city, entry.state, `${entry.city}, ${entry.state}`),
});

const toInternationalCitySuggestion = (entry: InternationalCityOption): AddressSuggestionOption => ({
  value: entry.city,
  label: `${entry.city}, ${entry.country}`,
  keywords: buildKeywords(entry.city, entry.country, `${entry.city}, ${entry.country}`),
});

const US_CITY_SUGGESTIONS = US_CITIES.map(toUsCitySuggestion);
const INTERNATIONAL_CITY_SUGGESTIONS = INTERNATIONAL_CITIES.map(toInternationalCitySuggestion);

export function normalizeUSStateCode(value: string): string | null {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const upper = raw.toUpperCase();
  if (US_STATE_CODE_SET.has(upper)) return upper;

  const parsedCode = upper.match(/^([A-Z]{2})\b/);
  if (parsedCode && US_STATE_CODE_SET.has(parsedCode[1])) return parsedCode[1];

  return US_STATE_NAME_TO_CODE.get(normalizeLookupKey(raw)) || null;
}

export function normalizeCountryCode(value: string): string | null {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const upper = raw.toUpperCase();
  if (COUNTRY_CODE_SET.has(upper)) return upper;

  const parsedCode = upper.match(/^([A-Z]{2})\b/);
  if (parsedCode && COUNTRY_CODE_SET.has(parsedCode[1])) return parsedCode[1];

  const byName = COUNTRY_NAME_TO_CODE.get(normalizeLookupKey(raw));
  if (byName) return byName;

  // Allow typed ISO code even if not listed in suggestions.
  if (/^[A-Z]{2}$/.test(upper)) return upper;

  return null;
}

export function normalizeBillingCity(value: string): string {
  const trimmed = String(value || "").replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  const cityWithRegion = trimmed.match(/^(.+?),\s*[A-Za-z]{2}$/);
  return cityWithRegion ? cityWithRegion[1].trim() : trimmed;
}

export function getUSStateSuggestionOptions(): AddressSuggestionOption[] {
  return US_STATE_SUGGESTIONS;
}

export function getCountrySuggestionOptions(): AddressSuggestionOption[] {
  return COUNTRY_SUGGESTIONS;
}

export function getCitySuggestionOptions({
  countryCode,
  stateCode,
}: {
  countryCode: string | null;
  stateCode: string | null;
}): AddressSuggestionOption[] {
  if (!countryCode || countryCode === "US") {
    if (stateCode && US_STATE_CODE_SET.has(stateCode)) {
      const narrowed = US_CITY_SUGGESTIONS.filter((option) => option.label.endsWith(`, ${stateCode}`));
      if (narrowed.length > 0) return narrowed;
    }
    return US_CITY_SUGGESTIONS;
  }

  const narrowedInternational = INTERNATIONAL_CITY_SUGGESTIONS.filter((option) =>
    option.label.endsWith(`, ${countryCode}`),
  );

  if (narrowedInternational.length > 0) return narrowedInternational;
  return INTERNATIONAL_CITY_SUGGESTIONS;
}
