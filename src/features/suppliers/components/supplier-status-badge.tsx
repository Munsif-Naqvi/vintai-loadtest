import { Badge } from "@/components/ui/badge"
import { LocalDateTime } from "@/components/ui/local-date-time"
import type { SupplierSessionStatus } from "@/features/live-sessions/queries/get-supplier-session-statuses"

const LIVE_LABELS = {
  live: "Live now",
  starting_soon: "Starting soon",
  reconnecting: "Reconnecting…",
} as const

// Live wins over upcoming. Nothing is shown for neither.
export function SupplierStatusBadge({ live, upcoming }: SupplierSessionStatus) {
  if (live) {
    return <Badge tone={live.availability === "live" ? "destructive" : "warning"}>{LIVE_LABELS[live.availability]}</Badge>
  }
  if (upcoming) {
    return (
      <Badge tone="info">
        Upcoming ·{" "}
        <LocalDateTime value={upcoming.scheduled_start_at} options={{ weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }} />
      </Badge>
    )
  }
  return null
}
