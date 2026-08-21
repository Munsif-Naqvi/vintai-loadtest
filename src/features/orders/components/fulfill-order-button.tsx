'use client'

import { useActionState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { fulfillOrder } from '../actions/fulfill-order'
import type { FulfillOrderResult } from '../types'

interface FulfillOrderButtonProps {
  orderId: string
  orderNumber: string
  recipientName: string | null
}

// UI visibility is decided by the caller (only rendered for orders
// currently Paid) — this component does not re-check eligibility itself;
// fulfill_order()'s own atomic, conditional UPDATE is the actual
// enforcement point regardless of what this button does or doesn't show.
//
// Confirmation added (order-completion-flow milestone): clicking "Mark
// Fulfilled" no longer submits immediately — it opens an AlertDialog
// naming the specific order and recipient, and only the explicit
// "Confirm" action inside it actually submits the form. Cancelling (or
// dismissing the dialog any other way) submits nothing at all, so the
// order is left completely unchanged — this falls out naturally from
// the form only existing inside the dialog's own confirm action, not
// from any extra guard logic.
export function FulfillOrderButton({
  orderId,
  orderNumber,
  recipientName,
}: FulfillOrderButtonProps) {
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
      <AlertDialog>
        <AlertDialogTrigger
          render={<Button type="button" variant="outline" size="sm" disabled={isPending} />}
        >
          {isPending ? 'Marking…' : 'Mark Fulfilled'}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark order {orderNumber} as fulfilled?</AlertDialogTitle>
            <AlertDialogDescription>
              This confirms order {orderNumber} has been shipped to{' '}
              {recipientName ?? 'the recipient'}. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <form action={formAction}>
              <AlertDialogAction type="submit" disabled={isPending}>
                {isPending ? 'Marking…' : 'Confirm'}
              </AlertDialogAction>
            </form>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {state?.success === false && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}