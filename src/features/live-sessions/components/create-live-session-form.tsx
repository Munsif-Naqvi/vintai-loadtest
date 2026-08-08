'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createLiveSession } from '../actions/create-live-session'
import type { CreateLiveSessionResult } from '../types'

// Connected to the createLiveSession Server Action via useActionState,
// mirroring CreateListingForm's architecture. createLiveSession's
// signature already matches (previousState, formData) => Promise<Result>,
// so it's passed directly with no adapter needed.
export function CreateLiveSessionForm() {
  const [state, formAction] = useActionState<CreateLiveSessionResult | null, FormData>(
    createLiveSession,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="title">Title</Label>
          <Input id="title" name="title" type="text" required />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="scheduled_start_at">Scheduled start</Label>
          <Input
            id="scheduled_start_at"
            name="scheduled_start_at"
            type="datetime-local"
            required
          />
        </div>

        <Button type="submit">Create Live Session</Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}