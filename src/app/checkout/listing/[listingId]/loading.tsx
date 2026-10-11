import { CheckoutSkeleton } from '@/features/orders/components/checkout-skeleton'

export default function Loading() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6">
      <div className="h-6 w-24 animate-pulse rounded-md bg-muted" />
      <CheckoutSkeleton />
    </div>
  )
}
