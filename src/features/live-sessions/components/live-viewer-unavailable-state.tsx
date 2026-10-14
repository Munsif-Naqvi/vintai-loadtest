import Link from "next/link"
import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { buttonVariants } from "@/components/ui/button"
import { LocalDateTime } from "@/components/ui/local-date-time"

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

// - "scheduled": the session is visible and hasn't gone live yet.
// - "not_found": no row. Deliberately doesn't say "ended": public RLS
//   only exposes Scheduled/Live rows, so a missing id and an ended
//   session look the same. Viewers already watching get the "ended"
//   message from LiveViewerExperience's session_ended broadcast instead.
export function LiveViewerUnavailableState({ reason, scheduledStartAt }: LiveViewerUnavailableStateProps) {
  if (reason === "scheduled" && scheduledStartAt) {
    return (
      <Card>
        <EmptyState
          icon={<ClockIcon />}
          title="This session hasn't gone live yet"
          description={
            <>
              Scheduled for <LocalDateTime value={scheduledStartAt} />. Check back once the supplier starts
              broadcasting.
            </>
          }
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
