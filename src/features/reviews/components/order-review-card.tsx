import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { StarRating } from "./star-rating"
import { OrderReviewForm } from "./order-review-form"
import type { OwnOrderReviewsResult, SubmittedReview } from "../types"

interface OrderReviewCardProps {
  orderId: string
  reviews: OwnOrderReviewsResult
}

function SubmittedRow({ label, review }: { label: string; review: SubmittedReview | null }) {
  if (!review) return null
  return (
    <div className="flex flex-col gap-1 border-b border-border py-2 last:border-b-0">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <StarRating value={review.rating} label={`${review.rating} out of 5 stars`} />
      </div>
      {review.body && <p className="text-sm whitespace-pre-line break-words">{review.body}</p>}
    </div>
  )
}

// Reseller order detail, Completed orders only (the caller decides; the
// server re-checks on submit). Shows the form until the purchase has been
// reviewed, then the submitted review read-only.
export function OrderReviewCard({ orderId, reviews }: OrderReviewCardProps) {
  return (
    <Card className="gap-2 py-5">
      <CardHeader className="pb-0">
        <p className="text-sm font-semibold">Review this purchase</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {!reviews.ok ? (
          <p role="alert" className="text-muted-foreground text-sm">
            Your review status couldn&apos;t be loaded right now. Please try again shortly.
          </p>
        ) : reviews.listing || reviews.supplier ? (
          <>
            <p className="text-muted-foreground text-xs">Thanks for your review. Reviews can&apos;t be edited.</p>
            <SubmittedRow label="Listing" review={reviews.listing} />
            <SubmittedRow label="Supplier" review={reviews.supplier} />
          </>
        ) : (
          <OrderReviewForm orderId={orderId} />
        )}
      </CardContent>
    </Card>
  )
}
