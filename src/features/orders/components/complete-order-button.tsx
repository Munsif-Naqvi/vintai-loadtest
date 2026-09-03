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
import { completeOrder } from '../actions/complete-order'
import type { CompleteOrderResult } from '../types'

interface CompleteOrderButtonProps {
  orderId: string
  orderNumber: string
}

// Mirrors MarkAsShippedButton exactly, on the reseller side. UI
// visibility is decided by the caller (only rendered for orders
// currently Shipped) — complete_order()'s own atomic, conditional
// UPDATE is the actual enforcement point, not this component. Cancelling
// the dialog submits nothing, leaving the order unchanged, for the same
// structural reason as MarkAsShippedButton — the form only exists inside
// the dialog's own confirm action.
//
// Restyled for Stage 2 (reseller orders UI migration) to a full-width
// primary button matching the approved wireframe — the underlying logic
// (useActionState, completeOrder.bind, AlertDialog structure) is
// completely unchanged from before this stage.
export function CompleteOrderButton({ orderId, orderNumber }: CompleteOrderButtonProps) {
  const completeThisOrder = completeOrder.bind(null, orderId)

  const [state, formAction, isPending] = useActionState<CompleteOrderResult | null, FormData>(
    completeThisOrder,
    null
  )

  if (state?.success) {
    return <span className="text-success text-sm font-semibold">Completed</span>
  }

  return (
    <div className="flex flex-col gap-1.5">
      <AlertDialog>
        <AlertDialogTrigger
            render={<Button type="button" variant="outline" size="sm" disabled={isPending} />}>
            {isPending ? 'Confirming...' : 'Mark as Completed'}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark order {orderNumber} as received?</AlertDialogTitle>
            <AlertDialogDescription>
              This confirms your order has arrived and completes it. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <form action={formAction}>
              <AlertDialogAction type="submit" disabled={isPending}>
                {isPending ? 'Confirming…' : 'Confirm — mark as received'}
              </AlertDialogAction>
            </form>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-xs">
          {state.error}
        </p>
      )}
    </div>
  )
}