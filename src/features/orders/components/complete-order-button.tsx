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

// Reseller counterpart of ShipOrderButton. Callers render it only for
// Shipped orders; complete_order() enforces the rules. The form lives in
// the dialog's Confirm action, so cancelling submits nothing.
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
                {isPending ? 'Confirming…' : 'Confirm, mark as received'}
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