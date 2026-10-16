import { ResellerOrderListSkeleton } from '@/features/orders/components/reseller-order-list-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-3xl font-extrabold content:text-4xl">My Orders</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Every order you have placed, newest first.
      </p>
      <ResellerOrderListSkeleton />
    </div>
  )
}