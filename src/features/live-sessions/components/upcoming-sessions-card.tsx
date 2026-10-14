import Link from "next/link"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import type { LiveSession } from "../types"
import { LocalDateTime } from "@/components/ui/local-date-time"

interface UpcomingSessionsCardProps {
  sessions: LiveSession[]
}

// "Manage" opens the present page, which has a Scheduled-session view.
export function UpcomingSessionsCard({ sessions }: UpcomingSessionsCardProps) {
  if (sessions.length === 0) {
    return (
      <Card className="p-5">
        <p className="text-muted-foreground text-sm">No upcoming sessions scheduled.</p>
      </Card>
    )
  }

  return (
    <Card className="gap-0 py-0">
      {sessions.map((session) => (
        <div
          key={session.id}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3 last:border-b-0"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{session.title}</p>
            <p className="text-muted-foreground text-xs">
              Scheduled for <LocalDateTime value={session.scheduled_start_at} />
            </p>
          </div>
          <Link
            href={`/supplier/live-sessions/${session.id}/present`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Manage
          </Link>
        </div>
      ))}
    </Card>
  )
}
