import { LocalDateTime } from "@/components/ui/local-date-time"
import { StarRating } from "./star-rating"
import { formatRatingAverage } from "../validation/submit-order-reviews"
import type { ReviewSummaryResult } from "../types"

interface ReviewsSectionProps {
  id: string
  title: string
  // "listing" or "supplier": used in the empty-state and summary copy.
  subject: string
  result: ReviewSummaryResult
}

// Public reviews for one listing or one supplier: the average of every
// star rating (with or without text) and its count, then the newest
// written reviews. Text is rendered as plain text (React escapes it).
export function ReviewsSection({ id, title, subject, result }: ReviewsSectionProps) {
  const headingId = `${id}-heading`

  return (
    <section id={id} aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-lg font-bold">
        {title}
      </h2>

      {!result.ok ? (
        <p role="alert" className="text-muted-foreground text-sm">
          Reviews couldn&apos;t be loaded right now. Please try again shortly.
        </p>
      ) : !result.summary || result.summary.ratingCount === 0 || result.summary.ratingAverage === null ? (
        <p className="text-muted-foreground text-sm">No reviews yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-2xl font-bold">{formatRatingAverage(result.summary.ratingAverage)}</span>
            <StarRating
              value={result.summary.ratingAverage}
              label={`Rated ${formatRatingAverage(result.summary.ratingAverage)} out of 5`}
              className="text-lg"
            />
            <span className="text-muted-foreground text-sm">
              {result.summary.ratingCount} {result.summary.ratingCount === 1 ? "rating" : "ratings"} from verified
              purchases of this {subject}
            </span>
          </div>

          {result.summary.reviews.length > 0 && (
            <ul className="flex flex-col gap-3">
              {result.summary.reviews.map((review) => (
                <li key={review.id} className="bg-linen flex flex-col gap-1.5 rounded-xl px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span
                      aria-hidden="true"
                      className="bg-muted text-muted-foreground flex size-6 items-center justify-center rounded-full font-bold"
                    >
                      {review.reviewer_initial || "?"}
                    </span>
                    <StarRating value={review.rating} label={`${review.rating} out of 5 stars`} />
                    {review.verified_purchase && <span className="text-success font-semibold">✓ Verified purchase</span>}
                    <span className="text-muted-foreground">
                      <LocalDateTime value={review.created_at} options={{ day: "numeric", month: "short", year: "numeric" }} />
                    </span>
                  </div>
                  <p className="text-sm whitespace-pre-line break-words">{review.body}</p>
                </li>
              ))}
            </ul>
          )}
          {result.summary.writtenCount > result.summary.reviews.length && (
            <p className="text-muted-foreground text-xs">
              Showing the {result.summary.reviews.length} newest of {result.summary.writtenCount} written reviews.
            </p>
          )}
        </>
      )}
    </section>
  )
}
