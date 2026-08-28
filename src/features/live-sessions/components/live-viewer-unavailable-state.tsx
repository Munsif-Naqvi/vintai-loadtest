import Link from "next/link"
import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { buttonVariants } from "@/components/ui/button"

interface LiveViewerUnavailableStateProps {
  reason: "scheduled" | "not_found"
  scheduledStartAt?: string
}

function ClockIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6.5v4l2.5 1.5" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6.5v4M10 14h.01" />
    </svg>
  )
}

// Two honest states for a session id that isn't currently watchable —
// deliberately not a single generic message, because one of these two
// cases actually is distinguishable from real data (see
// getPublicLiveSession's scheduled_start_at addition):
//
//  - "scheduled": the row is genuinely visible (live_sessions_select_public
//    permits Scheduled) and status = 'Scheduled' — the supplier hasn't
//    gone live yet. scheduledStartAt is the real, stored value, not a
//    guess.
//  - "not_found": the query returned null. This deliberately does NOT
//    say "this session has ended" — a nonexistent id and an Ended/Expired
//    session are indistinguishable from here, because
//    live_sessions_select_public only permits Scheduled/Live rows in the
//    first place (see live-sessions.md / authorization.md's "unauthorized
//    collapses to not found" pattern). The *mid-session* "this live
//    session has ended" message a viewer who was already watching sees
//    is a completely different, already-correct code path — driven by
//    the session_ended Realtime Broadcast in LiveViewerExperience, not
//    this component — and is unaffected by this distinction.
export function LiveViewerUnavailableState({ reason, scheduledStartAt }: LiveViewerUnavailableStateProps) {
  if (reason === "scheduled" && scheduledStartAt) {
    return (
      <Card>
        <EmptyState
          icon={<ClockIcon />}
          title="This session hasn't gone live yet"
          description={`Scheduled for ${new Date(scheduledStartAt).toLocaleString()}. Check back once the supplier starts broadcasting.`}
          action={
            <Link href="/live" className={buttonVariants({ variant: "secondary" })}>
              Back to Live
            </Link>
          }
          className="py-16"
        />
      </Card>
    )
  }

  return (
    <Card>
      <EmptyState
        icon={<AlertIcon />}
        title="This live session isn't available"
        description="It may have ended, or the link may be incorrect."
        action={
          <Link href="/live" className={buttonVariants({ variant: "secondary" })}>
            Back to Live
          </Link>
        }
        className="py-16"
      />
    </Card>
  )
}
