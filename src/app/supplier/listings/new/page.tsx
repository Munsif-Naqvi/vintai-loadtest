import { CreateListingForm } from '@/features/listings/components/create-listing-form'

export default function NewListingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Create Listing</h1>
        <p className="text-sm text-muted-foreground">
          New listings are created as drafts. You can publish later.
        </p>
      </div>

      <CreateListingForm />
    </main>
  )
}