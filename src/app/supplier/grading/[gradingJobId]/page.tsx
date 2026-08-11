import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getOwnedGradingJob } from '@/features/grading-jobs/queries/get-owned-grading-job'
import { getGradingJobMediaCount } from '@/features/grading-jobs/queries/get-grading-job-media-count'
import { GradingCaptureCamera } from '@/features/grading-jobs/components/grading-capture-camera'

interface GradingCapturePageProps {
  params: Promise<{ gradingJobId: string }>
}

// Authentication is enforced by the Proxy for /supplier/*. Ownership of
// this specific grading job is enforced by getOwnedGradingJob()'s
// RLS-backed query — not a second authorization mechanism.
export default async function GradingCapturePage({ params }: GradingCapturePageProps) {
  const { gradingJobId } = await params

  const profile = await getCurrentUserProfile()

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }

  const supabase = await createClient()
  const gradingJob = await getOwnedGradingJob(supabase, gradingJobId)

  if (!gradingJob) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This grading job doesn&apos;t exist, or you don&apos;t have permission to use it.
        </p>
        <Link
          href="/supplier/live-sessions"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to Live Sessions
        </Link>
      </main>
    )
  }

  if (gradingJob.status !== 'Pending') {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          This grading job is no longer active.
        </p>
        <Link
          href="/supplier/live-sessions"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to Live Sessions
        </Link>
      </main>
    )
  }

  const existingCount = await getGradingJobMediaCount(supabase, gradingJobId)

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">AI Grading</h1>
        <p className="text-sm text-muted-foreground">
          Capture three images for this inspection.
        </p>
      </div>

      <GradingCaptureCamera
        gradingJobId={gradingJobId}
        liveSessionId={gradingJob.live_session_id}
        initialCapturedCount={existingCount}
      />
    </main>
  )
}