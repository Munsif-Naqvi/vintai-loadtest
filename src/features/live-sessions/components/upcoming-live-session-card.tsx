import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

interface UpcomingLiveSessionCardProps {
  title: string
  scheduledStartAt: string
}

// Public-discovery sibling of the supplier-facing UpcomingSessionsCard —
// same underlying Scheduled status, but presented as a thumbnail card
// (matching the wireframe's .stream-card treatment of upcoming sessions)
// rather than a list row, since this is the reseller-facing grid, not a
// management table. Not a link: a Scheduled session has no video to
// watch yet, matching getPublicLiveSessions' own reasoning for excluding
// Scheduled sessions from the watchable set.
export function UpcomingLiveSessionCard({ title, scheduledStartAt }: UpcomingLiveSessionCardProps) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="bg-sidebar relative flex aspect-video items-center justify-center overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
        <div className="absolute top-2.5 left-2.5">
          <Badge tone="neutral" className="bg-black/55 text-white border-transparent">
            {new Date(scheduledStartAt).toLocaleString(undefined, {
              weekday: "short",
              hour: "numeric",
              minute: "2-digit",
            })}
          </Badge>
        </div>
      </div>

      <div className="flex flex-col gap-1 p-3.5">
        <p className="truncate text-sm font-semibold">{title}</p>
        <p className="text-muted-foreground truncate text-xs">
          Scheduled for {new Date(scheduledStartAt).toLocaleString()}
        </p>
      </div>
    </Card>
  )
}
