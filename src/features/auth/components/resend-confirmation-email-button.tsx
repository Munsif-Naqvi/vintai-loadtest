'use client'

import { useActionState, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { resendConfirmationEmail } from '../actions/resend-confirmation-email'
import type { ResendConfirmationEmailResult } from '../types'

// UX throttle only; Supabase's resend() enforces the real limit.
const COOLDOWN_SECONDS = 30

interface ResendConfirmationEmailButtonProps {
  email: string
}

export function ResendConfirmationEmailButton({ email }: ResendConfirmationEmailButtonProps) {
  const resendForThisEmail = resendConfirmationEmail.bind(null, email)
  const [state, formAction, isPending] = useActionState<
    ResendConfirmationEmailResult | null,
    FormData
  >(resendForThisEmail, null)

  const [cooldown, setCooldown] = useState(0)

  // Start the cooldown when a new successful result arrives, adjusting
  // state during render; prevState detects that `state` changed.
  const [prevState, setPrevState] = useState(state)
  if (state !== prevState) {
    setPrevState(state)
    if (state?.success === true) {
      setCooldown(COOLDOWN_SECONDS)
    }
  }

  // A real effect: it subscribes to a timer.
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
