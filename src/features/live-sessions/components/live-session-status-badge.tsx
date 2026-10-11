import { Badge } from "@/components/ui/badge"
import { cn } from "@/utils/utils"
import type { LiveSession } from "../types"

// Expired (automatic cutoff) gets "warning" to distinguish it from a
// deliberate Ended. Live is a calm success badge: the session is open
// but may not be broadcasting yet. Pulsing red is reserved for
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
