'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { signIn } from '../actions/sign-in'
import type { AuthResult } from '../types'

// Connected to the signIn Server Action via useActionState, mirroring
// SignUpForm's architecture. No role field: sign-in doesn't select one.
//
// Restyled to use the shared Field primitive (matching CreateListingForm/
// CreateLiveSessionForm's established form pattern) instead of raw
// Label+Input pairs. The heading now lives in the page (inside the same
// Card this form renders into) rather than here — every field, its
// autoComplete/required attributes, the signIn action, and the error
// rendering are otherwise byte-for-byte unchanged.
export function SignInForm() {
  const [state, formAction] = useActionState<AuthResult | null, FormData>(
    signIn,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-4">
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>

        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>

        <Button type="submit" className="w-full">
          Sign in
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </div>
  )
}
