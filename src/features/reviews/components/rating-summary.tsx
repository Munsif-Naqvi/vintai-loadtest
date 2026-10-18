import { cn } from "@/utils/utils"
import { formatRatingAverage } from "../validation/submit-order-reviews"

interface RatingSummaryProps {
  average: number
  count: number
  // "compact": ★ 4.8 (12), for listing cards.
  // "reviews": ★ 4.9 (27 reviews), for the supplier profile header.
  variant?: "compact" | "reviews"
  className?: string
}

// One rating line, shared by listing cards and the supplier header so the
// star, number format (formatRatingAverage, display rounding only) and
// spacing match everywhere. Callers render nothing when there are no
// ratings; this never shows a zero.
export function RatingSummary({ average, count, variant = "compact", className }: RatingSummaryProps) {
  const value = formatRatingAverage(average)
  const reviews = `${count} ${count === 1 ? "review" : "reviews"}`
  return (
    <p className={cn("flex items-center gap-1 text-xs leading-none", className)}>
      <span aria-hidden="true" className="text-gold">
        ★
      </span>
      <span aria-hidden="true" className="text-foreground font-semibold">
        {value}
      </span>
      <span aria-hidden="true" className="text-muted-foreground">
        ({variant === "reviews" ? reviews : count})
      </span>
      <span className="sr-only">
        Rated {value} out of 5 from {reviews}
      </span>
    </p>
  )
}
