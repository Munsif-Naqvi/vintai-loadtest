'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { createGradingJob } from '../actions/create-grading-job'
import type { CreateLiveSessionResult } from '@/features/live-sessions/types'

interface RunGradingButtonProps {
  liveSessionId: string
}

// The server resolves which Presentation is active; this component never
// collects or sends a presentation_id. UI visibility (only rendered when
// the page has an active presentation) is a convenience — the Server
// Action / create_grading_job() function independently re-verifies an
// active Presentation exists regardless.
export function RunGradingButton({ liveSessionId }: RunGradingButtonProps) {
  const runGradingForThisSession = createGradingJob.bind(null, liveSessionId)

  const [state, formAction, isPending] = useActionState<
    CreateLiveSessionResult | null,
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

      {state?.success === true && (
        <p role="status" className="text-xs text-emerald-600">
          Grading job started.
        </p>
      )}
    </div>
  )
}