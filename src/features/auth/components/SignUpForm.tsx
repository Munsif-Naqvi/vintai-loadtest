'use client'

import Link from 'next/link'
import { useActionState, useEffect, useRef, useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { cn } from '@/utils/utils'
import { signUp } from '../actions/sign-up'
import { ResendConfirmationEmailButton } from './resend-confirmation-email-button'
import type { AuthResult } from '../types'

function MailIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
      <path d="M3 6l7 5 7-5" />
    </svg>
  )
}

// Lowercase values match signUpSchema's USER_ROLES; `name` is the display label.
type FormRole = 'supplier' | 'reseller'

const ROLE_OPTIONS: Array<{
  value: FormRole
  name: string
  description: string
  icon: React.ReactNode
}> = [
  {
    value: 'reseller',
    name: 'Reseller',
    description: 'Watch live sessions and buy graded items to resell',
    icon: (
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M1.5 4h12l-1 8.5H2.5L1.5 4z" />
        <path d="M4.5 4V3a3 3 0 016 0v1" />
      </svg>
    ),
  },
  {
    value: 'supplier',
    name: 'Supplier',
    description: 'Broadcast live, present inventory, and sell to resellers',
    icon: (
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="7.5" cy="7.5" r="6" />
        <path d="M7.5 4v3.5l2.5 1.5" />
      </svg>
    ),
  },
]

// Two screens (role, then details) but one <form> and one submission to
// signUp. Role is chosen outside the form and carried in via a hidden
// input; `step` is presentation state only.
export function SignUpForm() {
  const [state, formAction, isPending] = useActionState<AuthResult | null, FormData>(
    signUp,
    null
  )
  const [step, setStep] = useState<'role' | 'details'>('role')
  const [role, setRole] = useState<FormRole>('supplier')
  // Mirror of the email field for the confirm-email screen; the form
  // still submits its own name="email" input.
  const [email, setEmail] = useState('')
  const selectedRoleOption = ROLE_OPTIONS.find((option) => option.value === role)
  const confirmHeadingRef = useRef<HTMLHeadingElement>(null)

  // Move focus to the confirm-email heading so screen readers announce
  // the change. signUp() never redirects.
  useEffect(() => {
    if (state?.success === true) {
      confirmHeadingRef.current?.focus()
    }
  }, [state])

  // Derived from the action result during render, not synced via an effect.
  if (state?.success === true) {
    const { requiresEmailVerification } = state

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="bg-success-muted text-success flex size-11 items-center justify-center rounded-xl">
            <MailIcon />
          </div>
          <div>
            <h1 ref={confirmHeadingRef} tabIndex={-1} className="text-lg font-extrabold outline-none">
              {requiresEmailVerification ? 'Check your email' : 'Account created'}
            </h1>
            <p className="text-muted-foreground mt-1 text-xs">
              {requiresEmailVerification ? (
                <>
                  We sent a confirmation link to{' '}
                  <strong className="text-foreground">{email}</strong>. Confirm your email to
                  finish setting up your account.
                </>
              ) : (
                'Your account has been created successfully.'
              )}
            </p>
          </div>
        </div>

        {requiresEmailVerification && (
          <div className="bg-muted rounded-lg p-3 text-xs">
            {role === 'reseller' ? (
              <p>
                Once confirmed, sign in to start watching live sessions and buying from VintAI
                suppliers.
              </p>
            ) : (
              <p>
                Once confirmed, sign in to access your supplier account. Creating listings and
                going live stay locked until your supplier application is separately verified.
                Confirming your email does not verify your supplier application.
              </p>
            )}
          </div>
        )}

        {requiresEmailVerification && <ResendConfirmationEmailButton email={email} />}

        <Link href="/sign-in" className={buttonVariants({ className: 'w-full' })}>
          Go to Sign In
        </Link>
      </div>
    )
  }

  if (step === 'role') {
    return (
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-lg font-extrabold">Create your account</h1>
          <p className="text-muted-foreground text-xs">
            Choose how you&apos;ll use VintAI. This can&apos;t be changed later.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {ROLE_OPTIONS.map((option) => {
            const selected = role === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => setRole(option.value)}
                className={cn(
                  'flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
                  selected
                    ? 'border-primary bg-primary/5 ring-3 ring-primary/10'
                    : 'border-border hover:border-primary/40'
                )}
              >
                <span
                  className={cn(
                    'flex size-7 items-center justify-center rounded-md',
                    selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                  )}
                >
                  {option.icon}
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-bold">{option.name}</span>
                  <span className="text-muted-foreground text-xs leading-snug">
                    {option.description}
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        <Button type="button" className="w-full" onClick={() => setStep('details')}>
          Continue
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => setStep('role')}
        className="text-muted-foreground hover:text-foreground -mb-1 flex w-fit items-center gap-1 text-xs font-semibold underline-offset-4 hover:underline"
      >
        ← Back
      </button>

      <div>
        <h1 className="text-lg font-extrabold">Set up your account</h1>
        <p className="text-muted-foreground text-xs">
          Signing up as a{' '}
          <strong className="text-foreground">{selectedRoleOption?.name}</strong>
        </p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-4" disabled={isPending}>
          <Field label="Display name" htmlFor="displayName" hint="Shown to others. Doesn't need to be unique.">
            <Input id="displayName" name="displayName" type="text" autoComplete="name" required maxLength={80} />
          </Field>

          <Field label="Email" htmlFor="email" required>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>

          <Field label="Password" htmlFor="password" required>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
            />
          </Field>

          <input type="hidden" name="role" value={role} />

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? 'Creating account…' : 'Create account'}
          </Button>
        </fieldset>

        <p className="text-muted-foreground text-center text-xs">
          By continuing you agree to VintAI&apos;s marketplace terms.
        </p>
      </form>

      {state?.success === false && (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-destructive text-sm">
            {state.error}
          </p>
          {/* Only for the existing-account case; doesn't reveal that account's role. */}
          {state.accountExists && (
            <Link href="/sign-in" className={buttonVariants({ variant: 'outline', className: 'w-full' })}>
              Sign in instead
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
