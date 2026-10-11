'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Card, CardContent } from '@/components/ui/card'
import { createLiveSession } from '../actions/create-live-session'
import type { CreateLiveSessionResult } from '../types'

export function CreateLiveSessionForm() {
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

            <Field label="Scheduled start" htmlFor="scheduled_start_at" required>
              <Input
                id="scheduled_start_at"
                name="scheduled_start_at"
                type="datetime-local"
                required
              />
            </Field>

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
