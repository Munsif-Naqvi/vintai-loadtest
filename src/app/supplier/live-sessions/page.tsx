import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getMyLiveSessions } from '@/features/live-sessions/queries/get-my-live-sessions'
import { GoLiveNowForm } from '@/features/live-sessions/components/go-live-now-form'
import { SupplierLiveSessionRow } from '@/features/live-sessions/components/supplier-live-session-row'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

function EmptyIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="5" width="18" height="12" rx="2" />
      <path d="M7 9l3 2.5L7 14" />
    </svg>
  )
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page renders (role = supplier
// AND supplier_verification_status = Verified, via the same generic
// /supplier/* rule that already gates /supplier/listings). This page only
// reads data for the profile the Proxy already confirmed access for.
//
// Restyled to match the already-migrated /supplier/listings and
// /supplier/orders pages, using the approved wireframe's Live Sessions
// screens as visual reference. Rendered inside AppShell, which already
// provides the page's outer <main>/max-width/padding — this page returns
// a plain fragment rather than a second nested <main> (the old nested
// <main className="min-h-screen ..."> pattern is removed here). Every
// query/action is unchanged: getMyLiveSessions, GoLiveNowForm,
// StartLiveSessionButton/EndLiveSessionButton/ViewBroadcastDetailsButton
// (now composed via SupplierLiveSessionRow), and isEligibleToStart's
// exact grace-window logic (moved into that row, not altered) — only
// presentation changed.
export default async function SupplierLiveSessionsPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only, same as the existing /supplier/listings page — not a
  // second authorization policy.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const sessions = await getMyLiveSessions(supabase, profile.id)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Live Sessions</h1>
          <p className="text-muted-foreground text-sm">
            Manage your scheduled and past live sessions.
          </p>
        </div>
        <Link href="/supplier/live-sessions/new">
          <Button type="button">Schedule Session</Button>
        </Link>
      </div>

      <GoLiveNowForm />

      {sessions.length === 0 ? (
        <Card className="py-0">
          <EmptyState
            icon={<EmptyIcon />}
            title="No live sessions yet"
            description="You haven't scheduled any live sessions yet. Schedule one or Go Live Now to start presenting inventory to resellers."
            action={
              <Link href="/supplier/live-sessions/new">
                <Button type="button">Create your first Live Session</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          {sessions.map((session) => (
            <SupplierLiveSessionRow key={session.id} session={session} />
          ))}
        </Card>
      )}
    </div>
  )
}
