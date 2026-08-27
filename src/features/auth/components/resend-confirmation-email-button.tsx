'use client'

import { useActionState, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { resendConfirmationEmail } from '../actions/resend-confirmation-email'
import type { ResendConfirmationEmailResult } from '../types'

// UX throttling only, not a real rate limit — resendConfirmationEmail()
// calls Supabase's own resend(), which enforces its own server-side
// limit regardless of anything here. This just keeps a user from
// mashing the button; it's not the actual security boundary.
const COOLDOWN_SECONDS = 30

interface ResendConfirmationEmailButtonProps {
  email: string
}

// Mirrors StartLiveSessionButton/ViewBroadcastDetailsButton's established
// bind()+useActionState pattern for a simple, field-less action button —
// same shape, just bound to the signup email instead of a sessionId.
export function ResendConfirmationEmailButton({ email }: ResendConfirmationEmailButtonProps) {
  const resendForThisEmail = resendConfirmationEmail.bind(null, email)
  const [state, formAction, isPending] = useActionState<
    ResendConfirmationEmailResult | null,
    FormData
  >(resendForThisEmail, null)

  const [cooldown, setCooldown] = useState(0)

  // Starts the cooldown the moment a resend succeeds, derived directly
  // from the action's own result during render (React's recommended
  // "adjusting state when a prop changes" pattern) rather than
  // resynchronized afterward in an effect — `prevState` only exists to
  // detect that `state` actually changed, since useActionState's own
  // state otherwise has no other signal for "this is a new result."
  const [prevState, setPrevState] = useState(state)
  if (state !== prevState) {
    setPrevState(state)
    if (state?.success === true) {
      setCooldown(COOLDOWN_SECONDS)
    }
  }

  // A genuine effect: subscribes to a timer (an external system), not a
  // synchronization of local state from a prop — unlike the block above.
  useEffect(() => {
    if (cooldown <= 0) {
      return
    }
    const interval = setInterval(() => {
      setCooldown((current) => (current <= 1 ? 0 : current - 1))
    }, 1000)
    return () => clearInterval(interval)
  }, [cooldown])

  const onCooldown = cooldown > 0

  return (
    <div className="flex flex-col items-center gap-1.5">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending || onCooldown}>
          {isPending ? 'Sending…' : onCooldown ? `Resend available in ${cooldown}s` : 'Resend confirmation email'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-xs">
          {state.error}
        </p>
      )}

      {state?.success === true && (
        <p role="status" className="text-success text-xs">
          Confirmation email resent.
        </p>
      )}
    </div>
  )
}
