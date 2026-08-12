import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getMyLiveSessions } from '@/features/live-sessions/queries/get-my-live-sessions'
import { StartLiveSessionButton } from '@/features/live-sessions/components/start-live-session-button'
import { EndLiveSessionButton } from '@/features/live-sessions/components/end-live-session-button'
import { GoLiveNowForm } from '@/features/live-sessions/components/go-live-now-form'
import { ViewBroadcastDetailsButton } from '@/features/live-sessions/components/view-broadcast-details-button'

const START_GRACE_PERIOD_MS = 12 * 60 * 60 * 1000

// UI-only convenience check mirroring the Server Action's real rule —
// this decides whether to render the Start button, it does not enforce
// anything. startLiveSession() independently re-checks status, ownership,
// and this same window in its own database mutation regardless of what
// this function returns.
function isEligibleToStart(session: { status: string; scheduled_start_at: string }) {
  if (session.status !== 'Scheduled') {
    return false
  }
  const graceWindowEnd =
    new Date(session.scheduled_start_at).getTime() + START_GRACE_PERIOD_MS
  return Date.now() <= graceWindowEnd
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders (role = supplier
// AND supplier_verification_status = Verified, via the same generic
// /supplier/* rule that already gates /supplier/listings). This page only
// reads data for the profile the Proxy already confirmed access for.
export default async function SupplierLiveSessionsPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only, same as the existing /supplier/listings page — not a
  // second authorization policy.
  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }

  const supabase = await createClient()
  const sessions = await getMyLiveSessions(supabase, profile.id)

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">Live Sessions</h1>
          <p className="text-sm text-muted-foreground">
            Manage your scheduled and past live sessions.
          </p>
        </div>
        <Link
          href="/supplier/live-sessions/new"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:opacity-90"
        >
          Create Live Session
        </Link>
      </div>

      <GoLiveNowForm />

      {sessions.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-md border border-input p-6">
          <p className="text-sm text-muted-foreground">
            You haven&apos;t scheduled any live sessions yet.
          </p>
          <Link
            href="/supplier/live-sessions/new"
            className="text-sm font-medium underline-offset-4 hover:underline"
          >
            Create your first Live Session
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="flex flex-col gap-1 rounded-md border border-input p-4"
            >
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-medium">{session.title}</h2>
                <span className="text-xs uppercase text-muted-foreground">
                  {session.status}
                </span>
              </div>

              <p className="text-sm text-muted-foreground">
                Scheduled for {new Date(session.scheduled_start_at).toLocaleString()}
              </p>

              {session.started_at && (
                <p className="text-sm text-muted-foreground">
                  Started {new Date(session.started_at).toLocaleString()}
                </p>
              )}

              <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-muted-foreground">
                  Created {new Date(session.created_at).toLocaleDateString()}
                </p>
                {session.status === 'Live' && (
                  <Link
                    href={`/supplier/live-sessions/${session.id}/present`}
                    className="text-xs text-muted-foreground underline-offset-4 hover:underline"
                  >
                    Present
                  </Link>
                )}
                {isEligibleToStart(session) && (
                  <StartLiveSessionButton sessionId={session.id} />
                )}
                {session.status === 'Live' && (
                  <EndLiveSessionButton sessionId={session.id} />
                )}
                {session.status === 'Live' && (
                  <ViewBroadcastDetailsButton sessionId={session.id} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}