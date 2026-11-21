import { CURATED_BRANDS, getCuratedBrand, MIXED_BRAND, UNBRANDED_BRAND } from '../data/curated-brands'

// The brand selector, resolved to the text stored in listings.brand.
// `brand_choice`: a curated slug (its canonical name), mixed, unbranded,
// other (`brand_other`, whitespace-collapsed, case kept), or keep (edit
// only: leave a legacy stored value untouched; the column isn't written).
// Without brand_choice, falls back to the plain `brand` field.

export const BRAND_CHOICE_MIXED = 'mixed'
export const BRAND_CHOICE_UNBRANDED = 'unbranded'
export const BRAND_CHOICE_OTHER = 'other'
export const BRAND_CHOICE_KEEP = 'keep'

export const BRAND_MAX_LENGTH = 120

export type BrandResolution =
  | { ok: true; brand: string }
  | { ok: true; keep: true }
  | { ok: false; error: string }

type FormValue = FormDataEntryValue | null | undefined

function text(value: FormValue): string | null {
  return typeof value === 'string' ? value : null
}

// Whitespace only, so the name stays as typed ("Stüssy" stays "Stüssy").
export function cleanCustomBrand(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function resolveBrandInput(
  fields: { choice: FormValue; other: FormValue; brand: FormValue },
  { allowKeep }: { allowKeep: boolean }
): BrandResolution {
  const choice = text(fields.choice)

  if (choice === null) {
    // Plain brand string (validated by the listing schema).
    const legacy = text(fields.brand)
    return legacy === null ? { ok: false, error: 'Please choose a brand.' } : { ok: true, brand: legacy }
  }

  const curated = getCuratedBrand(choice)
  if (curated) return { ok: true, brand: curated.name }

  switch (choice) {
    case BRAND_CHOICE_MIXED:
      return { ok: true, brand: MIXED_BRAND }
    case BRAND_CHOICE_UNBRANDED:
      return { ok: true, brand: UNBRANDED_BRAND }
    case BRAND_CHOICE_OTHER: {
      const custom = cleanCustomBrand(text(fields.other) ?? '')
      if (custom === '') return { ok: false, error: 'Enter the brand name.' }
      if (Array.from(custom).length > BRAND_MAX_LENGTH) {
        return { ok: false, error: `Brand names are limited to ${BRAND_MAX_LENGTH} characters.` }
      }
      if (!/[\p{L}\p{N}]/u.test(custom)) return { ok: false, error: 'Enter the brand name.' }
      return { ok: true, brand: custom }
    }
    case BRAND_CHOICE_KEEP:
      return allowKeep ? { ok: true, keep: true } : { ok: false, error: 'Please choose a brand.' }
    case '':
      return { ok: false, error: 'Please choose a brand.' }
    default:
      return { ok: false, error: 'Please choose a brand from the list.' }
  }
}

export interface BrandSelection {
  choice: string
  // Prefills the Other input (an existing custom value), or ''.
  other: string
}

// Only an exact stored value selects a curated brand, Mixed or Unbranded;
// anything else starts on "keep", so saving without touching the brand
// never rewrites it.
export function initialBrandSelection(stored: string): BrandSelection {
  const curated = CURATED_BRANDS.find((brand) => brand.name === stored)
  if (curated) return { choice: curated.slug, other: '' }
  if (stored === MIXED_BRAND) return { choice: BRAND_CHOICE_MIXED, other: '' }
  if (stored === UNBRANDED_BRAND) return { choice: BRAND_CHOICE_UNBRANDED, other: '' }
  return { choice: BRAND_CHOICE_KEEP, other: stored.trim() === '-' ? '' : stored.trim() }
}
