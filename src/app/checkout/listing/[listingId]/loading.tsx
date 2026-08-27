import { CheckoutSkeleton } from '@/features/orders/components/checkout-skeleton'

export default function Loading() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-6 px-4 py-10">
      <div className="h-6 w-24 animate-pulse rounded-md bg-muted" />
      <CheckoutSkeleton />
    </main>
  )
}
