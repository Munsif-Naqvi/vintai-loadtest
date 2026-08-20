'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { updateDisplayName } from '../actions/update-display-name'
import type { ProfileUpdateResult } from '../types'

interface DisplayNameFormProps {
  currentDisplayName: string | null
}

export function DisplayNameForm({ currentDisplayName }: DisplayNameFormProps) {
  const [state, formAction, isPending] = useActionState<ProfileUpdateResult | null, FormData>(
    updateDisplayName,
    null
  )

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="displayName">Display name</Label>
        <Input
          id="displayName"
          name="displayName"
          type="text"
          maxLength={80}
          defaultValue={currentDisplayName ?? ''}
          required
        />
      </div>

      <Button type="submit" disabled={isPending} className="w-fit">
        {isPending ? 'Saving…' : 'Save'}
      </Button>

      {state?.success === true && (
        <p className="text-sm text-emerald-600">Display name updated.</p>
      )}
      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  )
}