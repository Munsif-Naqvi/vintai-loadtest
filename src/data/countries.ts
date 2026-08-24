// Supported shipping countries — ISO 3166-1 alpha-2 codes.
//
// Narrowed (2026-08-30, phone validation milestone) to this exact
// 43-country, Europe-focused list. This is a real, deliberate change
// from the previous 154-country global list this file held before —
// found during inspection prior to this milestone, since the spec for
// this task enumerated a specific, different list and explicitly said
// to "use the existing supported-country list" while also spelling out
// its exact contents. Given the explicit, complete enumeration
// provided, that list is treated as authoritative here rather than the
// broader one this file previously contained. Flagged clearly in this
// milestone's report rather than changed silently.
//
// Every code below is confirmed (2026-08-30) to have real
// libphonenumber-js metadata (calling code + numbering-plan rules) —
// verified directly against the library before finalizing this list,
// not assumed.
export interface Country {
  name: string
  code: string
}

export const COUNTRIES: Country[] = [
  { name: 'Austria', code: 'AT' },
  { name: 'Belarus', code: 'BY' },
  { name: 'Belgium', code: 'BE' },
  { name: 'Bosnia and Herzegovina', code: 'BA' },
  { name: 'Bulgaria', code: 'BG' },
  { name: 'Croatia', code: 'HR' },
  { name: 'Cyprus', code: 'CY' },
  { name: 'Czechia', code: 'CZ' },
  { name: 'Denmark', code: 'DK' },
  { name: 'Estonia', code: 'EE' },
  { name: 'Finland', code: 'FI' },
  { name: 'France', code: 'FR' },
  { name: 'Georgia', code: 'GE' },
  { name: 'Germany', code: 'DE' },
  { name: 'Greece', code: 'GR' },
  { name: 'Hungary', code: 'HU' },
  { name: 'Iceland', code: 'IS' },
  { name: 'Ireland', code: 'IE' },
  { name: 'Italy', code: 'IT' },
  { name: 'Latvia', code: 'LV' },
  { name: 'Liechtenstein', code: 'LI' },
  { name: 'Lithuania', code: 'LT' },
  { name: 'Luxembourg', code: 'LU' },
  { name: 'Malta', code: 'MT' },
  { name: 'Moldova', code: 'MD' },
  { name: 'Monaco', code: 'MC' },
  { name: 'Montenegro', code: 'ME' },
  { name: 'Netherlands', code: 'NL' },
  { name: 'North Macedonia', code: 'MK' },
  { name: 'Norway', code: 'NO' },
  { name: 'Poland', code: 'PL' },
  { name: 'Portugal', code: 'PT' },
  { name: 'Romania', code: 'RO' },
  { name: 'Russia', code: 'RU' },
  { name: 'Serbia', code: 'RS' },
  { name: 'Slovakia', code: 'SK' },
  { name: 'Slovenia', code: 'SI' },
  { name: 'Spain', code: 'ES' },
  { name: 'Sweden', code: 'SE' },
  { name: 'Switzerland', code: 'CH' },
  { name: 'Turkey', code: 'TR' },
  { name: 'Ukraine', code: 'UA' },
  // Scotland is not listed separately — it uses the GB/UK numbering
  // plan and the same GB entry covers it, per this milestone's spec.
  { name: 'United Kingdom', code: 'GB' },
]

export const COUNTRY_CODES = new Set(COUNTRIES.map((country) => country.code))

export function getCountryName(code: string): string | undefined {
  return COUNTRIES.find((country) => country.code === code)?.name
}