'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { fulfillOrder } from '../actions/fulfill-order'
import type { FulfillOrderResult } from '../types'

interface FulfillOrderButtonProps {
  orderId: string
}

// UI visibility is decided by the caller (only rendered for orders
// currently Paid) — this component does not re-check eligibility itself;
// fulfill_order()'s own status check is the actual enforcement point
// regardless of what this button does or doesn't show.
export function FulfillOrderButton({ orderId }: FulfillOrderButtonProps) {
  const fulfillThisOrder = fulfillOrder.bind(null, orderId)

  const [state, formAction, isPending] = useActionState<FulfillOrderResult | null, FormData>(
    fulfillThisOrder,
    null
  )

  if (state?.success) {
    return <span className="text-xs text-emerald-600">Fulfilled</span>
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction}>
        <Button type="submit" variant="outline" size="sm" disabled={isPending}>
          {isPending ? 'Marking…' : 'Mark Fulfilled'}
        </Button>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}