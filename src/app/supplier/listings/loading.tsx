import { SupplierListingsSkeleton } from '@/features/listings/components/supplier-listings-skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <div className="bg-muted h-6 w-24 animate-pulse rounded-md" />
        <div className="bg-muted h-4 w-64 animate-pulse rounded-md" />
      </div>
      <SupplierListingsSkeleton />
    </div>
  )
}
