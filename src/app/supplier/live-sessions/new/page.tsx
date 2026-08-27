import Link from 'next/link'
import { CreateLiveSessionForm } from '@/features/live-sessions/components/create-live-session-form'

// Restyled to match the already-migrated /supplier/listings/new page
// (back-link + narrow-column form). Rendered inside AppShell, which
// already provides the page's outer <main>/max-width/padding — this page
// returns a plain narrow container rather than a second nested <main>
// (the old nested <main className="min-h-screen ..."> pattern is
// removed here). CreateLiveSessionForm's own fields/validation/action
// are unchanged.
export default function NewLiveSessionPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <Link
        href="/supplier/live-sessions"
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← Back to Live Sessions
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Schedule Live Session</h1>
        <p className="text-muted-foreground text-sm">
          It will be created with Scheduled status.
        </p>
      </div>

      <CreateLiveSessionForm />
    </div>
  )
}
