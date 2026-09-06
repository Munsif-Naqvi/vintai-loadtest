import { CheckoutSkeleton } from '@/features/orders/components/checkout-skeleton'

// No wrapping <main>/min-h-screen — checkout/layout.tsx's AppShell
// already provides that, same as every other AppShell-wrapped route's
// loading skeleton.
export default function Loading() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6">
      <CheckoutSkeleton />
    </div>
  )
}
