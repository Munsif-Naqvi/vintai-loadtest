import Link from 'next/link'
import { CreateListingForm } from '@/features/listings/components/create-listing-form'

export default function NewListingPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <Link
        href="/supplier/listings"
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← Back to Listings
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold content:text-4xl">Create listing</h1>
        <p className="text-muted-foreground text-sm">
          Fill in the details, add photos, then save as a draft or publish right away.
        </p>
      </div>

      <CreateListingForm />
    </div>
  )
}
