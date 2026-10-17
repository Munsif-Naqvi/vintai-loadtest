// The curated brand registry: the brands VintAI features in the homepage
// brand carousel, offers in the supplier listing form's brand selector,
// and filters by on /listings?brand=<slug>.
//
// To add a brand: add one entry below, and (optionally) its logo file
// under public/brands/. Nothing else needs to change: the carousel, the
// form selector, the /listings filter and its URL all read this list.
//
// Matching (shared by the carousel and the filter, done in the database
// by public.search_listings(p_brands) and
// public.curated_brand_availability(), migration
// 20261019120000_curated_brand_discovery.sql): a listing belongs to a
// brand when its stored brand, normalized by public.search_normalize()
// (lower-case, apostrophes dropped, punctuation and spaces removed),
// equals the brand's name or one of its aliases normalized the same way.
// So case, apostrophes (’ ' `), spacing and punctuation never need
// aliases: "Levi's", "Levis", "LEVI’S" and "levi s" are all "Levi's".
// Aliases are only for genuinely different spellings or names of the same
// brand. Matching is exact, never a substring, so "Nike / Adidas mix",
// "Mixed" or "Levi's style" match no single brand.

export interface CuratedBrandLogo {
  // A file under public/, never a remote URL.
  src: string
  // Intrinsic size (or viewBox) of the file, for its aspect ratio.
  width: number
  height: number
}

export interface CuratedBrand {
  // The /listings?brand= value. Lower-case, stable: changing it breaks links.
  slug: string
  // Canonical display name; also what the form stores when it's selected.
  name: string
  // Other spellings or names that mean this brand (see matching above).
  // Must not overlap another brand's name or aliases.
  aliases: readonly string[]
  // null: no logo file yet; the carousel shows the name as a wordmark.
  logo: CuratedBrandLogo | null
  // false: kept for the filter and the form, left out of the carousel.
  active: boolean
}

export const CURATED_BRANDS: readonly CuratedBrand[] = [
  {
    slug: 'carhartt',
    name: 'Carhartt',
    // Carhartt WIP is Carhartt's own European label; "Carhart" is a common misspelling.
    aliases: ['Carhartt WIP', 'Carhartt Work In Progress', 'Carhart'],
    // Supplied by the VintAI team (raster wordmark, cropped).
    logo: { src: '/brands/carhartt.png', width: 193, height: 26 },
    active: true,
  },
  {
    slug: 'levis',
    name: "Levi's",
    aliases: ['Levi', 'Levi Strauss', 'Levi Strauss & Co.'],
    // Supplied by the VintAI team (batwing).
    logo: { src: '/brands/levis.svg', width: 306.549, height: 127.407 },
    active: true,
  },
  {
    slug: 'nike',
    name: 'Nike',
    aliases: [],
    // Simple Icons (CC0), simpleicons.org; source: nike.com. viewBox cropped to the swoosh.
    logo: { src: '/brands/nike.svg', width: 24, height: 9.2 },
    active: true,
  },
  {
    slug: 'adidas',
    name: 'Adidas',
    aliases: ['Adidas Originals'],
    // Simple Icons (CC0), simpleicons.org; source: adidas.com.
    logo: { src: '/brands/adidas.svg', width: 24, height: 24 },
    active: true,
  },
  {
    slug: 'ralph-lauren',
    name: 'Ralph Lauren',
    // "Polo" alone is not an alias: it is also U.S. Polo Assn. and a garment.
    aliases: ['Polo Ralph Lauren', 'Polo by Ralph Lauren', 'Ralph Lauren Polo', 'Lauren Ralph Lauren'],
    // Supplied by the VintAI team (Polo Ralph Lauren wordmark).
    logo: { src: '/brands/ralph-lauren.svg', width: 600, height: 186.1 },
    active: true,
  },
  {
    slug: 'tommy-hilfiger',
    name: 'Tommy Hilfiger',
    // "TommyHilfiger" needs no alias (normalization). "Tommy" alone is not
    // one: it is also Tommy Bahama and others.
    aliases: ['Tommy Jeans', 'Hilfiger Denim'],
    // Supplied by the VintAI team; the flag only, as the full lockup is
    // too wide to read at tile size.
    logo: { src: '/brands/tommy-hilfiger.svg', width: 35.234, height: 22.916 },
    active: true,
  },
  {
    slug: 'wrangler',
    name: 'Wrangler',
    aliases: [],
    logo: null,
    active: true,
  },
]

export function getCuratedBrand(slug: string | null | undefined): CuratedBrand | null {
  return CURATED_BRANDS.find((brand) => brand.slug === slug) ?? null
}

// Every name that resolves to the brand: the canonical name and its aliases.
export function brandMatchNames(brand: CuratedBrand): string[] {
  return [brand.name, ...brand.aliases]
}

// Stored brand values for inventory that isn't one brand. Not curated
// brands, and never aliases of one: a Mixed bale is not a Nike listing.
export const MIXED_BRAND = 'Mixed'
export const UNBRANDED_BRAND = 'Unbranded'
