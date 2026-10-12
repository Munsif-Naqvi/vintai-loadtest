'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { startLiveSession } from '../actions/start-live-session'
import type { LiveIngestResult } from '../types'

interface StartLiveSessionButtonProps {
  sessionId: string
}

// Callers decide visibility; the Server Action enforces the rules. On
// success, shows the ingest URL/key for an external broadcaster (e.g.
// OBS).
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