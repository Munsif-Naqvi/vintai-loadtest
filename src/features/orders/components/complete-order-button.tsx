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

// Mirrors FulfillOrderButton exactly, on the reseller side. UI
// visibility is decided by the caller (only rendered for orders
// currently Fulfilled) — complete_order()'s own atomic, conditional
// UPDATE is the actual enforcement point, not this component. Cancelling
// the dialog submits nothing, leaving the order unchanged, for the same
// structural reason as FulfillOrderButton — the form only exists inside
// the dialog's own confirm action.
export function CompleteOrderButton({ orderId, orderNumber }: CompleteOrderButtonProps) {
  const completeThisOrder = completeOrder.bind(null, orderId)

  const [state, formAction, isPending] = useActionState<CompleteOrderResult | null, FormData>(
    completeThisOrder,
    null
  )

  if (state?.success) {
    return <span className="text-xs text-emerald-600">Completed</span>
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <AlertDialog>
        <AlertDialogTrigger
            render={<Button type="button" variant="outline" size="sm" disabled={isPending} />}>
            {isPending ? 'Confirming...' : 'Mark as Received'}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark order {orderNumber} as received?</AlertDialogTitle>
            <AlertDialogDescription>
              Confirming will mark order {orderNumber} as completed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <form action={formAction}>
              <AlertDialogAction type="submit" disabled={isPending}>
                {isPending ? 'Confirming…' : 'Confirm'}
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