'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { createGradingJob } from '../actions/create-grading-job'
import type { CreateGradingJobResult } from '@/features/grading-jobs/types'

interface RunGradingButtonProps {
  liveSessionId: string
}

// The server resolves which Presentation is active; this component never
// collects or sends a presentation_id. On success, createGradingJob()
// redirects straight into the capture page itself (see the action) —
// there is no client-side success state to render here, only errors.
export function RunGradingButton({ liveSessionId }: RunGradingButtonProps) {
  const runGradingForThisSession = createGradingJob.bind(null, liveSessionId)

  const [state, formAction, isPending] = useActionState<
    CreateGradingJobResult | null,
    FormData
  >(runGradingForThisSession, null)

  return (
    <div className="flex flex-col items-start gap-1">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Starting…' : 'Run Grading'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}