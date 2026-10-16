// Helpers for case-insensitive "contains" filters through PostgREST.

// An ILIKE pattern matching `term` anywhere, with LIKE's wildcards (% _)
// and its escape character (\) in the user's text matched literally.
export function containsPattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
}

// A value for a PostgREST filter string such as .or('a.ilike.<value>,...'):
// double-quoted, with " and \ escaped, so commas, dots and parentheses in
// user text can't change the filter's structure.
export function quoteFilterValue(value: string): string {
  return `"${value.replace(/["\\]/g, (char) => `\\${char}`)}"`
}
