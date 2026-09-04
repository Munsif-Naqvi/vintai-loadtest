'use client'

import Link from 'next/link'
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
//
// Refinement 7 (2026-08-28): now reads useActionState's third element
// (isPending) — previously discarded entirely, so a slow sign-in gave no
// feedback at all beyond the browser's own address-bar spinner. Disabling
// the fields too (not just the button) prevents editing input that's
// already been submitted while still in flight. signIn's own validation,
// error handling, and redirect are completely untouched — this only adds
// a loading affordance around the exact same action call.
export function SignInForm() {
  const [state, formAction, isPending] = useActionState<AuthResult | null, FormData>(
    signIn,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-4" disabled={isPending}>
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

          <Link
            href="/forgot-password"
            className="text-muted-foreground hover:text-foreground -mt-2 self-end text-xs font-semibold underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? 'Signing in…' : 'Sign in'}
          </Button>
        </fieldset>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </div>
  )
}
