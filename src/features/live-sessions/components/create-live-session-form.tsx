'use client'

import { useActionState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Card, CardContent } from '@/components/ui/card'
import { getBrowserTimeZone } from '@/lib/datetime'
import { createLiveSession } from '../actions/create-live-session'
import type { CreateLiveSessionResult } from '../types'

const subscribeToNothing = () => () => {}

export function CreateLiveSessionForm() {
  // The browser's IANA zone; null while server-rendering, where the host's
  // zone would be the wrong one. The server action reads the datetime-local
  // value in this zone, and rejects a submission without one.
  const timeZone = useSyncExternalStore(subscribeToNothing, getBrowserTimeZone, () => null)

  const [state, formAction] = useActionState<CreateLiveSessionResult | null, FormData>(
    createLiveSession,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <Card className="py-5">
        <CardContent>
          <form action={formAction} className="flex flex-col gap-4">
            <Field label="Title" htmlFor="title" required>
              <Input id="title" name="title" type="text" required />
            </Field>

            <Field
              label="Scheduled start"
              htmlFor="scheduled_start_at"
              required
              hint={timeZone ? `In your local time (${timeZone})` : undefined}
            >
              <Input
                id="scheduled_start_at"
                name="scheduled_start_at"
                type="datetime-local"
                required
              />
            </Field>
            <input type="hidden" name="scheduled_time_zone" value={timeZone ?? ''} />

            <Button type="submit">Create Live Session</Button>
          </form>
        </CardContent>
      </Card>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </div>
  )
}
