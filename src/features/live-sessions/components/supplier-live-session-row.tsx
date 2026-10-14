import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { LiveSessionStatusBadge } from "./live-session-status-badge"
import { StartLiveSessionButton } from "./start-live-session-button"
import { EndLiveSessionButton } from "./end-live-session-button"
import { ViewBroadcastDetailsButton } from "./view-broadcast-details-button"
import type { LiveSession } from "../types"
import { LocalDateTime } from "@/components/ui/local-date-time"

// toLocaleDateString()'s default fields.
const DATE_ONLY: Intl.DateTimeFormatOptions = { year: "numeric", month: "numeric", day: "numeric" }

const START_GRACE_PERIOD_MS = 12 * 60 * 60 * 1000

// UI-only: decides whether to show Start. startLiveSession() enforces
// the real rule.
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

// Live sessions link to their workspace (the only presentable status);
// action buttons sit beside the link, never inside it. Other statuses
// render as plain text.
export function SupplierLiveSessionRow({ session }: SupplierLiveSessionRowProps) {
  const isPresentable = session.status === "Live"
  const workspaceHref = `/supplier/live-sessions/${session.id}/present`

  const details = (
    <>
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate text-sm font-semibold">{session.title}</p>
        <p className="text-muted-foreground truncate text-xs">
          Scheduled for <LocalDateTime value={session.scheduled_start_at} />
          {session.started_at && (
            <> · Started <LocalDateTime value={session.started_at} /></>
          )}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          Created <LocalDateTime value={session.created_at} options={DATE_ONLY} />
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
