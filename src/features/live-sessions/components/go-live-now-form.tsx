'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { goLiveNow } from '../actions/go-live-now'
import type { LiveIngestResult } from '../types'

// Deliberately minimal per the milestone: one input, one button, no
// dedicated page/route. Shares LiveIngestResult and its display shape
// with StartLiveSessionButton — same underlying Cloudflare-backed
// transition, just entered without a prior Scheduled session.
export function GoLiveNowForm() {
  const [state, formAction, isPending] = useActionState<LiveIngestResult | null, FormData>(
    goLiveNow,
    null
  )

  return (
    <div className="flex flex-col gap-2 rounded-md border border-input p-4">
      <form action={formAction} className="flex items-end gap-3">
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="go-live-title" className="text-sm font-medium">
            Go Live Now
          </label>
          <Input id="go-live-title" name="title" type="text" required />
        </div>

        <Button type="submit" disabled={isPending}>
          {isPending ? 'Starting…' : 'Go Live'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      {state?.success === true && (
        <div className="flex flex-col gap-1 rounded-md bg-muted p-3 text-xs">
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