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
import { shipOrder } from '../actions/ship-order'
import type { ShipOrderResult } from '../types'

interface ShipOrderButtonProps {
  orderId: string
  orderNumber: string
  recipientName: string | null
  // Compact by default (orders list); the detail page uses 'default'.
  variant?: 'outline' | 'default'
  size?: 'sm' | 'default'
  className?: string
}

// Callers render this only for Paid orders; ship_order() enforces the
// rules. The form lives inside the dialog's Confirm action, so
// cancelling submits nothing.
export function ShipOrderButton({
  orderId,
  orderNumber,
  recipientName,
  variant = 'outline',
  size = 'sm',
  className,
}: ShipOrderButtonProps) {
  const shipThisOrder = shipOrder.bind(null, orderId)

  const [state, formAction, isPending] = useActionState<ShipOrderResult | null, FormData>(
    shipThisOrder,
    null
  )

  if (state?.success) {
    return <span className="text-success text-xs font-semibold">Shipped</span>
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <AlertDialog>
        <AlertDialogTrigger
          render={<Button type="button" variant={variant} size={size} className={className} disabled={isPending} />}
        >
          {isPending ? 'Marking…' : 'Mark as Shipped'}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark order {orderNumber} as shipped?</AlertDialogTitle>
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