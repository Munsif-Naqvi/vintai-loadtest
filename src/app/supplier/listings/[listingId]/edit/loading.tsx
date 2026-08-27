import { ListingFormSkeleton } from '@/features/listings/components/listing-form-skeleton'

export default function Loading() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <ListingFormSkeleton />
    </div>
  )
}
