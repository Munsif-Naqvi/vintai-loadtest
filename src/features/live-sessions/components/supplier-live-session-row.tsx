import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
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
//
// Clickable rows (2026-10-11): for a Live session — the only status the
// workspace can be presented from, the same rule the Present action has
// always used — the details + status area is a single link to that
// session's workspace, and Present is the green primary action pointing
// at the same URL. The action buttons sit beside the link, never inside
// it, so there's no nested interactive content. Scheduled/Ended/Expired
// rows stay plain text: they aren't presentable, so they aren't links.
export function SupplierLiveSessionRow({ session }: SupplierLiveSessionRowProps) {
  const isPresentable = session.status === "Live"
  const workspaceHref = `/supplier/live-sessions/${session.id}/present`

  const details = (
    <>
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
    </>
  )

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:gap-4 sm:px-5">
      {isPresentable ? (
        <Link
          href={workspaceHref}
          aria-label={`${session.title}, ${session.status} session. Open the live workspace`}
          className="-mx-2 -my-1.5 flex min-w-0 flex-1 basis-64 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted sm:gap-4"
        >
          {details}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3 sm:gap-4">{details}</div>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {isPresentable && (
          <Link href={workspaceHref} className={buttonVariants({ className: "px-4 font-semibold" })}>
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
