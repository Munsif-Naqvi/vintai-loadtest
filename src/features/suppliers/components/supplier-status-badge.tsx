import { Badge } from "@/components/ui/badge"
import { LocalDateTime } from "@/components/ui/local-date-time"
import type { SupplierSessionStatus } from "@/features/live-sessions/queries/get-supplier-session-statuses"

// Says what is happening, not just a state: a bare "Starting soon" or
// "Upcoming" didn't tell a buyer that it was this supplier's live session.
const LIVE_LABELS = {
  live: "Live now",
  // The session has started; video isn't up yet.
  starting_soon: "Going live soon",
  // Live, but the supplier's broadcast was interrupted.
  reconnecting: "Live · reconnecting…",
} as const

// Live wins over upcoming. Nothing is shown for neither.
export function SupplierStatusBadge({ live, upcoming }: SupplierSessionStatus) {
  if (live) {
    return <Badge tone={live.availability === "live" ? "destructive" : "warning"}>{LIVE_LABELS[live.availability]}</Badge>
  }
  if (upcoming) {
    return (
      <Badge tone="info">
        Going live{" "}
        <LocalDateTime value={upcoming.scheduled_start_at} options={{ weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }} />
      </Badge>
    )
  }
  return null
}
