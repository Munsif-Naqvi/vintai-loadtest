import { cn } from "@/utils/utils"

interface StarRatingProps {
  // 0-5; the stars are filled to the nearest whole star.
  value: number
  // Read aloud instead of the stars, e.g. "Rated 4.3 out of 5".
  label: string
  className?: string
}

// Display only (gold stars are decorative; the label carries the value).
export function StarRating({ value, label, className }: StarRatingProps) {
  const filled = Math.round(value)
  return (
    <span role="img" aria-label={label} className={cn("inline-flex gap-0.5 leading-none", className)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} aria-hidden="true" className={star <= filled ? "text-gold" : "text-border"}>
          ★
        </span>
      ))}
    </span>
  )
}
