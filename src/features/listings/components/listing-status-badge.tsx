import { Badge } from "@/components/ui/badge"
import type { Listing } from "../types"

// Same boundary OrderStatusPill/OrderStatusPill establish: Badge itself
// has no idea what "Published" or "Archived" mean — this file is where
// that domain knowledge lives. Tones chosen from Badge's existing,
// generic vocabulary (neutral/success/warning/outline) to best match
// the wireframe's own badge-draft/badge-published/badge-oos/
// badge-archived treatment, without extending the shared Badge
// primitive for this one call site (the wireframe's Published badge
// uses the brand-green hue specifically, which Badge's tone vocabulary
// doesn't carry a dedicated slot for — 'success' is the closest
// existing semantic fit).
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
