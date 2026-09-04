'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { forgotPassword } from '../actions/forgot-password'
import type { ForgotPasswordResult } from '../types'

function MailIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
      <path d="M3 6l7 5 7-5" />
    </svg>
  )
}

// Connected to the forgotPassword Server Action via useActionState,
// mirroring SignInForm/SignUpForm's exact architecture (fieldset+isPending
// for the loading state, state.success===false for the error state).
//
// The success branch always shows the same fixed copy regardless of what
// forgotPassword() actually did server-side — that action never reveals
// whether the submitted email belongs to an account, so there is no
// per-request detail for this form to surface either.
export function ForgotPasswordForm() {
  const [state, formAction, isPending] = useActionState<ForgotPasswordResult | null, FormData>(
    forgotPassword,
    null
  )

  if (state?.success === true) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="bg-success-muted text-success flex size-11 items-center justify-center rounded-xl">
          <MailIcon />
        </div>
        <div>
          <h1 className="text-lg font-extrabold">Check your email</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            If an account exists for this email, we&apos;ll send you a password reset link.
          </p>
        </div>
        <Link href="/sign-in" className={buttonVariants({ variant: 'outline', className: 'w-full' })}>
          Back to Sign In
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-extrabold">Forgot password</h1>
        <p className="text-muted-foreground text-xs">
          Enter your email and we&apos;ll send you a link to reset your password.
        </p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-4" disabled={isPending}>
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? 'Sending…' : 'Send reset link'}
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
