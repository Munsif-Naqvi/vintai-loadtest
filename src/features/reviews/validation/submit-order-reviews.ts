import { z } from 'zod'

// Mirrors submit_order_reviews() and the review tables' checks, which
// enforce the same rules again: ratings are whole numbers 1-5 (both
// required), texts are optional, trimmed, empty = no text, at most 2000
// characters (counted as Postgres char_length counts them).
export const REVIEW_TEXT_MAX_LENGTH = 2000
// Written reviews shown on a listing or supplier page.
export const REVIEW_DISPLAY_LIMIT = 10

const rating = (label: string) =>
  z.preprocess(
    (value) => (value === null || value === undefined || value === '' ? undefined : Number(value)),
    z
      .number({ error: `Choose a ${label} rating.` })
      .int(`Choose a ${label} rating.`)
      .min(1, `Choose a ${label} rating from 1 to 5 stars.`)
      .max(5, `Choose a ${label} rating from 1 to 5 stars.`)
  )

const reviewText = z
  .string()
  .nullish()
  .transform((value) => {
    const trimmed = (value ?? '').trim()
    return trimmed === '' ? null : trimmed
  })
  .refine(
    (value) => value === null || Array.from(value).length <= REVIEW_TEXT_MAX_LENGTH,
    `Reviews are limited to ${REVIEW_TEXT_MAX_LENGTH.toLocaleString('en-GB')} characters.`
  )

export const submitOrderReviewsSchema = z.object({
  listing_rating: rating('listing'),
  listing_text: reviewText,
  supplier_rating: rating('supplier'),
  supplier_text: reviewText,
})

export type SubmitOrderReviewsInput = z.output<typeof submitOrderReviewsSchema>

// Display only: one decimal, rounded half up. Individual ratings are never
// rounded before averaging (the database returns the unrounded mean).
export function formatRatingAverage(average: number): string {
  return (Math.round(average * 10) / 10).toFixed(1)
}
