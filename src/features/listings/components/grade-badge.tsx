import { Badge } from "@/components/ui/badge"
import { cn } from "@/utils/utils"
import type { ListingGrade } from "../validation/create-listing"

// A is gold (the value colour), B forest, C neutral; they also differ in
// lightness, not hue alone.
const GRADE_TONE: Record<ListingGrade, "gold" | "success" | "outline"> = {
  A: "gold",
  B: "success",
  C: "outline",
}

interface GradeBadgeProps {
  grade: ListingGrade
  // "label" reads "Grade A"; the default is just the letter.
  label?: boolean
  size?: "sm" | "md"
  className?: string
}

export function GradeBadge({ grade, label = false, size = "sm", className }: GradeBadgeProps) {
  return (
    <Badge
      tone={GRADE_TONE[grade]}
      aria-label={label ? undefined : `Grade ${grade}`}
      className={cn(
        "rounded-md font-bold",
        grade === "B" && "border border-success/30",
        size === "sm" ? "h-5 px-1.5 py-0 text-[11px]" : "h-6 px-2 py-0 text-xs",
        className
      )}
    >
      {label ? `Grade ${grade}` : grade}
    </Badge>
  )
}
