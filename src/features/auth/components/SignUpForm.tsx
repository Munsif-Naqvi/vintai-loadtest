'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signUp } from '../actions/sign-up'
import type { AuthResult } from '../types'

// Connected to the signUp Server Action via useActionState (the App
// Router-recommended pattern for reading a server action's result), still
// submitted through the native form action.
export function SignUpForm() {
  const [state, formAction] = useActionState<AuthResult | null, FormData>(
    signUp,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="displayName">Display name</Label>
          <Input id="displayName" name="displayName" type="text" autoComplete="name" required maxLength={80} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">I am signing up as a</legend>

          <div className="flex items-center gap-2">
            <input
              id="role-supplier"
              name="role"
              type="radio"
              value="Supplier"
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
              value="Reseller"
              className="h-4 w-4"
            />
            <Label htmlFor="role-reseller" className="font-normal">
              Reseller
            </Label>
          </div>
        </fieldset>

        <Button type="submit">Sign up</Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}