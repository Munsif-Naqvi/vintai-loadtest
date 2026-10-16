import Link from 'next/link'
import { CreateLiveSessionForm } from '@/features/live-sessions/components/create-live-session-form'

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
        <h1 className="text-3xl font-extrabold content:text-4xl">Schedule Live Session</h1>
        <p className="text-muted-foreground text-sm">
          It will be created with Scheduled status.
        </p>
      </div>

      <CreateLiveSessionForm />
    </div>
  )
}
