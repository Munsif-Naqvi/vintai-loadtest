'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { resetPassword } from '../actions/reset-password'
import type { ResetPasswordResult } from '../types'

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10.5l4 4 8-8.5" />
    </svg>
  )
}

// Connected to the resetPassword Server Action via useActionState,
// mirroring SignInForm/SignUpForm's exact architecture. Rendered only
// when the reset-password page has already confirmed there's a live
// recovery session — this form's own `invalidSession` branch below only
// covers that session expiring between page load and submission.
//
// No redirect() is issued anywhere here: resetPassword() intentionally
// signs the user out on success rather than leaving them authenticated,
// so the success state below is a plain confirmation with a link to Sign
// In, never an automatic handoff into a dashboard.
export function ResetPasswordForm() {
  const [state, formAction, isPending] = useActionState<ResetPasswordResult | null, FormData>(
    resetPassword,
    null
  )

  if (state?.success === true) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="bg-success-muted text-success flex size-11 items-center justify-center rounded-xl">
          <CheckIcon />
        </div>
        <div>
          <h1 className="text-lg font-extrabold">Password updated</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            Your password has been changed. Sign in with your new password to continue.
          </p>
        </div>
        <Link href="/sign-in" className={buttonVariants({ className: 'w-full' })}>
          Go to Sign In
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-extrabold">Reset password</h1>
        <p className="text-muted-foreground text-xs">Choose a new password for your account.</p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-4" disabled={isPending}>
          <Field label="New password" htmlFor="password">
            <Input id="password" name="password" type="password" autoComplete="new-password" required />
          </Field>

          <Field label="Confirm password" htmlFor="confirmPassword">
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
            />
          </Field>

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? 'Updating…' : 'Update password'}
          </Button>
        </fieldset>
      </form>

      {state?.success === false && (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-destructive text-sm">
            {state.error}
          </p>
          {state.invalidSession && (
            <Link
              href="/forgot-password"
              className={buttonVariants({ variant: 'outline', className: 'w-full' })}
            >
              Request a new link
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
