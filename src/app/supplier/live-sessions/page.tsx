import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getMyLiveSessionsResult } from '@/features/live-sessions/queries/get-my-live-sessions'
import { GoLiveNowForm } from '@/features/live-sessions/components/go-live-now-form'
import { SupplierLiveSessionRow } from '@/features/live-sessions/components/supplier-live-session-row'
import { SupplierLiveSessionsList } from '@/features/live-sessions/components/supplier-live-session-list'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

function AlertIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8.5" />
      <path d="M11 7v5M11 15h.01" />
    </svg>
  )
}

// Auth (verified supplier) is enforced by the proxy and authorizeRoute().
export default async function SupplierLiveSessionsPage() {
  const profile = await getCurrentUserProfile()

  // Defensive guard only.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const { sessions, failed } = await getMyLiveSessionsResult(supabase, profile.id)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold content:text-4xl">Live Sessions</h1>
          <p className="text-muted-foreground text-sm">
            Manage your scheduled and past live sessions.
          </p>
        </div>
        <Link href="/supplier/live-sessions/new">
          <Button type="button">Schedule Session</Button>
        </Link>
      </div>

      <GoLiveNowForm />

      {failed ? (
        // A failed request is not "no sessions".
        <Card className="py-0" role="alert">
          <EmptyState
            icon={<AlertIcon />}
            title="Couldn’t load your live sessions"
            description="Something went wrong while loading your sessions. Refresh the page to try again."
          />
        </Card>
      ) : (
        <SupplierLiveSessionsList
          items={sessions.map((session) => ({
            id: session.id,
            status: session.status,
            row: <SupplierLiveSessionRow session={session} />,
          }))}
        />
      )}
    </div>
  )
}
