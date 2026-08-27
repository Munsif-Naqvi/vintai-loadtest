import Link from 'next/link'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getOwnedGradingJob } from '@/features/grading-jobs/queries/get-owned-grading-job'
import { getGradingJobMediaCount } from '@/features/grading-jobs/queries/get-grading-job-media-count'
import { GradingCaptureCamera } from '@/features/grading-jobs/components/grading-capture-camera'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonVariants } from '@/components/ui/button'

interface GradingCapturePageProps {
  params: Promise<{ gradingJobId: string }>
}

function AlertIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8.5" />
      <path d="M11 7v5M11 15h.01" />
    </svg>
  )
}

// Authentication is enforced by the Proxy for /supplier/*. Ownership of
// this specific grading job is enforced by getOwnedGradingJob()'s
// RLS-backed query — not a second authorization mechanism.
//
// Restyled to match the established page-header/EmptyState conventions
// used across the other migrated supplier pages. Rendered inside
// AppShell, which already provides the page's outer <main>/max-width/
// padding — this page returns a plain narrow container rather than a
// second nested <main> (the old nested <main className="min-h-screen
// ..."> pattern is removed here, on every branch). getOwnedGradingJob,
// getGradingJobMediaCount, and GradingCaptureCamera's own capture/AI/
// storage behavior are completely unchanged — only presentation moved.
export default async function GradingCapturePage({ params }: GradingCapturePageProps) {
  const { gradingJobId } = await params

  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const gradingJob = await getOwnedGradingJob(supabase, gradingJobId)

  if (!gradingJob) {
    return (
      <EmptyState
        icon={<AlertIcon />}
        title="This grading job isn't available"
        description="It doesn't exist, or you don't have permission to use it."
        action={
          <Link href="/supplier/live-sessions" className={buttonVariants({ variant: 'secondary' })}>
            Back to Live Sessions
          </Link>
        }
      />
    )
  }

  if (gradingJob.status !== 'Pending') {
    return (
      <EmptyState
        icon={<AlertIcon />}
        title="This grading job is no longer active"
        action={
          <Link href="/supplier/live-sessions" className={buttonVariants({ variant: 'secondary' })}>
            Back to Live Sessions
          </Link>
        }
      />
    )
  }

  const existingCount = await getGradingJobMediaCount(supabase, gradingJobId)

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">AI Grading</h1>
        <p className="text-muted-foreground text-sm">Capture three images for this inspection.</p>
      </div>

      <GradingCaptureCamera
        gradingJobId={gradingJobId}
        liveSessionId={gradingJob.live_session_id}
        initialCapturedCount={existingCount}
      />
    </div>
  )
}
