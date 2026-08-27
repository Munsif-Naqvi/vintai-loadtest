import { Badge } from "@/components/ui/badge"
import { cn } from "@/utils/utils"
import type { LiveSession } from "../types"

// Same boundary ListingStatusBadge/OrderStatusPill establish: Badge
// itself has no idea what "Scheduled" or "Expired" mean — that domain
// knowledge lives here. Live gets the same pulsing-dot destructive
// treatment already established for LiveSessionCard and
// SupplierLiveWorkspace's own top overlay, reused verbatim rather than
// reinvented, since a live-and-broadcasting session is a genuinely
// different visual signal than a plain status label. Scheduled/Ended/
// Expired map onto Badge's existing generic tone vocabulary — Expired
// gets "warning" specifically to distinguish an automatic cutoff (see
// docs/live-sessions.md: "Expired means the system closed it
// automatically") from a supplier's own deliberate Ended.
const STATUS_TONE: Record<
  Exclude<LiveSession["status"], "Live">,
  "info" | "neutral" | "warning"
> = {
  Scheduled: "info",
  Ended: "neutral",
  Expired: "warning",
}

interface LiveSessionStatusBadgeProps {
  status: LiveSession["status"]
  className?: string
}

export function LiveSessionStatusBadge({ status, className }: LiveSessionStatusBadgeProps) {
  if (status === "Live") {
    return (
      <Badge className={cn("bg-destructive gap-1 border-none text-white", className)}>
        <span className="size-1.5 animate-pulse rounded-full bg-white" />
        LIVE
      </Badge>
    )
  }

  return (
    <Badge tone={STATUS_TONE[status]} className={className}>
      {status}
    </Badge>
  )
}
