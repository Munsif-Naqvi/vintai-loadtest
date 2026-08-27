import Link from "next/link"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import type { LiveSession } from "../types"

interface UpcomingSessionsCardProps {
  sessions: LiveSession[]
}

// Maps the wireframe's Upcoming Sessions table-card onto the existing
// getUpcomingLiveSessions() derivation (Scheduled sessions, already
// ordered soonest-first) — no new query. "Manage" links to the real
// present-session route, which already renders a Scheduled-session
// management view (pre-selection, start-session controls) distinct
// from its Live broadcast view — the wireframe's own "Manage" target
// was a wireframe-only placeholder screen, not a real route.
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
              Scheduled for {new Date(session.scheduled_start_at).toLocaleString()}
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
