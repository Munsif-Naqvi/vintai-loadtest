'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { signIn } from '../actions/sign-in'
import type { AuthResult } from '../types'

// Fields are disabled while the submission is in flight.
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
