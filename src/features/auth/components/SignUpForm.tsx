'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signUp } from '../actions/sign-up'

export function SignUpForm() {
  // 1. Destructure `isPending` (3rd item returned in React 19's useActionState)
  const [state, formAction, isPending] = useActionState(signUp, null)

  // Success state UI (e.g. email verification notice)
  if (state?.success) {
    return (
      <div className="rounded-md bg-muted p-4 text-sm text-foreground">
        {state.requiresEmailVerification
          ? 'Please check your email to verify your account before logging in.'
          : 'Account created successfully! Redirecting...'}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="displayName">Display name</Label>
          <Input
            id="displayName"
            name="displayName"
            type="text"
            autoComplete="name"
            required
            maxLength={80}
            disabled={isPending}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={isPending}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8} // Matches Zod schema min length
            disabled={isPending}
          />
        </div>

        <fieldset className="flex flex-col gap-2" disabled={isPending}>
          <legend className="text-sm font-medium">I am signing up as a</legend>

          <div className="flex items-center gap-2">
            <input
              id="role-supplier"
              name="role"
              type="radio"
              value="supplier"
              defaultChecked
              className="h-4 w-4"
            />
            <Label htmlFor="role-supplier" className="font-normal">
              Supplier
            </Label>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="role-reseller"
              name="role"
              type="radio"
              value="reseller"
              className="h-4 w-4"
            />
            <Label htmlFor="role-reseller" className="font-normal">
              Reseller
            </Label>
          </div>
        </fieldset>

        <Button type="submit" disabled={isPending}>
          {isPending ? 'Creating account...' : 'Sign up'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}