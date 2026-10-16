import type { SearchInterpretation } from '../types'

const quote = (text: string) => `“${text}”`

export interface AlternativesCopy {
  // The "no direct matches" statement, e.g. No Levi's listings match "sweaters".
  title: string
  // One line explaining why the group below is not a match.
  description: string
  // Heading of the alternatives group, e.g. Other listings matching "sweaters".
  heading: string
}

// Wording for a search that has no direct matches but has alternatives.
// Shared by the /listings page and autocomplete, so both label
// alternatives the same way and never as matches for the full query.
export function describeAlternatives(query: string, interpretation: SearchInterpretation): AlternativesCopy {
  const relaxed = interpretation.relaxedTerms ?? interpretation.terms ?? query

  if (interpretation.brand && interpretation.terms) {
    return {
      title: `No ${interpretation.brand} listings match ${quote(interpretation.terms)}`,
      description: `These are other brands’ listings, not ${interpretation.brand}.`,
      heading: `Other listings matching ${quote(relaxed)}`,
    }
  }

  if (interpretation.unmatchedTerms.length > 0) {
    const unmatched = interpretation.unmatchedTerms.join(' ')
    return {
      title: `No listings found for ${quote(query)}`,
      description: `Nothing matched ${quote(unmatched)}. These listings match ${quote(relaxed)} only.`,
      heading: `Listings matching ${quote(relaxed)}`,
    }
  }

  return {
    title: `No listings found for ${quote(query)}`,
    description: 'These listings match part of your search.',
    heading: 'Related listings',
  }
}
