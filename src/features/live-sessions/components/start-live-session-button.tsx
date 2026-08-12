'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { startLiveSession } from '../actions/start-live-session'
import type { LiveIngestResult } from '../types'

interface StartLiveSessionButtonProps {
  sessionId: string
}

// Mirrors PublishListingButton's bind pattern. UI visibility (whether this
// button is even rendered) is decided by the caller — this component does
// not itself re-check eligibility, since that would be a second,
// UI-layer authorization mechanism. The Server Action is what actually
// enforces every rule regardless of whether this button was shown.
//
// On success, the ingest URL/key are shown exactly once — they are
// returned by the action but never persisted, so this is the only
// opportunity to display them. Minimal display only, per this
// milestone's "no fancy broadcasting UI" scope — just the two values a
// supplier needs to paste into a broadcaster (e.g. OBS).
export function StartLiveSessionButton({ sessionId }: StartLiveSessionButtonProps) {
  const startThisSession = startLiveSession.bind(null, sessionId)

  const [state, formAction, isPending] = useActionState<LiveIngestResult | null, FormData>(
    startThisSession,
    null
  )

  return (
    <div className="flex flex-col items-end gap-2">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Starting…' : 'Start'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}

      {state?.success === true && (
        <div className="flex w-full max-w-sm flex-col gap-1 rounded-md border border-input bg-muted p-3 text-xs">
          <p className="font-medium">Broadcast ingest details</p>
          <p className="text-muted-foreground">Server URL: {state.ingest.rtmpsUrl}</p>
          <p className="text-muted-foreground break-all">
            Stream Key: {state.ingest.rtmpsStreamKey}
          </p>
        </div>
      )}
    </div>
  )
}