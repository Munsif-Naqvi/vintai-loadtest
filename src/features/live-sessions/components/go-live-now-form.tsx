'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Card, CardContent } from '@/components/ui/card'
import { goLiveNow } from '../actions/go-live-now'
import type { LiveIngestResult } from '../types'

// Deliberately minimal per the milestone: one input, one button, no
// dedicated page/route. Shares LiveIngestResult and its display shape
// with StartLiveSessionButton — same underlying Cloudflare-backed
// transition, just entered without a prior Scheduled session.
//
// Restyled to match the established Card + Field form pattern
// (CreateListingForm, CreateLiveSessionForm) instead of a plain bordered
// div — goLiveNow's action, its single "title" field, and both success/
// error branches are otherwise unchanged.
export function GoLiveNowForm() {
  const [state, formAction, isPending] = useActionState<LiveIngestResult | null, FormData>(
    goLiveNow,
    null
  )

  return (
    <div className="flex flex-col gap-2">
      <Card className="py-5">
        <CardContent>
          <form action={formAction} className="flex flex-col items-end gap-3 sm:flex-row">
            <div className="w-full flex-1">
              <Field label="Go Live Now" htmlFor="go-live-title">
                <Input id="go-live-title" name="title" placeholder='Enter a title for your live session' type="text" required />
              </Field>
            </div>

            <Button type="submit" variant="amber" disabled={isPending} className="w-full sm:w-auto">
              {isPending ? 'Starting…' : 'Go Live Now'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}

      {state?.success === true && (
        <div className="border-border bg-muted flex flex-col gap-1 rounded-md border p-3 text-xs">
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
