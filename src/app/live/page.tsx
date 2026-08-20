import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getPublicLiveSessions } from '@/features/live-sessions/queries/get-public-live-sessions'

// Deliberately minimal (per the milestone's own scope note — not a
// marketplace discovery/recommendation system). No auth required: relies
// entirely on the existing public RLS policy, same as the watch page
// itself.
export default async function LiveSessionsDiscoveryPage() {
  const supabase = await createClient()
  const sessions = await getPublicLiveSessions(supabase)

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Back to marketplace
        </Link>
        <h1 className="text-2xl font-semibold">Live Now</h1>
      </div>

      {sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No live sessions right now.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {sessions.map((session) => (
            <li key={session.id}>
              <Link
                href={`/live/${session.id}/watch`}
                className="flex items-center justify-between rounded-md border border-input p-4 hover:bg-muted"
              >
                <span className="font-medium">{session.title}</span>
                <span className="text-xs text-emerald-600">● Live</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}