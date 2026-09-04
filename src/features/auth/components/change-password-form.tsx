'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { changePassword } from '../actions/change-password'
import type { ProfileUpdateResult } from '../types'

// Mirrors DisplayNameForm's exact architecture (useActionState, inline
// success/error text below the form, form stays mounted throughout) —
// per this refinement's explicit requirement to keep the user on
// Settings after a successful change, not swap to a separate
// confirmation screen the way ResetPasswordForm does.
export function ChangePasswordForm() {
  const [state, formAction, isPending] = useActionState<ProfileUpdateResult | null, FormData>(
    changePassword,
    null
  )

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-3" disabled={isPending}>
        <Field label="Current password" htmlFor="currentPassword">
          <Input
            id="currentPassword"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>

        <Field label="New password" htmlFor="newPassword">
          <Input
            id="newPassword"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
          />
        </Field>

        <Field label="Confirm new password" htmlFor="confirmNewPassword">
          <Input
            id="confirmNewPassword"
            name="confirmNewPassword"
            type="password"
            autoComplete="new-password"
            required
          />
        </Field>

        <Button type="submit" disabled={isPending} className="w-fit">
          {isPending ? 'Changing…' : 'Change Password'}
        </Button>
      </fieldset>

      {state?.success === true && (
        <p className="text-success text-sm">Your password has been changed.</p>
      )}
      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </form>
  )
}
