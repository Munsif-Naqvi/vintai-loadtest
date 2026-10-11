import { Badge } from "@/components/ui/badge"
import { cn } from "@/utils/utils"
import type { LiveSession } from "../types"

// Same boundary ListingStatusBadge/OrderStatusPill establish: Badge
// itself has no idea what "Scheduled" or "Expired" mean — that domain
// knowledge lives here. Every status maps onto Badge's existing tone
// vocabulary — Expired gets "warning" specifically to distinguish an
// automatic cutoff (see docs/live-sessions.md: "Expired means the system
// closed it automatically") from a supplier's own deliberate Ended.
//
// Live (2026-10-11) is a calm success badge with a static dot, not the
// pulsing red "on air" treatment it used to borrow: a Live session is
// open for presenting, but the supplier may not be broadcasting yet
// (that's a separate, explicit Start Broadcasting step in the
// workspace). Pulsing red is now reserved for an actual broadcast — see
// BroadcastStatusBadge.
const STATUS_TONE: Record<LiveSession["status"], "info" | "success" | "neutral" | "warning"> = {
  Scheduled: "info",
  Live: "success",
  Ended: "neutral",
  Expired: "warning",
}

interface LiveSessionStatusBadgeProps {
  status: LiveSession["status"]
  className?: string
}

export function LiveSessionStatusBadge({ status, className }: LiveSessionStatusBadgeProps) {
  return (
    <Badge tone={STATUS_TONE[status]} className={cn(status === "Live" && "gap-1", className)}>
      {status === "Live" && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {status}
    </Badge>
  )
}
