'use client'

import { useFormStatus } from 'react-dom'
import { Button } from '@/components/ui/button'
import { logout } from '../actions/log-out'

// The native <form action> prop requires a function returning
// void | Promise<void>, but logout() returns Promise<AuthResult> (so a
// failure can eventually be surfaced) — Promise<AuthResult> isn't
// assignable to Promise<void>, so it can't be passed to action directly.
// This is a plain client-side adapter, not a Server Action: it just calls
// the existing logout() and discards its result to satisfy the type.
// logout() itself is unchanged and remains the only Server Action here.
async function handleLogout(): Promise<void> {
  await logout()
}

// useFormStatus only reports pending state for the <form> it's nested
// inside, so it has to live in its own child component rather than in
// LogoutButton itself.
function LogoutSubmitButton() {
  const { pending } = useFormStatus()

  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Logging out…' : 'Log out'}
    </Button>
  )
}

// Focused only on triggering logout: no Supabase calls, no redirect
// logic, no profile loading — all of that is inside the existing
// logout() Server Action.
export function LogoutButton() {
  return (
    <form action={handleLogout}>
      <LogoutSubmitButton />
    </form>
  )
}