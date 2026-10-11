import { Badge } from "@/components/ui/badge"
import type { Listing } from "../types"

// Listing status -> Badge tone ('success' is the closest fit for the
// wireframe's brand-green Published badge).
const STATUS_TONE: Record<
  Listing["status"],
  "neutral" | "success" | "warning" | "outline"
> = {
  Draft: "neutral",
  Published: "success",
  OutOfStock: "warning",
  Archived: "outline",
}

const STATUS_LABEL: Record<Listing["status"], string> = {
  Draft: "Draft",
  Published: "Published",
  OutOfStock: "Out of Stock",
  Archived: "Archived",
}

interface ListingStatusBadgeProps {
  status: Listing["status"]
  className?: string
}

export function ListingStatusBadge({ status, className }: ListingStatusBadgeProps) {
  return (
    <Badge tone={STATUS_TONE[status]} className={className}>
      {STATUS_LABEL[status]}
    </Badge>
  )
}
