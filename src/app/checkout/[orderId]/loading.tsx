import { CheckoutSkeleton } from '@/features/orders/components/checkout-skeleton'

export default function Loading() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6">
      <CheckoutSkeleton />
    </div>
  )
}
