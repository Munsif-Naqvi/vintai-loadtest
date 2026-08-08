import { CreateLiveSessionForm } from '@/features/live-sessions/components/create-live-session-form'

export default function NewLiveSessionPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Create Live Session</h1>
        <p className="text-sm text-muted-foreground">
          Schedule a new live session. It will be created with Scheduled status.
        </p>
      </div>

      <CreateLiveSessionForm />
    </main>
  )
}