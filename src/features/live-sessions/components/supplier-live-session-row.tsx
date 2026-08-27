import Link from "next/link"
import { LiveSessionStatusBadge } from "./live-session-status-badge"
import { StartLiveSessionButton } from "./start-live-session-button"
import { EndLiveSessionButton } from "./end-live-session-button"
import { ViewBroadcastDetailsButton } from "./view-broadcast-details-button"
import type { LiveSession } from "../types"

const START_GRACE_PERIOD_MS = 12 * 60 * 60 * 1000

// UI-only convenience check mirroring the Server Action's real rule —
// this decides whether to render the Start button, it does not enforce
// anything. startLiveSession() independently re-checks status, ownership,
// and this same window in its own database mutation regardless of what
// this function returns. Moved here unchanged from the page file it used
// to live in — same logic, same constant, just relocated alongside the
// row that actually uses it.
function isEligibleToStart(session: Pick<LiveSession, "status" | "scheduled_start_at">) {
  if (session.status !== "Scheduled") {
    return false
  }
  const graceWindowEnd =
    new Date(session.scheduled_start_at).getTime() + START_GRACE_PERIOD_MS
  return Date.now() <= graceWindowEnd
}

interface SupplierLiveSessionRowProps {
  session: LiveSession
}

// Feature-owned row for the supplier's own live-session list — same
// visual unit SupplierListingRow/SupplierOrderRow already establish for
// their respective tables. Every action (Present, Start, End, View
// Broadcast Details) and its visibility condition is unchanged from the
// pre-migration page: Present/End/View Broadcast Details still require
// status === 'Live', Start still uses the same isEligibleToStart() grace
// window. Only presentation moved here.
export function SupplierLiveSessionRow({ session }: SupplierLiveSessionRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:gap-4 sm:px-5">
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate text-sm font-semibold">{session.title}</p>
        <p className="text-muted-foreground truncate text-xs">
          Scheduled for {new Date(session.scheduled_start_at).toLocaleString()}
          {session.started_at && (
            <> · Started {new Date(session.started_at).toLocaleString()}</>
          )}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          Created {new Date(session.created_at).toLocaleDateString()}
        </p>
      </div>

      <LiveSessionStatusBadge status={session.status} />

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {session.status === "Live" && (
          <Link
            href={`/supplier/live-sessions/${session.id}/present`}
            className="text-muted-foreground hover:text-foreground text-xs font-semibold underline-offset-4 hover:underline"
          >
            Present
          </Link>
        )}
        {isEligibleToStart(session) && <StartLiveSessionButton sessionId={session.id} />}
        {session.status === "Live" && <EndLiveSessionButton sessionId={session.id} />}
        {session.status === "Live" && <ViewBroadcastDetailsButton sessionId={session.id} />}
      </div>
    </div>
  )
}
